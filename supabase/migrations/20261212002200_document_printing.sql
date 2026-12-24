-- =============================================================================
-- 2200 · Impresión del certificado preimpreso y de la oblea perforada
--   * Datos que pide el certificado y no se cargaban.
--   * Foto del vehículo (dorso): bucket privado; la base guarda solo la ruta.
--   * Frente y dorso con impresión registrada por separado.
--   * Ajuste fino en milímetros de la impresora.
-- `create or replace` conserva los privilegios ya otorgados.
-- =============================================================================

alter table public.persons add column province text, add column postal_code text;
alter table public.vehicles
  add column engine_brand text,
  add column body_brand   text,
  add column body_type    text,
  add column fuel         text;
alter table public.inspections
  add column driver_name text,
  add column driver_doc  text;
alter table public.issued_documents
  add column back_print_count integer not null default 0 check (back_print_count >= 0);
alter table public.document_events
  add column side text not null default 'frente' check (side in ('frente', 'dorso'));

insert into public.app_settings (key, value, description, is_pending) values
  ('impresion.ajuste', '{"x": 0, "y": 0}', 'Corrimiento de la impresora en milímetros para el papel preimpreso', false);

-- Bucket privado y sin políticas: solo el servidor lee y escribe, después de
-- autorizar con una RPC. En la base local de demostración no existe Storage.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('verificaciones', 'verificaciones', false, 2097152, array['image/jpeg'])
    on conflict (id) do nothing;
  end if;
end $$;

-- Foto vigente de una verificación: la última cargada.
create function private.inspection_photo(p_inspection_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'created_at', a.created_at)
  from public.inspection_attachments a
  where a.inspection_id = p_inspection_id and a.kind = 'foto'
  order by a.created_at desc, a.id desc limit 1
$$;

-- Verifica que quien pide pueda cargar la foto de esa verificación.
create function private.photo_target(p jsonb)
returns public.inspections language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('verificaciones.crear');
  v_row   public.inspections;
begin
  select * into v_row from public.inspections where id = private.req_uuid(p, 'id');
  if not found or not private.can_view_inspection(v_row) then
    perform private.fail('NO_ENCONTRADO', 'La verificación no existe o no tenés acceso.');
  end if;
  if v_row.status = 'anulada' then
    perform private.fail('ESTADO_INVALIDO', 'La verificación está anulada.');
  end if;
  if v_row.created_by <> v_actor and not private.has_permission('verificaciones.corregir') then
    perform private.fail('SIN_PERMISO', 'Solo quien registró la verificación o un responsable puede cargar la foto.');
  end if;
  return v_row;
end $$;

