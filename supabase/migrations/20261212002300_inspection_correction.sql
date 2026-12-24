-- =============================================================================
-- 2300 · Corrección de datos de una verificación
--   * Titular, vehículo y quien lo trae. El dominio no: identifica al vehículo.
--   * Abierta: quien la registró. Finalizada: solo un responsable y con motivo.
--   * Los documentos sin imprimir toman el dato corregido; los impresos quedan
--     marcados como desactualizados hasta anularlos y emitir otro.
-- =============================================================================

-- Un documento impreso cuyos datos ya no coinciden con la verificación.
-- La oblea perforada no lleva datos impresos.
create function private.document_outdated(p_doc public.issued_documents)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select p_doc.data_snapshot -> 'vehicle' is distinct from s.now -> 'vehicle'
        or (p_doc.data_snapshot -> 'owner') - 'phone' - 'email' is distinct from (s.now -> 'owner') - 'phone' - 'email'
        or (p_doc.data_snapshot ? 'driver' and p_doc.data_snapshot -> 'driver' is distinct from s.now -> 'driver')
    from (select private.inspection_snapshot(p_doc.inspection_id) as now) s
    where p_doc.status = 'emitido' and p_doc.inspection_id is not null
      and coalesce((select t.layout -> 'page' ->> 'mode' from public.document_templates t where t.id = p_doc.template_id), 'normal') <> 'punch'
  ), false)
$$;

