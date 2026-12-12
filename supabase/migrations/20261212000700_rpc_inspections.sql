-- =============================================================================
-- 0700 · RPC de verificaciones: catálogo, búsqueda, alta, resultado,
--        finalización atómica (cobro + caja + cuenta corriente + documentos),
--        anulación, corrección de medio de pago y listados paginados.
-- =============================================================================

create function private.profile_name(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select full_name from public.profiles where id = p_id
$$;

create function private.page_size(p jsonb)
returns integer language sql immutable as $$
  select least(greatest(coalesce((p ->> 'page_size')::integer, 25), 1), 100)
$$;

create function private.page_offset(p jsonb)
returns integer language sql immutable as $$
  select (greatest(coalesce((p ->> 'page')::integer, 1), 1) - 1) * private.page_size(p)
$$;

-- Regla de reinspección configurable por resultado de origen:
-- reinspeccion.<resultado> = {"plazo_dias": int|null, "cobra": bool|null}
create function private.reinspection_rule(p_result text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(private.setting('reinspeccion.' || p_result), '{}'::jsonb)
$$;

-- -----------------------------------------------------------------------------
-- Catálogo para el formulario de Nueva verificación (una sola llamada).
-- -----------------------------------------------------------------------------
create function public.inspection_catalog(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_today date := private.business_date();
begin
  perform private.require_staff();
  return jsonb_build_object(
    'business_date', v_today,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'code', c.code, 'name', c.name, 'validity_months', c.validity_months,
               'tariff_cents', (private.current_tariff(c.id, 'inspeccion', v_today)).amount_cents,
               'reinspection_tariff_cents', (private.current_tariff(c.id, 'reinspeccion', v_today)).amount_cents)
             order by c.sort, c.name)
      from public.vehicle_categories c where c.active), '[]'::jsonb),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'name', l.name) order by l.sort)
                       from public.inspection_lines l where l.active), '[]'::jsonb),
    'inspectors', coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'full_name', pr.full_name) order by pr.full_name)
                            from public.profiles pr where pr.active), '[]'::jsonb),
    'defects', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'code', d.code, 'description', d.description,
                                                             'group_name', d.group_name) order by d.group_name, d.code)
                         from public.defect_catalog d where d.active), '[]'::jsonb),
    'payment_methods', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'code', m.code, 'name', m.name, 'kind', m.kind,
               'affects_physical_cash', m.affects_physical_cash, 'requires_reference', m.requires_reference,
               'plans', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'code', f.code, 'name', f.name,
                                                                      'installments', f.installments,
                                                                      'surcharge_bps', f.surcharge_bps) order by f.sort)
                                  from public.financing_plans f where f.method_id = m.id and f.active), '[]'::jsonb))
             order by m.sort)
      from public.payment_methods m where m.active), '[]'::jsonb),
    'customer_accounts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.name)
                                   from public.customer_accounts a where a.active), '[]'::jsonb),
    'bank_accounts', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                               from public.bank_accounts b where b.active), '[]'::jsonb)
  );
end $$;