create function public.inspection_photo_authorize(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return jsonb_build_object('id', (private.photo_target(p)).id);
end $$;

-- Registra una foto ya subida. Las anteriores se conservan.
create function public.inspection_photo_add(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row  public.inspections := private.photo_target(p);
  v_path text := private.req_text(p, 'path');
begin
  if v_path !~ ('^' || v_row.id::text || '/[0-9a-f-]{36}\.jpg$') then
    perform private.fail('PARAMETRO_INVALIDO', 'Ruta de foto inválida.');
  end if;
  insert into public.inspection_attachments (inspection_id, kind, storage_path, mime_type, size_bytes, created_at)
  values (v_row.id, 'foto', v_path, 'image/jpeg', private.opt_int(p, 'size')::integer, clock_timestamp());
  perform private.log_event('inspections', v_row.id::text, 'foto', jsonb_build_object('path', v_path));
  return private.inspection_photo(v_row.id);
end $$;

create function public.inspection_photo_get(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_row  public.inspections;
  v_path text;
begin
  perform private.require_staff();
  select * into v_row from public.inspections where id = private.req_uuid(p, 'id');
  if found and (private.can_view_inspection(v_row) or private.has_permission('documentos.ver')) then
    select a.storage_path into v_path from public.inspection_attachments a
     where a.inspection_id = v_row.id and a.kind = 'foto' order by a.created_at desc, a.id desc limit 1;
  end if;
  if v_path is null then
    perform private.fail('NO_ENCONTRADO', 'No hay foto cargada.');
  end if;
  return jsonb_build_object('path', v_path);
end $$;

-- Corrimiento de la impresora: aplica a todo el frente preimpreso.
create function public.print_offset_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('documentos.configurar');
  v_x numeric;
  v_y numeric;
begin
  if coalesce(jsonb_typeof(p -> 'x'), '') <> 'number' or coalesce(jsonb_typeof(p -> 'y'), '') <> 'number' then
    perform private.fail('PARAMETRO_INVALIDO', 'Indicá el ajuste en milímetros.');
  end if;
  v_x := round((p ->> 'x')::numeric, 1);
  v_y := round((p ->> 'y')::numeric, 1);
  if abs(v_x) > 30 or abs(v_y) > 30 then
    perform private.fail('PARAMETRO_INVALIDO', 'El ajuste no puede superar los 30 mm.');
  end if;
  update public.app_settings set value = jsonb_build_object('x', v_x, 'y', v_y), updated_at = now(), updated_by = v_actor
   where key = 'impresion.ajuste';
  return private.setting('impresion.ajuste');
end $$;

create or replace function public.vehicle_lookup(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_plate text := private.normalize_plate(p ->> 'plate');
  v_vehicle public.vehicles;
  v_today date := private.business_date();
  v_reinsp jsonb;
begin
  perform private.require_staff();
  if length(v_plate) < 5 then
    return jsonb_build_object('plate', v_plate, 'found', false);
  end if;

  select * into v_vehicle from public.vehicles where plate = v_plate;
  if not found then
    return jsonb_build_object('plate', v_plate, 'found', false);
  end if;

  select jsonb_build_object(
           'parent_id', i.id, 'parent_number', i.number, 'parent_result', i.result,
           'parent_date', i.business_date, 'deadline', i.reinspection_deadline,
           'expired', i.reinspection_deadline is not null and i.reinspection_deadline < v_today,
           'pending_defects', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'description', d.description))
                                        from public.inspection_defects d
                                        where d.inspection_id = i.id and d.resolved_by_inspection_id is null), '[]'::jsonb))
    into v_reinsp
  from public.inspections i
  where i.vehicle_id = v_vehicle.id and i.status = 'finalizada' and i.result in ('condicional', 'rechazado')
    and not exists (select 1 from public.inspections c where c.parent_inspection_id = i.id and c.status <> 'anulada')
    and not exists (select 1 from public.inspections n where n.vehicle_id = i.vehicle_id and n.status = 'finalizada'
                    and n.kind = 'inicial' and n.created_at > i.created_at)
  order by i.created_at desc limit 1;

  return jsonb_build_object(
    'plate', v_plate, 'found', true,
    'vehicle', jsonb_build_object('id', v_vehicle.id, 'brand', v_vehicle.brand, 'model', v_vehicle.model,
                                  'year', v_vehicle.year, 'chassis_number', v_vehicle.chassis_number,
                                  'engine_number', v_vehicle.engine_number, 'engine_brand', v_vehicle.engine_brand,
                                  'body_brand', v_vehicle.body_brand, 'body_type', v_vehicle.body_type,
                                  'fuel', v_vehicle.fuel, 'category_id', v_vehicle.category_id),
    'owner', (select jsonb_build_object('id', o.id, 'doc_type', o.doc_type, 'doc_number', o.doc_number,
                                        'full_name', o.full_name, 'phone', o.phone, 'email', o.email,
                                        'address', o.address, 'city', o.city,
                                        'province', o.province, 'postal_code', o.postal_code,
                                        'whatsapp_consent', private.has_consent(o.id, 'whatsapp'))
              from public.persons o where o.id = v_vehicle.owner_person_id),
    'open_inspection', (select jsonb_build_object('id', i.id, 'number', i.number, 'status', i.status)
                        from public.inspections i
                        where i.vehicle_id = v_vehicle.id and i.status in ('en_inspeccion', 'pendiente_cobro')),
    'last_inspections', coalesce((
      select jsonb_agg(x order by x ->> 'created_at' desc) from (
        select jsonb_build_object('id', i.id, 'number', i.number, 'kind', i.kind, 'result', i.result,
                                  'status', i.status, 'business_date', i.business_date,
                                  'valid_until', i.valid_until, 'created_at', i.created_at) as x
        from public.inspections i where i.vehicle_id = v_vehicle.id
        order by i.created_at desc limit 5) s), '[]'::jsonb),
    'reinspection', v_reinsp
  );
end $$;

