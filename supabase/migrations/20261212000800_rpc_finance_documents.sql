-- =============================================================================
-- 0800 · RPC de caja, gastos, acreditaciones, documentos, tarifas,
--        configuración, cierres y dashboard
-- =============================================================================

create index inspections_plate_idx on public.inspections ((vehicle_snapshot ->> 'plate') text_pattern_ops);

-- -----------------------------------------------------------------------------
-- Caja
-- -----------------------------------------------------------------------------
create function public.cash_overview(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_date date := coalesce((p ->> 'date')::date, private.business_date());
begin
  perform private.require_permission('caja.ver');
  return jsonb_build_object(
    'date', v_date,
    'boxes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', b.code, 'name', b.name, 'kind', b.kind,
               'session', (select jsonb_build_object('id', s.id, 'status', s.status, 'opening_cents', s.opening_cents,
                                                     'opening_source', s.opening_source,
                                                     'expected_cents', private.session_expected(s.id),
                                                     'counted_cents', s.counted_cents, 'difference_cents', s.difference_cents,
                                                     'closed_at', s.closed_at, 'closed_by', private.profile_name(s.closed_by))
                           from public.cash_sessions s where s.box_id = b.id and s.business_date = v_date),
               'movements', coalesce((
                 select jsonb_agg(jsonb_build_object('id', m.id, 'number', m.number, 'kind', m.kind,
                                                     'amount_cents', m.amount_cents, 'description', m.description,
                                                     'created_at', m.created_at, 'created_by', pr.full_name) order by m.number desc)
                 from (select * from public.cash_movements m0 where m0.box_id = b.id and m0.business_date = v_date
                       order by m0.number desc limit 200) m
                 left join public.profiles pr on pr.id = m.created_by), '[]'::jsonb)) order by b.kind, b.name)
      from public.cash_boxes b where b.active), '[]'::jsonb),
    'income_by_method', coalesce((
      select jsonb_agg(jsonb_build_object('method', x.name, 'kind', x.kind, 'physical', x.affects_physical_cash,
                                          'amount_cents', x.total, 'count', x.n) order by x.sort)
      from (select m.name, m.kind, m.affects_physical_cash, m.sort, sum(l.amount_cents + l.surcharge_cents) as total, count(*) as n
            from public.payment_lines l join public.payment_methods m on m.id = l.method_id
            where l.business_date = v_date and l.status = 'vigente'
            group by m.id) x), '[]'::jsonb),
    'pending_handovers', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'amount_cents', -m.amount_cents, 'delivered_by', private.profile_name(h.delivered_by),
                                          'received_by', private.profile_name(h.received_by), 'created_at', h.created_at))
      from public.cash_handovers h join public.cash_movements m on m.id = h.movement_id
      where h.status = 'pendiente'), '[]'::jsonb)
  );
end $$;

-- Movimientos manuales: el signo lo define el tipo, nunca el usuario.
create function public.cash_movement_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('caja.operar');
  v_kind   text := private.req_text(p, 'kind');
  v_box    text := coalesce(private.opt_text(p, 'box_code'), 'principal');
  v_amount bigint := (p ->> 'amount_cents')::bigint;
  v_desc   text := private.req_text(p, 'description');
  v_mov    public.cash_movements;
  v_target text;