-- -----------------------------------------------------------------------------
-- Búsqueda por dominio: datos para autocompletar + elegibilidad de reinspección.
-- -----------------------------------------------------------------------------
create function public.vehicle_lookup(p jsonb)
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
                                  'engine_number', v_vehicle.engine_number, 'category_id', v_vehicle.category_id),
    'owner', (select jsonb_build_object('id', o.id, 'doc_type', o.doc_type, 'doc_number', o.doc_number,
                                        'full_name', o.full_name, 'phone', o.phone, 'email', o.email,
                                        'address', o.address, 'city', o.city,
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

-- -----------------------------------------------------------------------------
-- Alta de verificación (ingreso + identificación). Estado: en_inspeccion.
-- -----------------------------------------------------------------------------
create function public.inspection_create(p jsonb)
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
  v_consent   boolean := (p ->> 'whatsapp_consent')::boolean;
begin
  if v_kind not in ('inicial', 'reinspeccion') then
    perform private.fail('PARAMETRO_INVALIDO', 'Tipo de verificación inválido.');
  end if;
  if v_kind = 'reinspeccion' then
    perform private.require_permission('reinspecciones.gestionar');
  end if;

  -- Titular: alta o actualización por tipo + número de documento.
  insert into public.persons as t (doc_type, doc_number, full_name, phone, email, address, city)
  values (coalesce(private.opt_text(v_owner, 'doc_type'), 'DNI'),
          upper(regexp_replace(private.req_text(v_owner, 'doc_number'), '[^A-Za-z0-9]', '', 'g')),
          private.req_text(v_owner, 'full_name'),
          private.opt_text(v_owner, 'phone'), lower(private.opt_text(v_owner, 'email')),
          private.opt_text(v_owner, 'address'), private.opt_text(v_owner, 'city'))
  on conflict (doc_type, doc_number) do update
     set full_name = excluded.full_name,
         phone     = coalesce(excluded.phone, t.phone),
         email     = coalesce(excluded.email, t.email),
         address   = coalesce(excluded.address, t.address),
         city      = coalesce(excluded.city, t.city)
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
  insert into public.vehicles as t (plate, brand, model, year, chassis_number, engine_number, category_id, owner_person_id)
  values (v_plate, private.opt_text(v_veh, 'brand'), private.opt_text(v_veh, 'model'),
          nullif(v_veh ->> 'year', '')::smallint,
          upper(private.opt_text(v_veh, 'chassis_number')), upper(private.opt_text(v_veh, 'engine_number')),
          v_category, v_person.id)
  on conflict (plate) do update
     set brand           = coalesce(excluded.brand, t.brand),
         model           = coalesce(excluded.model, t.model),
         year            = coalesce(excluded.year, t.year),
         chassis_number  = coalesce(excluded.chassis_number, t.chassis_number),
         engine_number   = coalesce(excluded.engine_number, t.engine_number),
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
                                    line_id, inspector_id, business_date, created_by)
    values (v_kind, v_parent.id, v_vehicle.id, v_person.id,
            jsonb_build_object('plate', v_vehicle.plate, 'brand', v_vehicle.brand, 'model', v_vehicle.model,
                               'year', v_vehicle.year, 'chassis_number', v_vehicle.chassis_number,
                               'engine_number', v_vehicle.engine_number),
            jsonb_build_object('doc_type', v_person.doc_type, 'doc_number', v_person.doc_number,
                               'full_name', v_person.full_name, 'phone', v_person.phone, 'email', v_person.email,
                               'address', v_person.address, 'city', v_person.city),
            v_category, v_tariff_id, v_amount,
            private.opt_uuid(p, 'line_id'), coalesce(private.opt_uuid(p, 'inspector_id'), v_actor),
            v_today, v_actor)
    returning * into v_row;
  exception when unique_violation then
    perform private.fail('VERIFICACION_ABIERTA', format('El dominio %s ya tiene una verificación en curso o una reinspección registrada.', v_plate));
  end;

  return jsonb_build_object('id', v_row.id, 'number', v_row.number, 'amount_cents', v_row.amount_cents, 'status', v_row.status);
end $$;

-- -----------------------------------------------------------------------------
-- Registro (o corrección previa al cobro) del resultado de la inspección.
-- -----------------------------------------------------------------------------
create function public.inspection_record_result(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor    uuid := private.require_permission('verificaciones.crear');
  v_result   text := private.req_text(p, 'result');
  v_row      public.inspections;
  v_months   smallint;
  v_rule     jsonb;
  v_defect   jsonb;
  v_valid    date;
  v_deadline date;
begin
  if v_result not in ('aprobado', 'condicional', 'rechazado') then
    perform private.fail('PARAMETRO_INVALIDO', 'Resultado inválido.');
  end if;

  select * into v_row from public.inspections where id = private.req_uuid(p, 'id') for update;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'La verificación no existe.');
  end if;
  if v_row.status not in ('en_inspeccion', 'pendiente_cobro') then
    perform private.fail('ESTADO_INVALIDO', 'La verificación ya fue finalizada o anulada.');
  end if;
  if v_row.created_by <> v_actor and not private.has_permission('verificaciones.corregir') then
    perform private.fail('SIN_PERMISO', 'Solo quien registró la verificación o un responsable puede cargar el resultado.');
  end if;

  if v_result <> 'aprobado'
     and jsonb_array_length(coalesce(p -> 'defects', '[]'::jsonb)) = 0
     and private.opt_text(p, 'observations') is null then
    perform private.fail('PARAMETRO_REQUERIDO', 'Indicá al menos un defecto u observación.');
  end if;

  -- Los defectos se reemplazan mientras la verificación no está finalizada.
  delete from public.inspection_defects where inspection_id = v_row.id;
  for v_defect in select * from jsonb_array_elements(coalesce(p -> 'defects', '[]'::jsonb)) loop
    insert into public.inspection_defects (inspection_id, catalog_id, description, notes)
    values (v_row.id, private.opt_uuid(v_defect, 'catalog_id'),
            coalesce(private.opt_text(v_defect, 'description'),
                     (select d.description from public.defect_catalog d where d.id = private.opt_uuid(v_defect, 'catalog_id')),
                     'Sin descripción'),
            private.opt_text(v_defect, 'notes'));
  end loop;

  -- Defectos de la verificación de origen resueltos en esta reinspección.
  if v_row.kind = 'reinspeccion' then
    update public.inspection_defects d
       set resolved_by_inspection_id = null
     where d.inspection_id = v_row.parent_inspection_id and d.resolved_by_inspection_id = v_row.id;
    update public.inspection_defects d
       set resolved_by_inspection_id = v_row.id
     where d.inspection_id = v_row.parent_inspection_id
       and d.id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p -> 'resolved_defect_ids', '[]'::jsonb)) x);
  end if;

  if v_result = 'aprobado' then
    select validity_months into v_months from public.vehicle_categories where id = v_row.category_id;
    v_valid := case when v_months is not null then (v_row.business_date + make_interval(months => v_months))::date end;
  else
    v_rule := private.reinspection_rule(v_result);
    if jsonb_typeof(v_rule -> 'plazo_dias') = 'number' then
      v_deadline := v_row.business_date + (v_rule ->> 'plazo_dias')::integer;
    end if;
  end if;

  update public.inspections
     set result = v_result, result_at = now(), result_by = v_actor,
         observations = private.opt_text(p, 'observations'),
         valid_until = v_valid, reinspection_deadline = v_deadline,
         status = 'pendiente_cobro'
   where id = v_row.id
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'result', v_row.result,
                            'valid_until', v_row.valid_until, 'reinspection_deadline', v_row.reinspection_deadline,
                            'amount_cents', v_row.amount_cents);