create or replace function public.inspection_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor     uuid := private.require_permission('verificaciones.crear');
  v_today     date := private.business_date();
  v_kind      text := coalesce(private.opt_text(p, 'kind'), 'inicial');
  v_plate     text := private.normalize_plate(private.req_text(p, 'plate'));
  v_owner     jsonb := coalesce(p -> 'owner', '{}'::jsonb);
  v_veh       jsonb := coalesce(p -> 'vehicle', '{}'::jsonb);
  v_category  uuid := private.opt_uuid(p, 'category_id');
  v_parent    public.inspections;
  v_person    public.persons;
  v_vehicle   public.vehicles;
  v_tariff    public.tariffs;
  v_rule      jsonb;
  v_amount    bigint;
  v_tariff_id uuid;
  v_row       public.inspections;
  v_driver    jsonb := coalesce(p -> 'driver', '{}'::jsonb);
  v_consent   boolean := (p ->> 'whatsapp_consent')::boolean;
begin
  if v_kind not in ('inicial', 'reinspeccion') then
    perform private.fail('PARAMETRO_INVALIDO', 'Tipo de verificación inválido.');
  end if;
  if v_kind = 'reinspeccion' then
    perform private.require_permission('reinspecciones.gestionar');
  end if;

  if (private.opt_text(v_driver, 'full_name') is null) <> (private.opt_text(v_driver, 'doc_number') is null) then
    perform private.fail('PARAMETRO_REQUERIDO', 'Completá el nombre y el documento de quien trae el vehículo.');
  end if;

  -- Titular: alta o actualización por tipo + número de documento.
  insert into public.persons as t (doc_type, doc_number, full_name, phone, email, address, city, province, postal_code)
  values (coalesce(private.opt_text(v_owner, 'doc_type'), 'DNI'),
          upper(regexp_replace(private.req_text(v_owner, 'doc_number'), '[^A-Za-z0-9]', '', 'g')),
          private.req_text(v_owner, 'full_name'),
          private.opt_text(v_owner, 'phone'), lower(private.opt_text(v_owner, 'email')),
          private.opt_text(v_owner, 'address'), private.opt_text(v_owner, 'city'),
          private.opt_text(v_owner, 'province'), private.opt_text(v_owner, 'postal_code'))
  on conflict (doc_type, doc_number) do update
     set full_name = excluded.full_name,
         phone     = coalesce(excluded.phone, t.phone),
         email     = coalesce(excluded.email, t.email),
         address   = coalesce(excluded.address, t.address),
         city      = coalesce(excluded.city, t.city),
         province  = coalesce(excluded.province, t.province),
         postal_code = coalesce(excluded.postal_code, t.postal_code)
  returning * into v_person;

  if v_consent is not null and v_consent is distinct from private.has_consent(v_person.id, 'whatsapp') then
    if v_consent and v_person.phone is null then
      perform private.fail('PARAMETRO_REQUERIDO', 'Para registrar el consentimiento de WhatsApp cargá un teléfono.');
    end if;
    insert into public.contact_consents (person_id, channel, status, source)
    values (v_person.id, 'whatsapp', case when v_consent then 'otorgado' else 'revocado' end, 'mostrador');
  end if;

  -- Reinspección: valida la verificación de origen.
  if v_kind = 'reinspeccion' then
    select * into v_parent from public.inspections where id = private.req_uuid(p, 'parent_inspection_id') for update;
    if not found or v_parent.status <> 'finalizada' or v_parent.result not in ('condicional', 'rechazado') then
      perform private.fail('REINSPECCION_INVALIDA', 'La verificación de origen no admite reinspección.');
    end if;
    if exists (select 1 from public.inspections c where c.parent_inspection_id = v_parent.id and c.status <> 'anulada') then
      perform private.fail('REINSPECCION_INVALIDA', 'La verificación de origen ya tiene una reinspección registrada.');
    end if;
    if v_parent.reinspection_deadline is not null and v_parent.reinspection_deadline < v_today then
      perform private.fail('PLAZO_VENCIDO', format('El plazo de reinspección venció el %s. Registrá una verificación nueva.',
                                                    to_char(v_parent.reinspection_deadline, 'DD/MM/YYYY')));
    end if;
    v_category := v_parent.category_id;
  end if;

  if v_category is null then
    perform private.fail('PARAMETRO_REQUERIDO', 'Seleccioná la categoría del vehículo.');
  end if;
  if not exists (select 1 from public.vehicle_categories where id = v_category and active) then
    perform private.fail('PARAMETRO_INVALIDO', 'La categoría no existe o está inactiva.');
  end if;

  -- Vehículo: alta o actualización por dominio.
  insert into public.vehicles as t (plate, brand, model, year, chassis_number, engine_number,
                                    engine_brand, body_brand, body_type, fuel, category_id, owner_person_id)
  values (v_plate, private.opt_text(v_veh, 'brand'), private.opt_text(v_veh, 'model'),
          nullif(v_veh ->> 'year', '')::smallint,
          upper(private.opt_text(v_veh, 'chassis_number')), upper(private.opt_text(v_veh, 'engine_number')),
          private.opt_text(v_veh, 'engine_brand'), private.opt_text(v_veh, 'body_brand'),
          private.opt_text(v_veh, 'body_type'), private.opt_text(v_veh, 'fuel'),
          v_category, v_person.id)
  on conflict (plate) do update
     set brand           = coalesce(excluded.brand, t.brand),
         model           = coalesce(excluded.model, t.model),
         year            = coalesce(excluded.year, t.year),
         chassis_number  = coalesce(excluded.chassis_number, t.chassis_number),
         engine_number   = coalesce(excluded.engine_number, t.engine_number),
         engine_brand    = coalesce(excluded.engine_brand, t.engine_brand),
         body_brand      = coalesce(excluded.body_brand, t.body_brand),
         body_type       = coalesce(excluded.body_type, t.body_type),
         fuel            = coalesce(excluded.fuel, t.fuel),
         category_id     = excluded.category_id,
         owner_person_id = excluded.owner_person_id
  returning * into v_vehicle;

  if v_kind = 'reinspeccion' and v_parent.vehicle_id <> v_vehicle.id then
    perform private.fail('REINSPECCION_INVALIDA', 'La reinspección debe ser del mismo vehículo.');
  end if;

  -- Importe (snapshot): nunca se recalcula si cambia la tarifa.
  if v_kind = 'inicial' then
    v_tariff := private.current_tariff(v_category, 'inspeccion', v_today);
    if v_tariff.id is null then
      perform private.fail('TARIFA_NO_CONFIGURADA', 'La categoría no tiene una tarifa vigente. Configurala en Tarifas.');
    end if;
    v_amount := v_tariff.amount_cents;
    v_tariff_id := v_tariff.id;
  else
    v_rule := private.reinspection_rule(v_parent.result);
    if v_rule -> 'cobra' is null or jsonb_typeof(v_rule -> 'cobra') <> 'boolean' then
      perform private.fail('CONFIGURACION_PENDIENTE', 'Falta definir si la reinspección se cobra (Configuración → Reinspecciones).');
    end if;
    if (v_rule ->> 'cobra')::boolean then
      v_tariff := private.current_tariff(v_category, 'reinspeccion', v_today);
      if v_tariff.id is null then
        perform private.fail('TARIFA_NO_CONFIGURADA', 'La categoría no tiene tarifa de reinspección vigente.');
      end if;
      v_amount := v_tariff.amount_cents;
      v_tariff_id := v_tariff.id;
    else
      v_amount := 0;
    end if;
  end if;

  begin
    insert into public.inspections (kind, parent_inspection_id, vehicle_id, owner_person_id,
                                    vehicle_snapshot, owner_snapshot, category_id, tariff_id, amount_cents,
                                    line_id, inspector_id, business_date, created_by, driver_name, driver_doc)
    values (v_kind, v_parent.id, v_vehicle.id, v_person.id,
            jsonb_build_object('plate', v_vehicle.plate, 'brand', v_vehicle.brand, 'model', v_vehicle.model,
                               'year', v_vehicle.year, 'chassis_number', v_vehicle.chassis_number,
                               'engine_number', v_vehicle.engine_number,
                               'engine_brand', coalesce(v_vehicle.engine_brand, v_vehicle.brand),
                               'body_brand', coalesce(v_vehicle.body_brand, v_vehicle.brand),
                               'body_type', v_vehicle.body_type, 'fuel', v_vehicle.fuel),
            jsonb_build_object('doc_type', v_person.doc_type, 'doc_number', v_person.doc_number,
                               'full_name', v_person.full_name, 'phone', v_person.phone, 'email', v_person.email,
                               'address', v_person.address, 'city', v_person.city,
                               'province', v_person.province, 'postal_code', v_person.postal_code),
            v_category, v_tariff_id, v_amount,
            private.opt_uuid(p, 'line_id'), coalesce(private.opt_uuid(p, 'inspector_id'), v_actor),
            v_today, v_actor, private.opt_text(v_driver, 'full_name'),
            upper(regexp_replace(private.opt_text(v_driver, 'doc_number'), '[^A-Za-z0-9]', '', 'g')))
    returning * into v_row;
  exception when unique_violation then
    perform private.fail('VERIFICACION_ABIERTA', format('El dominio %s ya tiene una verificación en curso o una reinspección registrada.', v_plate));
  end;

  return jsonb_build_object('id', v_row.id, 'number', v_row.number, 'amount_cents', v_row.amount_cents, 'status', v_row.status);
