-- =============================================================================
-- 0200 · Identidad, roles y permisos
-- =============================================================================
-- Los permisos son granulares (modulo.accion). Los roles son conjuntos de
-- permisos editables. La interfaz consulta los permisos del usuario, pero la
-- autorización real ocurre aquí: RLS + require_permission() en cada RPC.

create table public.roles (
  code         text primary key check (code ~ '^[a-z_]+$'),
  name         text not null,
  description  text,
  sort         smallint not null default 0
);

create table public.permissions (
  code         text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  module       text not null,
  name         text not null,
  description  text
);

create table public.role_permissions (
  role_code        text not null references public.roles (code) on delete cascade,
  permission_code  text not null references public.permissions (code) on delete cascade,
  primary key (role_code, permission_code)
);

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  email       text,
  role_code   text references public.roles (code),
  active      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profiles_active_needs_role check (not active or role_code is not null)
);
create index profiles_role_idx on public.profiles (role_code) where active;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function private.audit_row();
create trigger role_permissions_audit after insert or delete on public.role_permissions
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- Alta de usuarios: el perfil nace INACTIVO salvo que el rol venga en
-- app_metadata (solo escribible con service role, desde el servidor).
-- El registro público de Supabase Auth debe estar desactivado.
-- -----------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_role text := new.raw_app_meta_data ->> 'role';
begin
  if v_role is not null and not exists (select 1 from public.roles where code = v_role) then
    v_role := null;
  end if;
  insert into public.profiles (id, full_name, email, role_code, active)
  values (new.id,
          coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1)),
          new.email, v_role, v_role is not null)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- -----------------------------------------------------------------------------
-- Autorización
-- -----------------------------------------------------------------------------
create function private.is_active_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active)
$$;

create function private.has_permission(p_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles pr
    join public.role_permissions rp on rp.role_code = pr.role_code
    where pr.id = auth.uid() and pr.active and rp.permission_code = p_code
  )
$$;

-- Devuelve el usuario actual o falla. Toda RPC sensible empieza por acá.
create function private.require_permission(p_code text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    perform private.fail('NO_AUTENTICADO', 'La sesión no es válida. Ingresá nuevamente.');
  end if;
  if not private.has_permission(p_code) then
    perform private.fail('SIN_PERMISO', 'No tenés permiso para realizar esta operación.');
  end if;
  return auth.uid();
end $$;

create function private.require_staff()
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_active_staff() then
    perform private.fail('NO_AUTENTICADO', 'La sesión no es válida. Ingresá nuevamente.');
  end if;
  return auth.uid();
end $$;

grant execute on function private.has_permission(text), private.is_active_staff() to authenticated;

-- -----------------------------------------------------------------------------
-- RPC: sesión actual con permisos (una sola consulta por request).
-- -----------------------------------------------------------------------------
create function public.session_me(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  select jsonb_build_object(
           'id', pr.id, 'full_name', pr.full_name, 'email', pr.email,
           'role_code', pr.role_code, 'role_name', r.name, 'active', pr.active,
           'permissions', coalesce((select jsonb_agg(rp.permission_code order by rp.permission_code)
                                    from public.role_permissions rp where rp.role_code = pr.role_code), '[]'::jsonb),
           'business_date', private.business_date())
    into v
  from public.profiles pr
  left join public.roles r on r.code = pr.role_code
  where pr.id = auth.uid() and pr.active;
  return v;  -- null = sin sesión válida o usuario inactivo
end $$;

-- -----------------------------------------------------------------------------
-- RPC: administración de usuarios (rol / activo). Impide auto-escalada y
-- que el último jefe activo quede deshabilitado.
-- -----------------------------------------------------------------------------
create function public.users_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('usuarios.gestionar');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', pr.id, 'full_name', pr.full_name, 'email', pr.email,
             'role_code', pr.role_code, 'role_name', r.name, 'active', pr.active,
             'created_at', pr.created_at) order by pr.active desc, pr.full_name)
    from public.profiles pr left join public.roles r on r.code = pr.role_code), '[]'::jsonb);
end $$;

create function public.users_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('usuarios.gestionar');
  v_id      uuid := private.req_uuid(p, 'id');
  v_role    text := private.opt_text(p, 'role_code');
  v_active  boolean := coalesce((p ->> 'active')::boolean, true);
  v_row     public.profiles;
begin
  if v_id = v_actor then
    perform private.fail('OPERACION_NO_PERMITIDA', 'No podés modificar tu propio rol ni tu estado.');
  end if;
  if v_role is not null and not exists (select 1 from public.roles where code = v_role) then
    perform private.fail('PARAMETRO_INVALIDO', 'El rol indicado no existe.');
  end if;

  select * into v_row from public.profiles where id = v_id for update;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'El usuario no existe.');
  end if;

  update public.profiles
     set role_code = coalesce(v_role, role_code),
         active    = v_active,
         full_name = coalesce(private.opt_text(p, 'full_name'), full_name)
   where id = v_id
  returning * into v_row;

  if not exists (select 1 from public.profiles where active and role_code = 'jefe') then
    perform private.fail('OPERACION_NO_PERMITIDA', 'Debe quedar al menos un usuario Jefe activo.');
  end if;
  return to_jsonb(v_row);
end $$;