end $$;

-- Datos congelados que se imprimen en los documentos.
create function private.inspection_snapshot(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'inspection', jsonb_build_object('number', i.number, 'kind', i.kind, 'result', i.result,
                                     'business_date', i.business_date, 'valid_until', i.valid_until,
                                     'reinspection_deadline', i.reinspection_deadline, 'observations', i.observations,
                                     'amount_cents', i.amount_cents),
    'vehicle', i.vehicle_snapshot,
    'owner', i.owner_snapshot,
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

-- Encola recordatorios según reglas activas y consentimiento (sin enviar).
create function private.schedule_reminders(p_inspection_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  insert into public.reminder_queue (inspection_id, person_id, rule_id, channel, destination, scheduled_for)
  select i.id, pe.id, r.id, r.channel, pe.phone, i.valid_until - r.days_before
  from public.inspections i
  join public.persons pe on pe.id = i.owner_person_id
  join public.reminder_rules r on r.active and r.channel = 'whatsapp'
  where i.id = p_inspection_id and i.valid_until is not null and pe.phone is not null
    and private.has_consent(pe.id, 'whatsapp')
    and i.valid_until - r.days_before >= private.business_date()
  on conflict (inspection_id, rule_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Crea las líneas de un cobro (compartido por verificación y corrección).
create function private.insert_payment_line(p_payment_id uuid, p_line jsonb, p_label text)
returns public.payment_lines language plpgsql security definer set search_path = '' as $$
declare
  v_method public.payment_methods;
  v_plan public.financing_plans;
  v_account public.customer_accounts;
  v_amount bigint := (p_line ->> 'amount_cents')::bigint;
  v_surcharge bigint := 0;
  v_line public.payment_lines;
  v_today date := private.business_date();
  v_balance bigint;
begin
  if v_amount is null or v_amount <= 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'Cada medio de pago debe tener un importe mayor a cero.');
  end if;
  select * into v_method from public.payment_methods where id = private.req_uuid(p_line, 'method_id') and active;
  if not found then
    perform private.fail('PARAMETRO_INVALIDO', 'Medio de pago inexistente o inactivo.');
  end if;

  if exists (select 1 from public.financing_plans where method_id = v_method.id and active) then
    select * into v_plan from public.financing_plans
     where id = private.opt_uuid(p_line, 'plan_id') and method_id = v_method.id and active;
    if not found then
      perform private.fail('PARAMETRO_REQUERIDO', format('Seleccioná la modalidad para %s.', v_method.name));
    end if;
    v_surcharge := round(v_amount * coalesce(v_plan.surcharge_bps, 0) / 10000.0);
  end if;

  if v_method.requires_reference and private.opt_text(p_line, 'reference') is null then
    perform private.fail('PARAMETRO_REQUERIDO', format('Ingresá la referencia del pago con %s.', v_method.name));
  end if;

  if v_method.kind = 'cuenta_corriente' then
    select * into v_account from public.customer_accounts where id = private.opt_uuid(p_line, 'customer_account_id') and active;
    if not found then
      perform private.fail('PARAMETRO_REQUERIDO', 'Seleccioná la cuenta corriente.');
    end if;
    if v_account.credit_limit_cents is not null then
      select coalesce(sum(amount_cents), 0) into v_balance from public.account_entries where account_id = v_account.id;
      if v_balance + v_amount + v_surcharge > v_account.credit_limit_cents then
        perform private.fail('LIMITE_CREDITO', format('La cuenta %s supera su límite de crédito.', v_account.name));
      end if;
    end if;
  end if;

  insert into public.payment_lines (payment_id, method_id, plan_id, customer_account_id, amount_cents, surcharge_cents,
                                    reference, settlement_status, expected_settlement_on, bank_account_id, business_date)
  values (p_payment_id, v_method.id, v_plan.id, v_account.id, v_amount, v_surcharge,
          private.opt_text(p_line, 'reference'),
          case when v_method.requires_settlement then 'pendiente' else 'no_aplica' end,
          case when v_method.requires_settlement and v_plan.settlement_days is not null then v_today + v_plan.settlement_days end,
          private.opt_uuid(p_line, 'bank_account_id'), v_today)
  returning * into v_line;

  if v_method.affects_physical_cash then
    perform private.add_cash_movement('principal', 'cobro', v_amount + v_surcharge, p_label, v_line.id);
  end if;
  if v_account.id is not null then
    insert into public.account_entries (account_id, business_date, kind, amount_cents, payment_id, payment_line_id, description)
    values (v_account.id, v_today, 'cargo', v_amount + v_surcharge, p_payment_id, v_line.id, p_label);
  end if;
  return v_line;
end $$;

-- Revierte los efectos en caja y cuenta corriente de una línea de cobro.
create function private.reverse_payment_line_effects(p_line public.payment_lines, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_mov public.cash_movements;
  v_box text;
  v_entry public.account_entries;
begin
  for v_mov in select * from public.cash_movements m
                where m.payment_line_id = p_line.id and m.kind = 'cobro'
                  and not exists (select 1 from public.cash_movements r where r.reverses_id = m.id) loop
    select code into v_box from public.cash_boxes where id = v_mov.box_id;
    perform private.add_cash_movement(v_box, 'reverso', -v_mov.amount_cents, p_reason, p_line.id, null, null, v_mov.id);
  end loop;

  for v_entry in select * from public.account_entries e
                  where e.payment_line_id = p_line.id and e.kind = 'cargo'
                    and not exists (select 1 from public.account_entries r where r.reverses_id = e.id) loop
    insert into public.account_entries (account_id, business_date, kind, amount_cents, payment_id, payment_line_id,
                                        reverses_id, description)
    values (v_entry.account_id, private.business_date(), 'reverso', -v_entry.amount_cents, v_entry.payment_id,
            p_line.id, v_entry.id, p_reason);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Finalización ATÓMICA: cobro + caja + cuenta corriente + documentos + estado.
-- Si cualquier paso falla, no queda nada registrado. Idempotente por clave.
-- -----------------------------------------------------------------------------
create function public.inspection_finalize(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor    uuid := private.require_permission('cobros.registrar');
  v_key      uuid := private.req_uuid(p, 'idempotency_key');
  v_lines    jsonb := coalesce(p -> 'lines', '[]'::jsonb);
  v_row      public.inspections;
  v_payment  public.payments;
  v_sum      bigint;
  v_line     jsonb;
  v_kind     record;
  v_doc      public.issued_documents;
  v_docs     jsonb := '[]'::jsonb;
  v_snapshot jsonb;
begin
  -- Reintento con la misma clave: devuelve el resultado ya registrado.
  select * into v_payment from public.payments where idempotency_key = v_key;
  if found then
    return jsonb_build_object('inspection_id', v_payment.inspection_id, 'payment_id', v_payment.id, 'replayed', true,
             'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', k.code, 'kind_name', k.name,
                                                                        'full_number', d.full_number))
                                    from public.issued_documents d join public.document_kinds k on k.id = d.kind_id
                                    where d.inspection_id = v_payment.inspection_id and d.status = 'emitido'), '[]'::jsonb));
  end if;

  select * into v_row from public.inspections where id = private.req_uuid(p, 'id') for update;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'La verificación no existe.');
  end if;
  if v_row.status <> 'pendiente_cobro' then
    perform private.fail('ESTADO_INVALIDO', 'La verificación no está pendiente de cobro.');
  end if;
  perform private.assert_period_open(private.business_date());

  if jsonb_typeof(v_lines) <> 'array' then
    perform private.fail('PARAMETRO_INVALIDO', 'Formato de pagos inválido.');
  end if;
  select coalesce(sum((x ->> 'amount_cents')::bigint), 0) into v_sum from jsonb_array_elements(v_lines) x;

  if v_row.amount_cents > 0 then
    if v_sum <> v_row.amount_cents then
      perform private.fail('IMPORTE_NO_COINCIDE',
        format('Los pagos suman $%s y el importe a cobrar es $%s.',
               to_char(v_sum / 100.0, 'FM999G999G990D00'), to_char(v_row.amount_cents / 100.0, 'FM999G999G990D00')));
    end if;
    insert into public.payments (origin, inspection_id, total_cents, idempotency_key)
    values ('verificacion', v_row.id, v_row.amount_cents, v_key)
    returning * into v_payment;
    for v_line in select * from jsonb_array_elements(v_lines) loop
      perform private.insert_payment_line(v_payment.id, v_line, format('Cobro verificación N° %s', v_row.number));
    end loop;
    update public.payments
       set total_cents = (select sum(amount_cents + surcharge_cents) from public.payment_lines where payment_id = v_payment.id)
     where id = v_payment.id;
  elsif jsonb_array_length(v_lines) > 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'Esta verificación no tiene importe a cobrar.');
  end if;

  update public.inspections
     set status = 'finalizada', finalized_at = now(), finalized_by = v_actor
   where id = v_row.id;

  v_snapshot := private.inspection_snapshot(v_row.id);
  for v_kind in select k.id, k.code, k.name from public.document_rules r
                join public.document_kinds k on k.id = r.kind_id and k.active
                where r.result = v_row.result order by k.code loop
    v_doc := private.issue_document(v_kind.id, v_row.id, v_snapshot);
    v_docs := v_docs || jsonb_build_object('id', v_doc.id, 'kind', v_kind.code, 'kind_name', v_kind.name,
                                           'full_number', v_doc.full_number);
  end loop;

  perform private.schedule_reminders(v_row.id);
  perform private.log_event('inspections', v_row.id::text, 'finalizar',
                            jsonb_build_object('payment_id', v_payment.id, 'documents', v_docs));

  return jsonb_build_object('inspection_id', v_row.id, 'payment_id', v_payment.id, 'documents', v_docs, 'replayed', false);