end $$;

create or replace function private.inspection_snapshot(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'inspection', jsonb_build_object('number', i.number, 'kind', i.kind, 'result', i.result,
                                     'business_date', i.business_date, 'valid_until', i.valid_until,
                                     'reinspection_deadline', i.reinspection_deadline, 'observations', i.observations,
                                     'amount_cents', i.amount_cents),
    'vehicle', i.vehicle_snapshot,
    'owner', i.owner_snapshot,
    -- Quien trae el vehículo; si no se indicó, es el titular.
    'driver', jsonb_build_object('full_name', coalesce(i.driver_name, i.owner_snapshot ->> 'full_name'),
                                 'doc_number', coalesce(i.driver_doc, i.owner_snapshot ->> 'doc_number')),
    'category', jsonb_build_object('code', c.code, 'name', c.name),
    'line', (select jsonb_build_object('code', l.code, 'name', l.name) from public.inspection_lines l where l.id = i.line_id),
    'inspector', jsonb_build_object('full_name', private.profile_name(i.inspector_id)),
    'defects', coalesce((select jsonb_agg(d.description order by d.created_at) from public.inspection_defects d
                         where d.inspection_id = i.id), '[]'::jsonb),
    'plant', private.setting('planta.datos')
  )
  from public.inspections i join public.vehicle_categories c on c.id = i.category_id
  where i.id = p_id
