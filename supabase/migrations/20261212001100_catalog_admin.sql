-- =============================================================================
-- 1100 · Administración de catálogos: categorías, líneas, defectos y
--        configuración de documentos (series, formatos y reglas de emisión).
-- =============================================================================
-- Las migraciones 0100–1000 ya están aplicadas en Supabase: todo cambio va en
-- migraciones nuevas. Cada RPC valida permisos; todo queda auditado.

create trigger inspection_lines_audit after insert or update or delete on public.inspection_lines
  for each row execute function private.audit_row();
create trigger defect_catalog_audit after insert or update or delete on public.defect_catalog
  for each row execute function private.audit_row();
create trigger document_rules_audit after insert or delete on public.document_rules
  for each row execute function private.audit_row();

create function private.opt_bool(p jsonb, p_key text, p_default boolean)
returns boolean language sql immutable as $$
  select coalesce((p ->> p_key)::boolean, p_default)
$$;

create function private.opt_int(p jsonb, p_key text)
returns bigint language plpgsql immutable as $$
declare v text := nullif(btrim(p ->> p_key), '');
begin
  if v is null then return null; end if;
  if v !~ '^-?\d+$' then
    perform private.fail('PARAMETRO_INVALIDO', format('El valor de %s debe ser un número entero.', p_key));
  end if;
  return v::bigint;
end $$;

-- -----------------------------------------------------------------------------
-- Lectura
-- -----------------------------------------------------------------------------
create function public.catalog_admin_overview(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := private.business_date();
begin
  perform private.require_permission('configuracion.ver');
  return jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'code', c.code, 'name', c.name, 'description', c.description,
               'validity_months', c.validity_months, 'active', c.active, 'sort', c.sort,
               'tariff_cents', (private.current_tariff(c.id, 'inspeccion', v_today)).amount_cents,
               'inspections', (select count(*) from public.inspections i where i.category_id = c.id))
             order by c.sort, c.name)
      from public.vehicle_categories c), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'name', l.name, 'active', l.active, 'sort', l.sort)
             order by l.sort, l.name)
      from public.inspection_lines l), '[]'::jsonb),
    'defects', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'code', d.code, 'description', d.description,
                                          'group_name', d.group_name, 'active', d.active)
             order by d.group_name nulls last, d.code)
      from public.defect_catalog d), '[]'::jsonb)
  );
end $$;

create function public.document_config_get(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('documentos.ver');
  return jsonb_build_object(
    'kinds', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', k.id, 'code', k.code, 'name', k.name, 'active', k.active,
               'rules', coalesce((select jsonb_agg(r.result order by r.result) from public.document_rules r where r.kind_id = k.id), '[]'::jsonb),
               'series', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', s.id, 'code', s.code, 'prefix', s.prefix, 'pad_length', s.pad_length,
                          'range_start', s.range_start, 'range_end', s.range_end, 'next_number', s.next_number,
                          'active', s.active, 'created_at', s.created_at,
                          'remaining', case when s.range_end is null then null else s.range_end - s.next_number + 1 end,
                          'issued', (select count(*) from public.issued_documents d where d.series_id = s.id))
                        order by s.active desc, s.created_at desc)
                 from public.document_series s where s.kind_id = k.id), '[]'::jsonb),
               'templates', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', t.id, 'version', t.version, 'name', t.name, 'status', t.status,
                          'layout', t.layout, 'created_at', t.created_at)
                        order by t.version desc)
                 from public.document_templates t where t.kind_id = k.id), '[]'::jsonb))
             order by k.name)
      from public.document_kinds k), '[]'::jsonb)
  );
end $$;

-- -----------------------------------------------------------------------------
-- Categorías, líneas y defectos (configuracion.gestionar)
-- -----------------------------------------------------------------------------
create function public.category_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id     uuid := private.opt_uuid(p, 'id');
  v_code   text := upper(regexp_replace(private.req_text(p, 'code'), '\s+', '_', 'g'));
  v_months bigint := private.opt_int(p, 'validity_months');
  v_row    public.vehicle_categories;
