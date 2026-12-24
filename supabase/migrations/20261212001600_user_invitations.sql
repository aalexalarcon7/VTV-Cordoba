-- =============================================================================
-- 1600 · Alta de usuarios y enlaces de acceso
-- =============================================================================
-- La cuenta y el enlace los genera el servidor con la clave de servicio, que
-- no pasa por RLS. Por eso cada operación se autoriza antes acá, con la sesión
-- de quien la pide, y queda auditada a su nombre.

create or replace function public.users_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('usuarios.gestionar');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', pr.id, 'full_name', pr.full_name, 'email', pr.email,
             'role_code', pr.role_code, 'role_name', r.name, 'active', pr.active,
             'created_at', pr.created_at, 'last_sign_in_at', u.last_sign_in_at)
             order by pr.active desc, pr.full_name)
    from public.profiles pr
    join auth.users u on u.id = pr.id
    left join public.roles r on r.code = pr.role_code), '[]'::jsonb);
end $$;

-- Valida el alta antes de crear la cuenta. Devuelve los datos normalizados.
create function public.user_invite_authorize(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('usuarios.gestionar');
  v_name  text := private.req_text(p, 'full_name');
  v_email text := lower(private.req_text(p, 'email'));
  v_role  text := private.req_text(p, 'role_code');
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.fail('PARAMETRO_INVALIDO', 'El correo no es válido.');
  end if;
  if not exists (select 1 from public.roles where code = v_role) then
    perform private.fail('PARAMETRO_INVALIDO', 'El rol indicado no existe.');
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    perform private.fail('DUPLICADO', 'Ya hay un usuario con ese correo.');
  end if;
  perform private.log_event('profiles', null, 'invitacion', jsonb_build_object('email', v_email, 'role_code', v_role));
  return jsonb_build_object('full_name', v_name, 'email', v_email, 'role_code', v_role);
end $$;

-- Autoriza un enlace para que un usuario existente cree o cambie su contraseña.
create function public.user_access_link_authorize(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('usuarios.gestionar');
  v_id    uuid := private.req_uuid(p, 'id');
  v_row   public.profiles;
  v_email text;
begin
  if v_id = v_actor then
    perform private.fail('OPERACION_NO_PERMITIDA', 'No podés generar un enlace para tu propio usuario.');
  end if;
  select * into v_row from public.profiles where id = v_id;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'El usuario no existe.');
  end if;
  if not v_row.active then
    perform private.fail('ESTADO_INVALIDO', 'Activá el usuario antes de darle un enlace de acceso.');
  end if;
  select email into v_email from auth.users where id = v_id;
  if v_email is null then
    perform private.fail('ESTADO_INVALIDO', 'El usuario no tiene un correo cargado.');
  end if;
  perform private.log_event('profiles', v_id::text, 'enlace_acceso');
  return jsonb_build_object('id', v_id, 'full_name', v_row.full_name, 'email', v_email);
end $$;

revoke execute on function public.user_invite_authorize(jsonb), public.user_access_link_authorize(jsonb) from public, anon;
grant execute on function public.user_invite_authorize(jsonb), public.user_access_link_authorize(jsonb) to authenticated;