begin
  if v_amount is null or v_amount <= 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'El importe debe ser mayor a cero.');
  end if;
  case v_kind
    when 'deposito_bancario' then
      v_mov := private.add_cash_movement(v_box, v_kind, -v_amount, v_desc, null, null, private.req_uuid(p, 'bank_account_id'));
    when 'entrega_jefe' then
      v_mov := private.add_cash_movement(v_box, v_kind, -v_amount, v_desc);
      insert into public.cash_handovers (movement_id, received_by, notes)
      values (v_mov.id, private.opt_uuid(p, 'received_by'), private.opt_text(p, 'notes'));
    when 'transferencia_entre_cajas' then
      v_target := private.req_text(p, 'target_box_code');
      if v_target = v_box then
        perform private.fail('PARAMETRO_INVALIDO', 'La caja de destino debe ser distinta.');
      end if;
      v_mov := private.add_cash_movement(v_box, v_kind, -v_amount, v_desc);
      perform private.add_cash_movement(v_target, v_kind, v_amount, v_desc);
    when 'ingreso_extra' then
      v_mov := private.add_cash_movement(v_box, v_kind, v_amount, v_desc);
    when 'egreso_extra' then
      v_mov := private.add_cash_movement(v_box, v_kind, -v_amount, v_desc);
    when 'ajuste' then
      perform private.require_permission('caja.cerrar');
      v_mov := private.add_cash_movement(v_box, v_kind,
                 case when coalesce((p ->> 'negative')::boolean, false) then -v_amount else v_amount end, v_desc);
    else
      perform private.fail('PARAMETRO_INVALIDO', 'Tipo de movimiento no permitido.');
  end case;
  return to_jsonb(v_mov);
end $$;

create function public.cash_session_close(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('caja.cerrar');
  v_date    date := coalesce((p ->> 'date')::date, private.business_date());
  v_counted bigint := (p ->> 'counted_cents')::bigint;
  v_session public.cash_sessions;
  v_expected bigint;
begin
  if v_counted is null or v_counted < 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'Ingresá el efectivo contado.');
  end if;
  select s.* into v_session from public.cash_sessions s join public.cash_boxes b on b.id = s.box_id
   where b.code = coalesce(private.opt_text(p, 'box_code'), 'principal') and s.business_date = v_date for update of s;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'No hay movimientos de caja para esa fecha.');
  end if;
  if v_session.status = 'cerrada' then
    perform private.fail('CAJA_CERRADA', 'La caja ya está cerrada.');
  end if;
  v_expected := private.session_expected(v_session.id);
  update public.cash_sessions
     set status = 'cerrada', expected_cents = v_expected, counted_cents = v_counted,
         difference_cents = v_counted - v_expected, closed_by = v_actor, closed_at = now(),
         notes = private.opt_text(p, 'notes')
   where id = v_session.id
  returning * into v_session;
  return to_jsonb(v_session);
end $$;