begin
  perform private.require_permission('configuracion.gestionar');
  if v_code !~ '^[A-Z0-9_]{1,20}$' then
    perform private.fail('PARAMETRO_INVALIDO', 'El código admite letras, números y guion bajo (hasta 20).');
  end if;
  if v_months is not null and v_months not between 1 and 120 then
    perform private.fail('PARAMETRO_INVALIDO', 'La vigencia debe estar entre 1 y 120 meses.');
  end if;

  if v_id is null then
    insert into public.vehicle_categories (code, name, description, validity_months, active, sort)
    values (v_code, private.req_text(p, 'name'), private.opt_text(p, 'description'), v_months,
            private.opt_bool(p, 'active', true), coalesce(private.opt_int(p, 'sort'), 0))
    returning * into v_row;
  else
    update public.vehicle_categories
       set code = v_code, name = private.req_text(p, 'name'), description = private.opt_text(p, 'description'),
           validity_months = v_months, active = private.opt_bool(p, 'active', true),
           sort = coalesce(private.opt_int(p, 'sort'), sort)
     where id = v_id returning * into v_row;
    if not found then perform private.fail('NO_ENCONTRADO', 'La categoría no existe.'); end if;
  end if;
  return to_jsonb(v_row);
exception when unique_violation then
  perform private.fail('DUPLICADO', 'Ya existe una categoría con ese código.');
end $$;

create function public.line_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id  uuid := private.opt_uuid(p, 'id');
  v_row public.inspection_lines;
begin
  perform private.require_permission('configuracion.gestionar');
  if v_id is null then
    insert into public.inspection_lines (code, name, active, sort)
    values (upper(private.req_text(p, 'code')), private.req_text(p, 'name'),
            private.opt_bool(p, 'active', true), coalesce(private.opt_int(p, 'sort'), 0))
    returning * into v_row;
  else
    update public.inspection_lines
       set code = upper(private.req_text(p, 'code')), name = private.req_text(p, 'name'),
           active = private.opt_bool(p, 'active', true), sort = coalesce(private.opt_int(p, 'sort'), sort)
     where id = v_id returning * into v_row;
    if not found then perform private.fail('NO_ENCONTRADO', 'La línea no existe.'); end if;
  end if;
  return to_jsonb(v_row);
exception when unique_violation then
  perform private.fail('DUPLICADO', 'Ya existe una línea con ese código.');
end $$;

create function public.defect_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id  uuid := private.opt_uuid(p, 'id');
  v_row public.defect_catalog;
begin
  perform private.require_permission('configuracion.gestionar');
  if v_id is null then
    insert into public.defect_catalog (code, description, group_name, active)
    values (upper(private.req_text(p, 'code')), private.req_text(p, 'description'),
            private.opt_text(p, 'group_name'), private.opt_bool(p, 'active', true))
    returning * into v_row;
  else
    -- Los defectos ya registrados en verificaciones guardan su descripción: editar
    -- el catálogo no altera el historial.
    update public.defect_catalog
       set code = upper(private.req_text(p, 'code')), description = private.req_text(p, 'description'),
           group_name = private.opt_text(p, 'group_name'), active = private.opt_bool(p, 'active', true)
     where id = v_id returning * into v_row;
    if not found then perform private.fail('NO_ENCONTRADO', 'El defecto no existe.'); end if;
  end if;
  return to_jsonb(v_row);
exception when unique_violation then
  perform private.fail('DUPLICADO', 'Ya existe un defecto con ese código.');
end $$;

-- -----------------------------------------------------------------------------
-- Documentos (documentos.configurar)
-- -----------------------------------------------------------------------------
create function private.document_kind_by_code(p_code text)
returns public.document_kinds language plpgsql stable security definer set search_path = '' as $$
declare v public.document_kinds;
begin
  select * into v from public.document_kinds where code = p_code;
  if not found then perform private.fail('NO_ENCONTRADO', 'Tipo de documento inexistente.'); end if;
  return v;
end $$;

-- Carga un lote de numeración. Evita rangos superpuestos con el mismo prefijo,
-- que producirían números impresos repetidos.
create function public.document_series_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind     public.document_kinds := private.document_kind_by_code(private.req_text(p, 'kind_code'));
  v_prefix   text := coalesce(p ->> 'prefix', '');
  v_pad      bigint := coalesce(private.opt_int(p, 'pad_length'), 6);
  v_start    bigint := private.opt_int(p, 'range_start');
  v_end      bigint := private.opt_int(p, 'range_end');
  v_activate boolean := private.opt_bool(p, 'activate', true);
  v_row      public.document_series;