end $$;

-- -----------------------------------------------------------------------------
-- Anulación controlada (revierte caja, cuenta corriente y documentos).
-- -----------------------------------------------------------------------------
create function public.inspection_annul(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('verificaciones.anular');
  v_reason text := private.req_text(p, 'reason');
  v_row    public.inspections;
  v_line   public.payment_lines;
  v_doc    public.issued_documents;
begin
  if length(v_reason) < 5 then
    perform private.fail('PARAMETRO_INVALIDO', 'Describí el motivo de la anulación.');
  end if;
  select * into v_row from public.inspections where id = private.req_uuid(p, 'id') for update;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'La verificación no existe.');
  end if;
  if v_row.status = 'anulada' then
    perform private.fail('ESTADO_INVALIDO', 'La verificación ya está anulada.');
  end if;
  if exists (select 1 from public.inspections c where c.parent_inspection_id = v_row.id and c.status <> 'anulada') then
    perform private.fail('TIENE_REINSPECCION', 'Anulá primero la reinspección asociada.');
  end if;
  perform private.assert_period_open(v_row.business_date);

  for v_line in select l.* from public.payment_lines l join public.payments pa on pa.id = l.payment_id
                where pa.inspection_id = v_row.id and pa.status = 'vigente' and l.status = 'vigente' for update of l loop
    perform private.reverse_payment_line_effects(v_line, 'Anulación verificación N° ' || v_row.number);
    update public.payment_lines set status = 'anulada' where id = v_line.id;
  end loop;
  update public.payments set status = 'anulado', annulled_at = now(), annulled_by = v_actor, annul_reason = v_reason
   where inspection_id = v_row.id and status = 'vigente';

  for v_doc in select * from public.issued_documents where inspection_id = v_row.id and status = 'emitido' for update loop
    update public.issued_documents set status = 'anulado', annulled_at = now(), annulled_by = v_actor, annul_reason = v_reason
     where id = v_doc.id;
    insert into public.document_events (document_id, event, reason) values (v_doc.id, 'anulacion', v_reason);
  end loop;

  update public.inspection_defects set resolved_by_inspection_id = null where resolved_by_inspection_id = v_row.id;
  update public.inspections set status = 'anulada', annulled_at = now(), annulled_by = v_actor, annul_reason = v_reason
   where id = v_row.id;
  perform private.log_event('inspections', v_row.id::text, 'anular', jsonb_build_object('motivo', v_reason));
  return jsonb_build_object('id', v_row.id, 'status', 'anulada');