$$;

create or replace function public.inspection_get(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_row public.inspections;
begin
  perform private.require_staff();
  select * into v_row from public.inspections where id = private.req_uuid(p, 'id');
  if not found or not private.can_view_inspection(v_row) then
    perform private.fail('NO_ENCONTRADO', 'La verificación no existe o no tenés acceso.');
  end if;
  return jsonb_build_object(
    'inspection', to_jsonb(v_row) - 'vehicle_snapshot' - 'owner_snapshot',
    'vehicle', v_row.vehicle_snapshot, 'owner', v_row.owner_snapshot,
    'category', (select jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name) from public.vehicle_categories c where c.id = v_row.category_id),
    'line', (select jsonb_build_object('id', l.id, 'name', l.name) from public.inspection_lines l where l.id = v_row.line_id),
    'created_by_name', private.profile_name(v_row.created_by),
    'inspector_name', private.profile_name(v_row.inspector_id),
    'defects', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'description', d.description, 'notes', d.notes,
                                                             'resolved_by_inspection_id', d.resolved_by_inspection_id) order by d.created_at)
                         from public.inspection_defects d where d.inspection_id = v_row.id), '[]'::jsonb),
    'parent', (select jsonb_build_object('id', x.id, 'number', x.number, 'result', x.result)
               from public.inspections x where x.id = v_row.parent_inspection_id),
    'parent_defects', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'description', d.description, 'notes', d.notes,
                                                                    'resolved_by_inspection_id', d.resolved_by_inspection_id) order by d.created_at)
                                from public.inspection_defects d where d.inspection_id = v_row.parent_inspection_id), '[]'::jsonb),
    'reinspection', (select jsonb_build_object('id', x.id, 'number', x.number, 'status', x.status, 'result', x.result)
                     from public.inspections x where x.parent_inspection_id = v_row.id and x.status <> 'anulada'),
    'payment_lines', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'method', m.name, 'method_kind', m.kind, 'plan', f.name,
                                          'amount_cents', l.amount_cents, 'surcharge_cents', l.surcharge_cents,
                                          'reference', l.reference, 'status', l.status,
                                          'settlement_status', l.settlement_status, 'account', a.name) order by l.created_at)
      from public.payments pa join public.payment_lines l on l.payment_id = pa.id
      join public.payment_methods m on m.id = l.method_id
      left join public.financing_plans f on f.id = l.plan_id
      left join public.customer_accounts a on a.id = l.customer_account_id
      where pa.inspection_id = v_row.id), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'kind', k.code, 'kind_name', k.name, 'full_number', d.full_number,
                                          'status', d.status, 'print_count', d.print_count,
                                          'mode', (select t.layout -> 'page' ->> 'mode' from public.document_templates t where t.id = d.template_id),
                                          'issued_at', d.issued_at) order by d.issued_at)
      from public.issued_documents d join public.document_kinds k on k.id = d.kind_id
      where d.inspection_id = v_row.id), '[]'::jsonb),
    'photo', private.inspection_photo(v_row.id),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('event', e.event, 'from_status', e.from_status, 'to_status', e.to_status,
                                          'actor', private.profile_name(e.actor_id), 'occurred_at', e.occurred_at) order by e.occurred_at)
      from public.inspection_events e where e.inspection_id = v_row.id), '[]'::jsonb)
  );