begin
  perform private.require_permission('documentos.configurar');
  if v_prefix !~ '^[A-Z0-9-]{0,10}$' then
    perform private.fail('PARAMETRO_INVALIDO', 'El prefijo admite mayúsculas, números y guion (hasta 10).');
  end if;
  if v_pad not between 1 and 12 then
    perform private.fail('PARAMETRO_INVALIDO', 'Los dígitos deben estar entre 1 y 12.');
  end if;
  if v_start is null or v_start < 1 then
    perform private.fail('PARAMETRO_REQUERIDO', 'Indicá el número inicial del lote.');
  end if;
  if v_end is not null and v_end < v_start then
    perform private.fail('PARAMETRO_INVALIDO', 'El número final no puede ser menor que el inicial.');
  end if;
  if length(coalesce(v_end, v_start)::text) > v_pad then
    perform private.fail('PARAMETRO_INVALIDO', 'Los números del lote tienen más dígitos que los configurados.');
  end if;

  perform 1 from public.document_series where prefix = v_prefix for update;
  if exists (select 1 from public.document_series s
              where s.prefix = v_prefix
                and s.range_start <= coalesce(v_end, 9223372036854775807)
                and v_start <= coalesce(s.range_end, 9223372036854775807)) then
    perform private.fail('PARAMETRO_INVALIDO', 'El rango se superpone con otro lote del mismo prefijo.');
  end if;

  if v_activate then
    update public.document_series set active = false where kind_id = v_kind.id and active;
  end if;
  insert into public.document_series (kind_id, code, prefix, pad_length, range_start, range_end, next_number, active)
  values (v_kind.id, private.req_text(p, 'code'), v_prefix, v_pad, v_start, v_end, v_start, v_activate)
  returning * into v_row;
  return to_jsonb(v_row);
exception when unique_violation then
  perform private.fail('DUPLICADO', 'Ya existe un lote con ese código para este tipo de documento.');
end $$;