create function public.inspection_correct(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('verificaciones.crear');
  v_owner   jsonb := coalesce(p -> 'owner', '{}'::jsonb);
  v_veh     jsonb := coalesce(p -> 'vehicle', '{}'::jsonb);
  v_driver  jsonb := coalesce(nullif(p -> 'driver', 'null'::jsonb), '{}'::jsonb);
  v_reason  text := private.opt_text(p, 'reason');
  v_row     public.inspections;
  v_person  public.persons;
  v_brand   text := private.opt_text(v_veh, 'brand');
  v_new_veh jsonb;
  v_new_own jsonb;
  v_name    text := private.opt_text(v_driver, 'full_name');
  v_doc     text := upper(regexp_replace(private.opt_text(v_driver, 'doc_number'), '[^A-Za-z0-9]', '', 'g'));
  v_changes jsonb;
  v_latest  boolean;
begin
  select * into v_row from public.inspections where id = private.req_uuid(p, 'id') for update;
  if not found or not private.can_view_inspection(v_row) then
    perform private.fail('NO_ENCONTRADO', 'La verificación no existe o no tenés acceso.');
  end if;
  if v_row.status = 'anulada' then
    perform private.fail('ESTADO_INVALIDO', 'La verificación está anulada.');
  end if;
  if not private.has_permission('verificaciones.corregir') then
    if v_row.status = 'finalizada' then
      perform private.fail('SIN_PERMISO', 'La verificación ya está finalizada: pedile la corrección a un responsable.');
    elsif v_row.created_by <> v_actor then
      perform private.fail('SIN_PERMISO', 'Solo quien registró la verificación o un responsable puede corregirla.');
    end if;
  end if;
  if v_row.status = 'finalizada' and length(coalesce(v_reason, '')) < 5 then
    perform private.fail('PARAMETRO_REQUERIDO', 'Contá brevemente el motivo de la corrección.');
  end if;
  if (v_name is null) <> (v_doc is null) then
    perform private.fail('PARAMETRO_REQUERIDO', 'Completá el nombre y el documento de quien trae el vehículo.');
  end if;

  v_new_veh := v_row.vehicle_snapshot || jsonb_build_object(
    'brand', v_brand, 'model', private.opt_text(v_veh, 'model'), 'year', nullif(v_veh ->> 'year', '')::smallint,
    'chassis_number', upper(private.opt_text(v_veh, 'chassis_number')), 'engine_number', upper(private.opt_text(v_veh, 'engine_number')),
    'engine_brand', coalesce(private.opt_text(v_veh, 'engine_brand'), v_brand),
    'body_brand', coalesce(private.opt_text(v_veh, 'body_brand'), v_brand),
    'body_type', private.opt_text(v_veh, 'body_type'), 'fuel', private.opt_text(v_veh, 'fuel'));
  v_new_own := coalesce(v_row.owner_snapshot, '{}'::jsonb) || jsonb_build_object(
    'doc_type', coalesce(private.opt_text(v_owner, 'doc_type'), 'DNI'),
    'doc_number', upper(regexp_replace(private.req_text(v_owner, 'doc_number'), '[^A-Za-z0-9]', '', 'g')),
    'full_name', private.req_text(v_owner, 'full_name'), 'phone', private.opt_text(v_owner, 'phone'),
    'email', lower(private.opt_text(v_owner, 'email')), 'address', private.opt_text(v_owner, 'address'),
    'city', private.opt_text(v_owner, 'city'), 'province', private.opt_text(v_owner, 'province'),
    'postal_code', private.opt_text(v_owner, 'postal_code'));

  -- Qué decía y qué dice ahora, dato por dato.
  with b as (
    select 'owner.' || key as field, value from jsonb_each_text(coalesce(v_row.owner_snapshot, '{}'::jsonb))
    union all select 'vehicle.' || key, value from jsonb_each_text(v_row.vehicle_snapshot)
    union all values ('driver.full_name', v_row.driver_name), ('driver.doc_number', v_row.driver_doc)
  ), a as (
    select 'owner.' || key as field, value from jsonb_each_text(v_new_own)
    union all select 'vehicle.' || key, value from jsonb_each_text(v_new_veh)
    union all values ('driver.full_name', v_name), ('driver.doc_number', v_doc)
  )
  select jsonb_agg(jsonb_build_object('field', a.field, 'from', b.value, 'to', a.value) order by a.field)
    into v_changes
  from a left join b using (field) where a.value is distinct from b.value;
  if v_changes is null then
    perform private.fail('SIN_CAMBIOS', 'No cambiaste ningún dato.');
  end if;

  -- Las fichas del titular y del vehículo se actualizan solo desde la última
  -- verificación: corregir una vieja no debe pisar datos más nuevos.
  v_latest := not exists (select 1 from public.inspections n where n.vehicle_id = v_row.vehicle_id
                           and n.status <> 'anulada' and n.number > v_row.number);
  select * into v_person from public.persons
   where doc_type = v_new_own ->> 'doc_type' and doc_number = v_new_own ->> 'doc_number' for update;
  if not found then
    insert into public.persons (doc_type, doc_number, full_name, phone, email, address, city, province, postal_code)
    values (v_new_own ->> 'doc_type', v_new_own ->> 'doc_number', v_new_own ->> 'full_name', v_new_own ->> 'phone',
            v_new_own ->> 'email', v_new_own ->> 'address', v_new_own ->> 'city', v_new_own ->> 'province', v_new_own ->> 'postal_code')
    returning * into v_person;
  elsif v_latest then
    update public.persons
       set full_name = v_new_own ->> 'full_name', phone = v_new_own ->> 'phone', email = v_new_own ->> 'email',
           address = v_new_own ->> 'address', city = v_new_own ->> 'city', province = v_new_own ->> 'province',
           postal_code = v_new_own ->> 'postal_code'
     where id = v_person.id;
  end if;
  if v_latest then
    update public.vehicles
       set brand = v_brand, model = v_new_veh ->> 'model', year = (v_new_veh ->> 'year')::smallint,
           chassis_number = v_new_veh ->> 'chassis_number', engine_number = v_new_veh ->> 'engine_number',
           engine_brand = private.opt_text(v_veh, 'engine_brand'), body_brand = private.opt_text(v_veh, 'body_brand'),
           body_type = v_new_veh ->> 'body_type', fuel = v_new_veh ->> 'fuel', owner_person_id = v_person.id
     where id = v_row.vehicle_id;
  end if;

  update public.inspections
     set vehicle_snapshot = v_new_veh, owner_snapshot = v_new_own, owner_person_id = v_person.id,
         driver_name = v_name, driver_doc = v_doc
   where id = v_row.id;

  update public.issued_documents d set data_snapshot = private.inspection_snapshot(v_row.id)
   where d.inspection_id = v_row.id and d.status = 'emitido' and d.print_count = 0 and d.back_print_count = 0;

  insert into public.inspection_events (inspection_id, event, data, actor_id, occurred_at)
  values (v_row.id, 'correccion', jsonb_build_object('reason', v_reason, 'changes', v_changes), v_actor, clock_timestamp());

  return jsonb_build_object('id', v_row.id, 'changes', jsonb_array_length(v_changes),
    'outdated', (select count(*) from public.issued_documents d where d.inspection_id = v_row.id and private.document_outdated(d)));
end $$;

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
                                          'outdated', private.document_outdated(d),
                                          'mode', (select t.layout -> 'page' ->> 'mode' from public.document_templates t where t.id = d.template_id),
                                          'issued_at', d.issued_at) order by d.issued_at)
      from public.issued_documents d join public.document_kinds k on k.id = d.kind_id
      where d.inspection_id = v_row.id), '[]'::jsonb),
    'photo', private.inspection_photo(v_row.id),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('event', e.event, 'from_status', e.from_status, 'to_status', e.to_status,
                                          'actor', private.profile_name(e.actor_id), 'occurred_at', e.occurred_at,
                                          'data', case when e.event = 'correccion' then e.data end) order by e.occurred_at)
      from public.inspection_events e where e.inspection_id = v_row.id), '[]'::jsonb)
  );