end $$;

create or replace function public.documents_overview(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_total bigint; v_rows jsonb;
begin
  perform private.require_permission('documentos.ver');
  with f as (
    select d.* from public.issued_documents d
    where (private.opt_text(p, 'status') is null or d.status = private.opt_text(p, 'status'))
      and (private.opt_text(p, 'q') is null or d.full_number ilike '%' || private.opt_text(p, 'q') || '%'
           or d.data_snapshot -> 'vehicle' ->> 'plate' ilike private.normalize_plate(p ->> 'q') || '%')
  )
  select (select count(*) from f),
         coalesce((select jsonb_agg(x) from (
           select jsonb_build_object('id', f.id, 'kind', k.name, 'kind_code', k.code, 'full_number', f.full_number,
                    'plate', f.data_snapshot -> 'vehicle' ->> 'plate', 'inspection_id', f.inspection_id,
                    'status', f.status, 'print_count', f.print_count,
                    'mode', (select t.layout -> 'page' ->> 'mode' from public.document_templates t where t.id = f.template_id),
                    'issued_at', f.issued_at,
                    'issued_by', private.profile_name(f.issued_by), 'annul_reason', f.annul_reason) as x
           from f join public.document_kinds k on k.id = f.kind_id
           order by f.issued_at desc limit private.page_size(p) offset private.page_offset(p)) s), '[]'::jsonb)
    into v_total, v_rows;
  return jsonb_build_object(
    'rows', v_rows, 'total', v_total,
    'page', greatest(coalesce((p ->> 'page')::integer, 1), 1), 'page_size', private.page_size(p),
    'series', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'kind', k.name, 'kind_code', k.code, 'code', s.code, 'prefix', s.prefix,
               'range_start', s.range_start, 'range_end', s.range_end, 'next_number', s.next_number, 'pad_length', s.pad_length, 'active', s.active,
               'remaining', case when s.range_end is not null then s.range_end - s.next_number + 1 end,
               'issued', (select count(*) from public.issued_documents d where d.series_id = s.id),
               'annulled', (select count(*) from public.issued_documents d where d.series_id = s.id and d.status = 'anulado'))
             order by k.code, s.created_at desc)
      from public.document_series s join public.document_kinds k on k.id = s.kind_id), '[]'::jsonb),
    'templates', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'kind', k.name, 'kind_code', k.code, 'name', t.name,
                                          'version', t.version, 'status', t.status) order by k.code, t.version desc)
      from public.document_templates t join public.document_kinds k on k.id = t.kind_id), '[]'::jsonb));
end $$;