create function public.cash_handover_confirm(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('caja.entregas_confirmar');
  v_row public.cash_handovers;
begin
  update public.cash_handovers
     set status = coalesce(private.opt_text(p, 'status'), 'confirmada'), received_by = v_actor,
         confirmed_at = now(), notes = coalesce(private.opt_text(p, 'notes'), notes)
   where id = private.req_uuid(p, 'id') and status = 'pendiente'
  returning * into v_row;
  if v_row.id is null then
    perform private.fail('ESTADO_INVALIDO', 'La entrega no existe o ya fue procesada.');
  end if;
  return to_jsonb(v_row);
end $$;

-- Acreditación de cobros electrónicos (conciliación manual).
create function public.payment_settlement_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('caja.conciliar');
  v_status text := private.req_text(p, 'settlement_status');
  v_row public.payment_lines;
begin
  if v_status not in ('pendiente', 'acreditado', 'rechazado') then
    perform private.fail('PARAMETRO_INVALIDO', 'Estado de acreditación inválido.');
  end if;
  update public.payment_lines
     set settlement_status = v_status,
         settled_on = case when v_status = 'acreditado' then coalesce((p ->> 'settled_on')::date, private.business_date()) end,
         settled_by = case when v_status = 'pendiente' then null else v_actor end,
         bank_account_id = coalesce(private.opt_uuid(p, 'bank_account_id'), bank_account_id)
   where id = private.req_uuid(p, 'line_id') and status = 'vigente' and settlement_status <> 'no_aplica'
  returning * into v_row;
  if v_row.id is null then
    perform private.fail('ESTADO_INVALIDO', 'La línea no requiere acreditación o no está vigente.');
  end if;
  return to_jsonb(v_row);
end $$;

-- -----------------------------------------------------------------------------
-- Gastos
-- -----------------------------------------------------------------------------
create function public.expense_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('gastos.registrar');
  v_method public.payment_methods;
  v_today  date := private.business_date();
  v_date   date := coalesce((p ->> 'business_date')::date, v_today);
  v_amount bigint := (p ->> 'amount_cents')::bigint;
  v_box    text := coalesce(private.opt_text(p, 'box_code'), 'principal');
  v_row    public.expenses;
begin
  if v_amount is null or v_amount <= 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'El importe debe ser mayor a cero.');
  end if;
  select * into v_method from public.payment_methods where id = private.req_uuid(p, 'payment_method_id') and active;
  if not found or v_method.kind = 'cuenta_corriente' then
    perform private.fail('PARAMETRO_INVALIDO', 'Medio de pago inválido para un gasto.');
  end if;
  if v_method.affects_physical_cash and v_date <> v_today then
    perform private.fail('PARAMETRO_INVALIDO', 'Un gasto en efectivo sale de la caja de hoy; no puede tener otra fecha.');
  end if;
  if not exists (select 1 from public.expense_categories where id = private.req_uuid(p, 'category_id') and active) then
    perform private.fail('PARAMETRO_INVALIDO', 'Categoría de gasto inválida.');
  end if;

  insert into public.expenses (business_date, category_id, amount_cents, description, payment_method_id, box_id)
  values (v_date, private.req_uuid(p, 'category_id'), v_amount, private.req_text(p, 'description'), v_method.id,
          case when v_method.affects_physical_cash then (select id from public.cash_boxes where code = v_box) end)
  returning * into v_row;
  if v_method.affects_physical_cash then
    perform private.add_cash_movement(v_box, 'gasto', -v_amount, 'Gasto: ' || v_row.description, null, v_row.id);
  end if;
  return to_jsonb(v_row);
end $$;

create function public.expense_annul(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('gastos.anular');
  v_reason text := private.req_text(p, 'reason');
  v_row    public.expenses;
  v_mov    public.cash_movements;
begin
  select * into v_row from public.expenses where id = private.req_uuid(p, 'id') for update;
  if not found or v_row.status <> 'vigente' then
    perform private.fail('ESTADO_INVALIDO', 'El gasto no existe o ya está anulado.');
  end if;
  if v_row.source <> 'manual' then
    perform private.fail('OPERACION_NO_PERMITIDA', 'Este gasto se generó desde otro módulo; anulalo desde su origen.');
  end if;
  perform private.assert_period_open(v_row.business_date);
  for v_mov in select * from public.cash_movements m where m.expense_id = v_row.id and m.kind = 'gasto'
                 and not exists (select 1 from public.cash_movements r where r.reverses_id = m.id) loop
    perform private.add_cash_movement((select code from public.cash_boxes where id = v_mov.box_id), 'reverso',
                                      -v_mov.amount_cents, 'Anulación gasto: ' || v_reason, null, v_row.id, null, v_mov.id);
  end loop;
  update public.expenses set status = 'anulado', annulled_by = v_actor, annulled_at = now(), annul_reason = v_reason
   where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end $$;

create function public.expenses_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := private.business_date();
  v_from date := coalesce((p ->> 'from')::date, date_trunc('month', v_today)::date);
  v_to date := coalesce((p ->> 'to')::date, v_today);
  v_cat uuid := private.opt_uuid(p, 'category_id');
  v_total bigint; v_sum bigint; v_rows jsonb;
begin
  perform private.require_permission('gastos.ver');
  with f as (
    select e.* from public.expenses e
    where e.business_date between v_from and v_to and (v_cat is null or e.category_id = v_cat)
  )
  select (select count(*) from f), (select coalesce(sum(amount_cents), 0) from f where status = 'vigente'),
         coalesce((select jsonb_agg(x) from (
           select jsonb_build_object('id', f.id, 'number', f.number, 'business_date', f.business_date,
                    'category', c.name, 'affects_profit', c.affects_profit, 'amount_cents', f.amount_cents,
                    'description', f.description, 'method', m.name, 'status', f.status, 'source', f.source,
                    'created_by', private.profile_name(f.created_by)) as x
           from f join public.expense_categories c on c.id = f.category_id
           join public.payment_methods m on m.id = f.payment_method_id
           order by f.business_date desc, f.number desc
           limit private.page_size(p) offset private.page_offset(p)) s), '[]'::jsonb)
    into v_total, v_sum, v_rows;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'sum_cents', v_sum, 'from', v_from, 'to', v_to,
                            'page', greatest(coalesce((p ->> 'page')::integer, 1), 1), 'page_size', private.page_size(p),
                            'categories', (select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort, name)
                                           from public.expense_categories where active));