end $$;

-- -----------------------------------------------------------------------------
-- Corrección de medio de pago: reemplaza la línea (no la edita) y ajusta
-- caja / cuenta corriente con movimientos compensatorios. Mismo importe.
-- -----------------------------------------------------------------------------
create function public.payment_correct_method(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('cobros.corregir_medio');
  v_reason text := private.req_text(p, 'reason');
  v_old    public.payment_lines;
  v_new    public.payment_lines;
  v_number bigint;
begin
  select * into v_old from public.payment_lines where id = private.req_uuid(p, 'line_id') for update;
  if not found or v_old.status <> 'vigente' then
    perform private.fail('ESTADO_INVALIDO', 'La línea de pago no existe o ya fue corregida.');
  end if;
  perform private.assert_period_open(v_old.business_date);
  select i.number into v_number from public.payments pa left join public.inspections i on i.id = pa.inspection_id
   where pa.id = v_old.payment_id;

  perform private.reverse_payment_line_effects(v_old, 'Corrección de medio de pago: ' || v_reason);
  v_new := private.insert_payment_line(v_old.payment_id,
             (p - 'line_id' - 'reason') || jsonb_build_object('amount_cents', v_old.amount_cents),
             format('Corrección de medio · verificación N° %s', coalesce(v_number::text, '-')));
  if v_new.surcharge_cents <> v_old.surcharge_cents then
    perform private.fail('IMPORTE_NO_COINCIDE', 'La modalidad elegida cambia el recargo cobrado. Anulá y registrá el cobro nuevamente.');
  end if;
  update public.payment_lines set status = 'reemplazada', replaced_by_line_id = v_new.id where id = v_old.id;
  perform private.log_event('payment_lines', v_old.id::text, 'corregir_medio',
                            jsonb_build_object('motivo', v_reason, 'nueva_linea', v_new.id,
                                               'medio_anterior', v_old.method_id, 'medio_nuevo', v_new.method_id));
  return jsonb_build_object('old_line_id', v_old.id, 'new_line_id', v_new.id);
end $$;

-- -----------------------------------------------------------------------------
-- Lecturas
-- -----------------------------------------------------------------------------
create function private.can_view_inspection(p_row public.inspections)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_permission('verificaciones.ver_todas')
      or (p_row.created_by = auth.uid() and private.has_permission('verificaciones.ver_propias'))
      or (p_row.business_date = private.business_date() and private.has_permission('verificaciones.ver_dia'))
$$;

create function public.inspection_get(p jsonb)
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
                                          'status', d.status, 'print_count', d.print_count, 'issued_at', d.issued_at) order by d.issued_at)
      from public.issued_documents d join public.document_kinds k on k.id = d.kind_id
      where d.inspection_id = v_row.id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('event', e.event, 'from_status', e.from_status, 'to_status', e.to_status,
                                          'actor', private.profile_name(e.actor_id), 'occurred_at', e.occurred_at) order by e.occurred_at)
      from public.inspection_events e where e.inspection_id = v_row.id), '[]'::jsonb)
  );