create or replace function public.document_get(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_permission('documentos.ver');
  select jsonb_build_object('id', d.id, 'kind', k.code, 'kind_name', k.name, 'full_number', d.full_number,
                            'status', d.status, 'print_count', d.print_count,
                            'back_print_count', d.back_print_count, 'inspection_id', d.inspection_id,
                            'photo', private.inspection_photo(d.inspection_id),
                            'print_offset', private.setting('impresion.ajuste'), 'issued_at', d.issued_at,
                            'data', d.data_snapshot || jsonb_build_object('documents', coalesce((
                              -- Números vigentes de la misma verificación (el certificado lleva el de la oblea).
                              select jsonb_object_agg(k2.code, d2.full_number)
                              from public.issued_documents d2 join public.document_kinds k2 on k2.id = d2.kind_id
                              where d2.inspection_id = d.inspection_id and d2.status = 'emitido'), '{}'::jsonb)),
                             'layout', t.layout, 'template_name', t.name, 'template_version', t.version)
    into v
  from public.issued_documents d join public.document_kinds k on k.id = d.kind_id
  left join public.document_templates t on t.id = d.template_id
  where d.id = private.req_uuid(p, 'id');
  if v is null then
    perform private.fail('NO_ENCONTRADO', 'El documento no existe.');
  end if;
  return v;
end $$;

create or replace function public.document_register_print(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.issued_documents;
  v_side text := coalesce(private.opt_text(p, 'side'), 'frente');
  v_reprint boolean;
begin
  perform private.require_permission('documentos.emitir');
  if v_side not in ('frente', 'dorso') then
    perform private.fail('PARAMETRO_INVALIDO', 'Indicá frente o dorso.');
  end if;
  select * into v_doc from public.issued_documents where id = private.req_uuid(p, 'id') for update;
  if not found or v_doc.status <> 'emitido' then
    perform private.fail('ESTADO_INVALIDO', 'Solo se imprimen documentos vigentes.');
  end if;
  -- Frente y dorso se imprimen por separado: cada lado tiene su primera impresión.
  v_reprint := case v_side when 'frente' then v_doc.print_count else v_doc.back_print_count end > 0;
  if v_reprint then
    perform private.require_permission('documentos.reimprimir');
    perform private.req_text(p, 'reason');
  end if;
  update public.issued_documents
     set print_count = print_count + (v_side = 'frente')::integer,
         back_print_count = back_print_count + (v_side = 'dorso')::integer
   where id = v_doc.id returning * into v_doc;
  insert into public.document_events (document_id, event, reason, side)
  values (v_doc.id, case when v_reprint then 'reimpresion' else 'impresion' end, private.opt_text(p, 'reason'), v_side);
  return jsonb_build_object('id', v_doc.id, 'print_count', v_doc.print_count,
                            'back_print_count', v_doc.back_print_count, 'reprint', v_reprint);
end $$;

create or replace function public.document_config_get(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('documentos.ver');
  return jsonb_build_object(
    'print_offset', private.setting('impresion.ajuste'),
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

create or replace function private.validate_layout(p_layout jsonb)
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
  if coalesce(p_layout -> 'page' ->> 'mode', 'normal') not in ('normal', 'preprinted', 'punch') then
    perform private.fail('PARAMETRO_INVALIDO', 'El modo de página no es válido.');
  end if;
  if coalesce(jsonb_typeof(p_layout -> 'back'), 'array') <> 'array' then
    perform private.fail('PARAMETRO_INVALIDO', '"back" (dorso) debe ser una lista.');
  end if;
  if exists (select 1 from jsonb_array_elements((p_layout -> 'elements') || coalesce(p_layout -> 'back', '[]'::jsonb)) e
              where coalesce(e ->> 'type', '') not in ('text', 'field', 'number', 'list', 'box', 'photo')
                 or coalesce(jsonb_typeof(e -> 'x'), '') <> 'number' or coalesce(jsonb_typeof(e -> 'y'), '') <> 'number'
                 or coalesce(jsonb_typeof(e -> 'w'), '') <> 'number') then
    perform private.fail('PARAMETRO_INVALIDO', 'Cada elemento necesita "type" válido y posición x, y, w en milímetros.');
  end if;
end $$;

revoke execute on function
  public.inspection_photo_authorize(jsonb), public.inspection_photo_add(jsonb),
  public.inspection_photo_get(jsonb), public.print_offset_save(jsonb)
from public, anon;
grant execute on function
  public.inspection_photo_authorize(jsonb), public.inspection_photo_add(jsonb),
  public.inspection_photo_get(jsonb), public.print_offset_save(jsonb)
to authenticated;
revoke execute on function private.inspection_photo(uuid), private.photo_target(jsonb) from public, anon, authenticated;