end $$;

-- -----------------------------------------------------------------------------
-- Documentos
-- -----------------------------------------------------------------------------
create function public.documents_overview(p jsonb default '{}')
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
                    'status', f.status, 'print_count', f.print_count, 'issued_at', f.issued_at,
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

-- Documento listo para previsualizar / imprimir (snapshot + plantilla).
create function public.document_get(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_permission('documentos.ver');
  select jsonb_build_object('id', d.id, 'kind', k.code, 'kind_name', k.name, 'full_number', d.full_number,
                            'status', d.status, 'print_count', d.print_count, 'issued_at', d.issued_at,
                            'data', d.data_snapshot, 'layout', t.layout, 'template_name', t.name, 'template_version', t.version)
    into v
  from public.issued_documents d join public.document_kinds k on k.id = d.kind_id
  left join public.document_templates t on t.id = d.template_id
  where d.id = private.req_uuid(p, 'id');
  if v is null then
    perform private.fail('NO_ENCONTRADO', 'El documento no existe.');
  end if;
  return v;
end $$;

-- Registra impresión; la reimpresión exige permiso y motivo.
create function public.document_register_print(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.issued_documents;
  v_reprint boolean;
begin
  perform private.require_permission('documentos.emitir');
  select * into v_doc from public.issued_documents where id = private.req_uuid(p, 'id') for update;
  if not found or v_doc.status <> 'emitido' then
    perform private.fail('ESTADO_INVALIDO', 'Solo se imprimen documentos vigentes.');
  end if;
  v_reprint := v_doc.print_count > 0;
  if v_reprint then
    perform private.require_permission('documentos.reimprimir');
    perform private.req_text(p, 'reason');
  end if;
  update public.issued_documents set print_count = print_count + 1 where id = v_doc.id returning * into v_doc;
  insert into public.document_events (document_id, event, reason)
  values (v_doc.id, case when v_reprint then 'reimpresion' else 'impresion' end, private.opt_text(p, 'reason'));
  return jsonb_build_object('id', v_doc.id, 'print_count', v_doc.print_count, 'reprint', v_reprint);
end $$;

-- Anula un documento (rotura, error de impresión) y, si se pide, emite el
-- reemplazo con el siguiente número en la misma transacción.
create function public.document_annul(p jsonb)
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
    v_new := private.issue_document(v_doc.kind_id, v_doc.inspection_id, v_doc.data_snapshot);
  end if;
  return jsonb_build_object('annulled_id', v_doc.id, 'new_document',
                            case when v_new.id is not null then jsonb_build_object('id', v_new.id, 'full_number', v_new.full_number) end);
end $$;

-- -----------------------------------------------------------------------------
-- Tarifas y configuración
-- -----------------------------------------------------------------------------
create function public.tariffs_overview(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_today date := private.business_date();
begin
  perform private.require_permission('tarifas.ver');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'code', c.code, 'name', c.name, 'validity_months', c.validity_months, 'active', c.active,
             'current', jsonb_build_object(
               'inspeccion', (select to_jsonb(t) from private.current_tariff(c.id, 'inspeccion', v_today) t where t.id is not null),
               'reinspeccion', (select to_jsonb(t) from private.current_tariff(c.id, 'reinspeccion', v_today) t where t.id is not null)),
             'scheduled', coalesce((select jsonb_agg(to_jsonb(t) order by t.valid_from) from public.tariffs t
                                    where t.category_id = c.id and t.valid_from > v_today), '[]'::jsonb),
             'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.valid_from desc) from (
                                    select * from public.tariffs t where t.category_id = c.id and t.valid_from <= v_today
                                    order by t.valid_from desc limit 10) h), '[]'::jsonb))
           order by c.sort, c.name)
    from public.vehicle_categories c), '[]'::jsonb);