end $$;

-- Listado paginado con filtros. Un único query (sin N+1).
-- scope: 'dia' (autos del día) | 'mias' (propias) | 'todas' (historial).
create function public.inspections_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_scope  text := coalesce(private.opt_text(p, 'scope'), 'dia');
  v_today  date := private.business_date();
  v_from   date;
  v_to     date;
  v_plate  text := nullif(private.normalize_plate(p ->> 'q'), '');
  v_status text := private.opt_text(p, 'status');
  v_result text := private.opt_text(p, 'result');
  v_cat    uuid := private.opt_uuid(p, 'category_id');
  v_user   uuid := private.opt_uuid(p, 'created_by');
  v_total  bigint;
  v_rows   jsonb;
begin
  perform private.require_staff();
  if v_scope = 'todas' then
    perform private.require_permission('verificaciones.ver_todas');
    v_from := coalesce((p ->> 'from')::date, v_today - 30);
    v_to   := coalesce((p ->> 'to')::date, v_today);
  elsif v_scope = 'mias' then
    perform private.require_permission('verificaciones.ver_propias');
    v_user := auth.uid();
    v_from := coalesce((p ->> 'from')::date, v_today - 30);
    v_to   := coalesce((p ->> 'to')::date, v_today);
  else
    perform private.require_permission('verificaciones.ver_dia');
    v_from := v_today; v_to := v_today;
  end if;
  if v_to - v_from > 370 then
    perform private.fail('PARAMETRO_INVALIDO', 'El rango máximo de consulta es de un año.');
  end if;

  with filtered as (
    select i.id, i.number from public.inspections i
    where i.business_date between v_from and v_to
      and (v_plate is null or i.vehicle_snapshot ->> 'plate' like v_plate || '%')
      and (v_status is null or i.status = v_status)
      and (v_result is null or i.result = v_result)
      and (v_cat is null or i.category_id = v_cat)
      and (v_user is null or i.created_by = v_user)
  ), page as (
    select * from filtered order by number desc
    limit private.page_size(p) offset private.page_offset(p)
  )
  select (select count(*) from filtered),
         coalesce((select jsonb_agg(r order by (r ->> 'number')::bigint desc) from (
    select jsonb_build_object(
             'id', i.id, 'number', i.number, 'kind', i.kind, 'plate', i.vehicle_snapshot ->> 'plate',
             'vehicle', concat_ws(' ', i.vehicle_snapshot ->> 'brand', i.vehicle_snapshot ->> 'model'),
             'owner', i.owner_snapshot ->> 'full_name', 'category', c.name, 'category_code', c.code,
             'status', i.status, 'result', i.result, 'amount_cents', i.amount_cents,
             'business_date', i.business_date, 'created_at', i.created_at,
             'created_by_name', pr.full_name, 'valid_until', i.valid_until,
             'methods', pay.methods) as r
    from page t
    join public.inspections i on i.id = t.id
    join public.vehicle_categories c on c.id = i.category_id
    left join public.profiles pr on pr.id = i.created_by
    left join lateral (
      select string_agg(distinct m.name, ' + ') as methods
      from public.payments pa join public.payment_lines l on l.payment_id = pa.id and l.status = 'vigente'
      join public.payment_methods m on m.id = l.method_id
      where pa.inspection_id = i.id and pa.status = 'vigente') pay on true) s), '[]'::jsonb)
    into v_total, v_rows;

  return jsonb_build_object('rows', v_rows, 'total', v_total,
                            'page', greatest(coalesce((p ->> 'page')::integer, 1), 1), 'page_size', private.page_size(p),
                            'from', v_from, 'to', v_to);
