-- =============================================================================
-- 0100 · Fundaciones: esquemas, configuración, errores, fechas y auditoría
-- =============================================================================
-- Convenciones del proyecto (ver docs/arquitectura.md):
--   * Importes en centavos (bigint, sufijo _cents). Nunca float.
--   * Estados como text + CHECK (se amplían con una migración nueva).
--   * Lógica crítica en funciones RPC `public.<modulo>_<accion>(p jsonb) returns jsonb`.
--   * Helpers internos en el esquema `private` (no expuesto por la API).
--   * Errores de negocio: RAISE con HINT = código estable (ej. 'SIN_PERMISO').

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Configuración de la planta (clave → valor JSON). is_pending marca valores
-- provisorios que la planta todavía debe definir.
-- -----------------------------------------------------------------------------
create table public.app_settings (
  key          text primary key check (key ~ '^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$'),
  value        jsonb not null,
  description  text,
  is_pending   boolean not null default false,
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);

create function private.setting(p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select value from public.app_settings where key = p_key
$$;

create function private.plant_timezone()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(private.setting('planta.zona_horaria') #>> '{}', 'America/Argentina/Cordoba')
$$;

-- Fecha operativa de la planta (no la del servidor UTC).
create function private.business_date(p_at timestamptz default now())
returns date language sql stable security definer set search_path = '' as $$
  select (p_at at time zone private.plant_timezone())::date
$$;

-- -----------------------------------------------------------------------------
-- Errores de negocio con código estable para la interfaz.
-- -----------------------------------------------------------------------------
create function private.fail(p_code text, p_message text)
returns void language plpgsql as $$
begin
  raise exception '%', p_message using errcode = 'P0001', hint = p_code;
end $$;

-- Helpers de lectura de parámetros JSON (validación mínima en la base;
-- la validación completa de formato vive en el servidor con zod).
create function private.req_text(p jsonb, p_key text)
returns text language plpgsql immutable as $$
declare v text := nullif(btrim(p ->> p_key), '');
begin
  if v is null then
    perform private.fail('PARAMETRO_REQUERIDO', format('Falta el dato requerido: %s', p_key));
  end if;
  return v;
end $$;

create function private.opt_text(p jsonb, p_key text)
returns text language sql immutable as $$
  select nullif(btrim(p ->> p_key), '')
$$;

create function private.req_uuid(p jsonb, p_key text)
returns uuid language plpgsql immutable as $$
begin
  return private.req_text(p, p_key)::uuid;
exception when invalid_text_representation then
  perform private.fail('PARAMETRO_INVALIDO', format('Identificador inválido: %s', p_key));
  return null;
end $$;

create function private.opt_uuid(p jsonb, p_key text)
returns uuid language plpgsql immutable as $$
begin
  return private.opt_text(p, p_key)::uuid;
exception when invalid_text_representation then
  perform private.fail('PARAMETRO_INVALIDO', format('Identificador inválido: %s', p_key));
  return null;
end $$;

-- -----------------------------------------------------------------------------
-- updated_at automático
-- -----------------------------------------------------------------------------
create function private.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Auditoría (append-only). Registra cambios de filas sensibles y eventos RPC.
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  actor_id     uuid,
  entity       text not null,
  entity_id    text,
  action       text not null,
  old_data     jsonb,
  new_data     jsonb,
  context      jsonb
);
create index audit_log_entity_idx on public.audit_log (entity, entity_id, occurred_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, occurred_at desc);

create function private.forbid_mutation()
returns trigger language plpgsql as $$
begin
  perform private.fail('REGISTRO_INMUTABLE',
    format('Los registros de %s no se modifican ni se eliminan; registrá un movimiento compensatorio.', tg_table_name));
  return null;
end $$;

create trigger audit_log_immutable before update or delete on public.audit_log
  for each row execute function private.forbid_mutation();

create function private.log_event(p_entity text, p_entity_id text, p_action text, p_context jsonb default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, entity, entity_id, action, context)
  values (auth.uid(), p_entity, p_entity_id, p_action, p_context)
$$;

-- Trigger genérico de auditoría por fila.
create function private.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  insert into public.audit_log (actor_id, entity, entity_id, action, old_data, new_data)
  values (auth.uid(), tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'key', v_old ->> 'key'),
          tg_op, v_old, v_new);
  return coalesce(new, old);
end $$;

create trigger app_settings_audit after insert or update or delete on public.app_settings
  for each row execute function private.audit_row();
create trigger app_settings_touch before update on public.app_settings
  for each row execute function private.touch_updated_at();