end $$;

create function public.tariff_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('tarifas.gestionar');
  v_from date := coalesce((p ->> 'valid_from')::date, private.business_date());
  v_row public.tariffs;
begin
  if v_from < private.business_date() then
    perform private.fail('PARAMETRO_INVALIDO', 'Una tarifa nueva no puede tener vigencia retroactiva.');
  end if;
  insert into public.tariffs (category_id, concept, amount_cents, valid_from, notes)
  values (private.req_uuid(p, 'category_id'), private.req_text(p, 'concept'), (p ->> 'amount_cents')::bigint,
          v_from, private.opt_text(p, 'notes'))
  returning * into v_row;
  return to_jsonb(v_row);
exception when unique_violation then
  perform private.fail('DUPLICADO', 'Ya existe una tarifa para esa categoría, concepto y fecha.');
  return null;
end $$;

create function public.settings_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('configuracion.ver');
  return coalesce((select jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value, 'description', s.description,
                                                       'is_pending', s.is_pending, 'updated_at', s.updated_at) order by s.key)
                   from public.app_settings s), '[]'::jsonb);
end $$;

create function public.settings_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('configuracion.gestionar');
  v_row public.app_settings;
begin
  if p -> 'value' is null then
    perform private.fail('PARAMETRO_REQUERIDO', 'Falta el valor.');
  end if;
  update public.app_settings set value = p -> 'value', is_pending = false, updated_by = v_actor
   where key = private.req_text(p, 'key') returning * into v_row;
  if v_row.key is null then
    perform private.fail('NO_ENCONTRADO', 'Parámetro inexistente.');
  end if;
  return to_jsonb(v_row);
end $$;

-- -----------------------------------------------------------------------------
-- Cierre mensual: congela un resumen y bloquea escrituras del mes.
-- -----------------------------------------------------------------------------
create function private.period_summary(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'inspections', (select jsonb_build_object(
                       'total', count(*) filter (where status <> 'anulada'),
                       'aprobado', count(*) filter (where status = 'finalizada' and result = 'aprobado'),
                       'condicional', count(*) filter (where status = 'finalizada' and result = 'condicional'),
                       'rechazado', count(*) filter (where status = 'finalizada' and result = 'rechazado'),
                       'anuladas', count(*) filter (where status = 'anulada'))
                     from public.inspections where business_date between p_from and p_to),
    'income_by_method', coalesce((select jsonb_object_agg(m.code, x.total) from (
                          select l.method_id, sum(l.amount_cents + l.surcharge_cents) as total from public.payment_lines l
                          where l.status = 'vigente' and l.business_date between p_from and p_to group by l.method_id) x
                          join public.payment_methods m on m.id = x.method_id), '{}'::jsonb),
    'income_cents', coalesce((select sum(l.amount_cents + l.surcharge_cents) from public.payment_lines l
                              where l.status = 'vigente' and l.business_date between p_from and p_to), 0),
    'expenses_cents', coalesce((select sum(e.amount_cents) from public.expenses e
                                where e.status = 'vigente' and e.business_date between p_from and p_to), 0),
    'expenses_profit_cents', coalesce((select sum(e.amount_cents) from public.expenses e
                                       join public.expense_categories c on c.id = e.category_id and c.affects_profit
                                       where e.status = 'vigente' and e.business_date between p_from and p_to), 0)
  )