end $$;

-- Pendientes propias (o de toda la planta si tiene ver_todas y lo pide).
create function public.inspections_pending(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_staff();
  v_all boolean := coalesce((p ->> 'all')::boolean, false) and private.has_permission('verificaciones.ver_todas');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'number', i.number, 'kind', i.kind, 'plate', i.vehicle_snapshot ->> 'plate',
             'vehicle', concat_ws(' ', i.vehicle_snapshot ->> 'brand', i.vehicle_snapshot ->> 'model'),
             'owner', i.owner_snapshot ->> 'full_name', 'category', c.name, 'status', i.status, 'result', i.result,
             'amount_cents', i.amount_cents, 'business_date', i.business_date, 'created_at', i.created_at,
             'created_by_name', pr.full_name) order by i.created_at)
    from public.inspections i
    join public.vehicle_categories c on c.id = i.category_id
    left join public.profiles pr on pr.id = i.created_by
    where i.status in ('en_inspeccion', 'pendiente_cobro') and (v_all or i.created_by = v_actor)), '[]'::jsonb);
end $$;

-- Seguimiento de reinspecciones: pendientes, vencidas o realizadas.
create function public.reinspections_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_filter text := coalesce(private.opt_text(p, 'filter'), 'pendientes');
  v_today date := private.business_date();
  v_total bigint;
  v_rows jsonb;