create function public.document_series_set_active(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row    public.document_series;
  v_active boolean := private.opt_bool(p, 'active', true);
begin
  perform private.require_permission('documentos.configurar');
  select * into v_row from public.document_series where id = private.req_uuid(p, 'id') for update;
  if not found then perform private.fail('NO_ENCONTRADO', 'El lote no existe.'); end if;

  if v_active then
    if v_row.range_end is not null and v_row.next_number > v_row.range_end then
      perform private.fail('DOCUMENTO_SIN_NUMEROS', 'Ese lote no tiene números disponibles.');
    end if;
    update public.document_series set active = false where kind_id = v_row.kind_id and active and id <> v_row.id;
  elsif exists (select 1 from public.document_rules where kind_id = v_row.kind_id) then
    perform private.fail('OPERACION_NO_PERMITIDA',
      'Hay resultados que emiten este documento. Activá otro lote o quitá la regla antes de desactivarlo.');
  end if;
  update public.document_series set active = v_active where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end $$;

create function public.document_rule_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind    public.document_kinds := private.document_kind_by_code(private.req_text(p, 'kind_code'));
  v_result  text := private.req_text(p, 'result');
  v_enabled boolean := private.opt_bool(p, 'enabled', true);
begin
  perform private.require_permission('documentos.configurar');
  if v_result not in ('aprobado', 'condicional', 'rechazado') then
    perform private.fail('PARAMETRO_INVALIDO', 'Resultado inválido.');
  end if;
  if v_enabled then
    if not exists (select 1 from public.document_series where kind_id = v_kind.id and active) then
      perform private.fail('CONFIGURACION_PENDIENTE',
        'Cargá y activá un lote de numeración para este documento antes de asignarlo a un resultado.');
    end if;
    insert into public.document_rules (result, kind_id) values (v_result, v_kind.id) on conflict do nothing;
  else
    delete from public.document_rules where result = v_result and kind_id = v_kind.id;
  end if;
  return jsonb_build_object('result', v_result, 'kind_code', v_kind.code, 'enabled', v_enabled);
end $$;

create function private.validate_layout(p_layout jsonb)
returns void language plpgsql immutable as $$
declare
  v_w numeric;
  v_h numeric;
begin
  if coalesce(jsonb_typeof(p_layout), '') <> 'object' or coalesce(jsonb_typeof(p_layout -> 'page'), '') <> 'object'
     or coalesce(jsonb_typeof(p_layout -> 'elements'), '') <> 'array' then
    perform private.fail('PARAMETRO_INVALIDO', 'El formato debe tener "page" (objeto) y "elements" (lista).');
  end if;
  if coalesce(jsonb_typeof(p_layout -> 'page' -> 'width_mm'), '') <> 'number' or coalesce(jsonb_typeof(p_layout -> 'page' -> 'height_mm'), '') <> 'number' then
    perform private.fail('PARAMETRO_INVALIDO', 'Indicá el ancho y el alto de la página en milímetros.');
  end if;
  v_w := (p_layout -> 'page' ->> 'width_mm')::numeric;
  v_h := (p_layout -> 'page' ->> 'height_mm')::numeric;
  if v_w not between 10 and 1000 or v_h not between 10 and 1000 then
    perform private.fail('PARAMETRO_INVALIDO', 'Las medidas de página deben estar entre 10 y 1000 mm.');
  end if;
  if exists (select 1 from jsonb_array_elements(p_layout -> 'elements') e
              where coalesce(e ->> 'type', '') not in ('text', 'field', 'number', 'list', 'box')
                 or coalesce(jsonb_typeof(e -> 'x'), '') <> 'number' or coalesce(jsonb_typeof(e -> 'y'), '') <> 'number'
                 or coalesce(jsonb_typeof(e -> 'w'), '') <> 'number') then
    perform private.fail('PARAMETRO_INVALIDO', 'Cada elemento necesita "type" válido y posición x, y, w en milímetros.');
  end if;
end $$;

-- Nueva versión de formato. Las versiones no se editan: se crea otra.
create function public.document_template_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind     public.document_kinds := private.document_kind_by_code(private.req_text(p, 'kind_code'));
  v_layout   jsonb := p -> 'layout';
  v_activate boolean := private.opt_bool(p, 'activate', false);
  v_version  integer;
  v_row      public.document_templates;
begin
  perform private.require_permission('documentos.configurar');
  perform private.validate_layout(v_layout);
  perform 1 from public.document_kinds where id = v_kind.id for update;
  select coalesce(max(version), 0) + 1 into v_version from public.document_templates where kind_id = v_kind.id;
  if v_activate then
    update public.document_templates set status = 'archivada' where kind_id = v_kind.id and status = 'activa';
  end if;
  insert into public.document_templates (kind_id, version, name, layout, status)
  values (v_kind.id, v_version, private.req_text(p, 'name'), v_layout, case when v_activate then 'activa' else 'borrador' end)
  returning * into v_row;
  return to_jsonb(v_row);
end $$;

create function public.document_template_activate(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.document_templates;
begin
  perform private.require_permission('documentos.configurar');
  select * into v_row from public.document_templates where id = private.req_uuid(p, 'id') for update;
  if not found then perform private.fail('NO_ENCONTRADO', 'El formato no existe.'); end if;
  update public.document_templates set status = 'archivada' where kind_id = v_row.kind_id and status = 'activa' and id <> v_row.id;
  update public.document_templates set status = 'activa' where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end $$;

-- -----------------------------------------------------------------------------
-- Privilegios de las funciones nuevas
-- -----------------------------------------------------------------------------
revoke execute on function
  public.catalog_admin_overview(jsonb), public.document_config_get(jsonb), public.category_save(jsonb),
  public.line_save(jsonb), public.defect_save(jsonb), public.document_series_create(jsonb),
  public.document_series_set_active(jsonb), public.document_rule_set(jsonb),
  public.document_template_create(jsonb), public.document_template_activate(jsonb)
  from public, anon;
grant execute on function
  public.catalog_admin_overview(jsonb), public.document_config_get(jsonb), public.category_save(jsonb),
  public.line_save(jsonb), public.defect_save(jsonb), public.document_series_create(jsonb),
  public.document_series_set_active(jsonb), public.document_rule_set(jsonb),
  public.document_template_create(jsonb), public.document_template_activate(jsonb)
  to authenticated;
revoke execute on function
  private.opt_bool(jsonb, text, boolean), private.opt_int(jsonb, text),
  private.document_kind_by_code(text), private.validate_layout(jsonb)
  from public, anon;