$$;

create function public.period_close_month(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('periodos.cerrar');
  v_from date := date_trunc('month', private.req_text(p, 'month')::date)::date;
  v_to date := (v_from + interval '1 month - 1 day')::date;
  v_open integer;
  v_row public.period_closures;
begin
  if v_to >= private.business_date() then
    perform private.fail('PARAMETRO_INVALIDO', 'Solo se cierran meses terminados.');
  end if;
  select count(*) into v_open from public.cash_sessions where business_date between v_from and v_to and status = 'abierta';
  if v_open > 0 then
    perform private.fail('CAJA_ABIERTA', format('Hay %s caja(s) del mes sin cerrar.', v_open));
  end if;
  insert into public.period_closures (period_kind, starts_on, ends_on, summary)
  values ('mes', v_from, v_to, private.period_summary(v_from, v_to))
  on conflict (period_kind, starts_on) do update
     set status = 'cerrado', summary = excluded.summary, closed_by = v_actor, closed_at = now()
   where public.period_closures.status = 'reabierto'
  returning * into v_row;
  if v_row.id is null then
    perform private.fail('PERIODO_CERRADO', 'El mes ya está cerrado.');
  end if;
  return to_jsonb(v_row);
end $$;

-- -----------------------------------------------------------------------------
-- Dashboard: una sola llamada, agregados en la base.
-- -----------------------------------------------------------------------------
create function public.dashboard_summary(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today   date := private.business_date();
  v_from    date := coalesce((p ->> 'from')::date, v_today);
  v_to      date := coalesce((p ->> 'to')::date, v_today);
  v_finance boolean;
  v_alerts  jsonb := '[]'::jsonb;
  v_n       bigint;
  v_min     integer;
begin
  perform private.require_permission('dashboard.ver');
  v_finance := private.has_permission('dashboard.finanzas');
  if v_to - v_from > 370 then
    perform private.fail('PARAMETRO_INVALIDO', 'El rango máximo es de un año.');
  end if;

  -- Alertas operativas
  select count(*) into v_n from public.app_settings where is_pending;
  if v_n > 0 then
    v_alerts := v_alerts || jsonb_build_object('level', 'info', 'code', 'config_pendiente',
                  'message', format('%s parámetros de negocio pendientes de definir', v_n), 'href', '/configuracion');
  end if;
  select count(*) into v_n from public.vehicle_categories c
   where c.active and (private.current_tariff(c.id, 'inspeccion', v_today)).id is null;
  if v_n > 0 then
    v_alerts := v_alerts || jsonb_build_object('level', 'warning', 'code', 'sin_tarifa',
                  'message', format('%s categorías sin tarifa vigente', v_n), 'href', '/tarifas');
  end if;
  select count(*) into v_n from public.inspections where status in ('en_inspeccion', 'pendiente_cobro') and business_date < v_today;
  if v_n > 0 then
    v_alerts := v_alerts || jsonb_build_object('level', 'warning', 'code', 'abiertas_antiguas',
                  'message', format('%s verificaciones de días anteriores sin finalizar', v_n), 'href', '/pendientes');
  end if;
  v_min := coalesce((private.setting('documentos.alerta_stock_minimo') #>> '{}')::integer, 0);
  select count(*) into v_n from public.document_series s
   where s.active and s.range_end is not null and s.range_end - s.next_number + 1 < v_min;
  if v_n > 0 then
    v_alerts := v_alerts || jsonb_build_object('level', 'warning', 'code', 'documentos_bajos',
                  'message', format('Quedan menos de %s números en una serie de documentos', v_min), 'href', '/documentos');
  end if;
  if v_finance then
    select count(*) into v_n from public.cash_sessions where status = 'abierta' and business_date < v_today;
    if v_n > 0 then
      v_alerts := v_alerts || jsonb_build_object('level', 'danger', 'code', 'caja_sin_cerrar',
                    'message', 'Hay cajas de días anteriores sin cerrar', 'href', '/caja');
    end if;
    select count(*) into v_n from public.payment_obligations where status = 'pendiente' and due_on <= v_today + 3;
    if v_n > 0 then
      v_alerts := v_alerts || jsonb_build_object('level', 'warning', 'code', 'vencimientos',
                    'message', case when v_n = 1 then '1 pago vence en los próximos 3 días' else format('%s pagos vencen en los próximos 3 días', v_n) end, 'href', '/pagos-vencimientos');
    end if;
  end if;

  return jsonb_build_object(
    'from', v_from, 'to', v_to, 'business_date', v_today, 'finance', v_finance,
    'inspections', (select jsonb_build_object(
                       'total', count(*) filter (where status <> 'anulada'),
                       'finalizadas', count(*) filter (where status = 'finalizada'),
                       'aprobado', count(*) filter (where status = 'finalizada' and result = 'aprobado'),
                       'condicional', count(*) filter (where status = 'finalizada' and result = 'condicional'),
                       'rechazado', count(*) filter (where status = 'finalizada' and result = 'rechazado'),
                       'reinspecciones', count(*) filter (where status <> 'anulada' and kind = 'reinspeccion'),
                       'anuladas', count(*) filter (where status = 'anulada'))
                     from public.inspections where business_date between v_from and v_to),
    'open_now', (select count(*) from public.inspections where status in ('en_inspeccion', 'pendiente_cobro')),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'count', x.n) order by x.n desc) from (
                      select c.name, count(*) as n from public.inspections i join public.vehicle_categories c on c.id = i.category_id
                      where i.business_date between v_from and v_to and i.status <> 'anulada' group by c.name) x), '[]'::jsonb),
    'series', coalesce((select jsonb_agg(jsonb_build_object('date', d.day,
                   'count', (select count(*) from public.inspections i where i.business_date = d.day and i.status <> 'anulada'),
                   'income_cents', case when v_finance then (select coalesce(sum(l.amount_cents + l.surcharge_cents), 0)
                                   from public.payment_lines l where l.business_date = d.day and l.status = 'vigente') end)
                   order by d.day)
                from (select generate_series(v_from, v_to, interval '1 day')::date as day) d), '[]'::jsonb),
    'finance', case when v_finance then jsonb_build_object(
       'income_cents', coalesce((select sum(l.amount_cents + l.surcharge_cents) from public.payment_lines l
                                 where l.business_date between v_from and v_to and l.status = 'vigente'), 0),
       'income_by_method', coalesce((select jsonb_agg(jsonb_build_object('method', m.name, 'kind', m.kind, 'amount_cents', x.total) order by m.sort)
                                     from (select method_id, sum(amount_cents + surcharge_cents) as total from public.payment_lines
                                           where business_date between v_from and v_to and status = 'vigente' group by method_id) x
                                     join public.payment_methods m on m.id = x.method_id), '[]'::jsonb),
       'expenses_cents', coalesce((select sum(amount_cents) from public.expenses
                                   where business_date between v_from and v_to and status = 'vigente'), 0),
       'cash_today_cents', (select private.session_expected(s.id) from public.cash_sessions s
                            join public.cash_boxes b on b.id = s.box_id and b.code = 'principal'
                            where s.business_date = v_today),
       'pending_settlement_cents', coalesce((select sum(amount_cents + surcharge_cents) from public.payment_lines
                                             where status = 'vigente' and settlement_status = 'pendiente'), 0),
       'receivables_cents', coalesce((select sum(amount_cents) from public.account_entries), 0)) end,
    'alerts', v_alerts
  );
end $$;