begin
  perform private.require_permission('reinspecciones.gestionar');
  with base as (
    select i.*, ch.id as child_id, ch.number as child_number, ch.status as child_status, ch.result as child_result
    from public.inspections i
    left join public.inspections ch on ch.parent_inspection_id = i.id and ch.status <> 'anulada'
    where i.status = 'finalizada' and i.result in ('condicional', 'rechazado')
  ), filtered as (
    select * from base b
    where case v_filter
            when 'pendientes' then b.child_id is null and (b.reinspection_deadline is null or b.reinspection_deadline >= v_today)
            when 'vencidas'   then b.child_id is null and b.reinspection_deadline < v_today
            else b.child_id is not null end
  )
  select (select count(*) from filtered),
         coalesce((select jsonb_agg(x) from (
           select jsonb_build_object('id', f.id, 'number', f.number, 'plate', f.vehicle_snapshot ->> 'plate',
                    'owner', f.owner_snapshot ->> 'full_name', 'phone', f.owner_snapshot ->> 'phone',
                    'result', f.result, 'business_date', f.business_date, 'deadline', f.reinspection_deadline,
                    'days_left', f.reinspection_deadline - v_today,
                    'child', case when f.child_id is not null then jsonb_build_object('id', f.child_id, 'number', f.child_number,
                                  'status', f.child_status, 'result', f.child_result) end,
                    'defects', (select count(*) from public.inspection_defects d where d.inspection_id = f.id)) as x
           from filtered f
           order by f.reinspection_deadline nulls last, f.number desc
           limit private.page_size(p) offset private.page_offset(p)) s), '[]'::jsonb)
    into v_total, v_rows;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'filter', v_filter,
                            'page', greatest(coalesce((p ->> 'page')::integer, 1), 1), 'page_size', private.page_size(p));
end $$;