end $$;

create or replace function public.document_get(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_permission('documentos.ver');
  select jsonb_build_object('id', d.id, 'kind', k.code, 'kind_name', k.name, 'full_number', d.full_number,
                            'status', d.status, 'print_count', d.print_count,
                            'back_print_count', d.back_print_count,
                            'outdated', private.document_outdated(d), 'inspection_id', d.inspection_id,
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

-- El reemplazo lleva los datos actuales, no los del documento anulado.
create or replace function public.document_annul(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('documentos.anular');
  v_reason text := private.req_text(p, 'reason');
  v_doc    public.issued_documents;
  v_new    public.issued_documents;
begin
  select * into v_doc from public.issued_documents where id = private.req_uuid(p, 'id') for update;
  if not found or v_doc.status <> 'emitido' then
    perform private.fail('ESTADO_INVALIDO', 'El documento no existe o ya está anulado.');
  end if;
  update public.issued_documents set status = 'anulado', annulled_by = v_actor, annulled_at = now(), annul_reason = v_reason
   where id = v_doc.id;
  insert into public.document_events (document_id, event, reason) values (v_doc.id, 'anulacion', v_reason);

  if coalesce((p ->> 'reissue')::boolean, false) then
    if v_doc.inspection_id is null or (select status from public.inspections where id = v_doc.inspection_id) <> 'finalizada' then
      perform private.fail('ESTADO_INVALIDO', 'Solo se reemplazan documentos de verificaciones finalizadas.');
    end if;
    v_new := private.issue_document(v_doc.kind_id, v_doc.inspection_id, private.inspection_snapshot(v_doc.inspection_id));
  end if;
  return jsonb_build_object('annulled_id', v_doc.id, 'new_document',
                            case when v_new.id is not null then jsonb_build_object('id', v_new.id, 'full_number', v_new.full_number) end);
end $$;

revoke execute on function public.inspection_correct(jsonb) from public, anon;
grant execute on function public.inspection_correct(jsonb) to authenticated;
revoke execute on function private.document_outdated(public.issued_documents) from public, anon, authenticated;
