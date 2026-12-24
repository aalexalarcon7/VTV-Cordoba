-- =============================================================================
-- 1400 · Cuentas corrientes: pagos, anulación de pagos, estado de cuenta y mora.
-- =============================================================================
-- El libro account_entries sigue siendo inmutable: un pago es un asiento
-- negativo y su anulación, un reverso. Los pagos cancelan primero los cargos
-- más antiguos (FIFO); la mora se deduce del saldo, sin guardar imputaciones.

insert into public.app_settings (key, value, description, is_pending) values
  ('cuentas.plazo_pago_dias', 'null',
   'Días que tiene un cliente para pagar cada cargo de su cuenta corriente. Sin definir, no se calcula mora', true);

-- Plazo de pago; null si está sin definir o si el valor cargado no es válido.
create function private.account_term_days()
returns integer language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 3650
              then floor((v #>> '{}')::numeric)::integer end
  from (select private.setting('cuentas.plazo_pago_dias') as v) s
$$;

-- -----------------------------------------------------------------------------
-- Ingresos: la verificación cobrada en cuenta corriente ya se cuenta como
-- ingreso el día del servicio. El pago posterior cancela deuda, no es un
-- ingreso nuevo; de esas líneas solo suma el recargo por financiación.
-- -----------------------------------------------------------------------------
create view private.income_lines as
  select l.id, l.method_id, l.business_date, l.status,
         case when pa.origin = 'cuenta_corriente' then 0 else l.amount_cents end + l.surcharge_cents as income_cents
  from public.payment_lines l join public.payments pa on pa.id = l.payment_id;
revoke all on private.income_lines from public, anon, authenticated;

-- Un pago de cuenta corriente no puede cobrarse "en cuenta corriente", ni al
-- registrarlo ni al corregir el medio.
create function private.guard_account_payment_method()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.payments where id = new.payment_id and origin = 'cuenta_corriente')
     and exists (select 1 from public.payment_methods where id = new.method_id and kind = 'cuenta_corriente') then
    perform private.fail('PARAMETRO_INVALIDO', 'Una cuenta corriente no se puede pagar con cuenta corriente.');
  end if;
  return new;
end $$;
create trigger payment_lines_account_method before insert on public.payment_lines
  for each row execute function private.guard_account_payment_method();

-- -----------------------------------------------------------------------------
-- Saldo y antigüedad de la deuda (a hoy)
-- -----------------------------------------------------------------------------
create function private.account_status(p_account uuid)
returns table (balance_cents bigint, entries bigint, last_movement date, oldest_unpaid_on date,
               overdue_cents bigint, overdue_days integer)
language sql stable security definer set search_path = '' as $$
  with term as (select private.account_term_days() as days, private.business_date() as today),
  bal as (
    select coalesce(sum(e.amount_cents), 0)::bigint as balance, count(*) as n, max(e.business_date) as last_on
    from public.account_entries e where e.account_id = p_account
  ),
  charges as (
    -- "newer" = cargos posteriores: si no alcanzan a explicar el saldo, este cargo sigue impago.
    select e.business_date, e.amount_cents,
           coalesce(sum(e.amount_cents) over (order by e.business_date desc, e.created_at desc, e.id desc
                                              rows between unbounded preceding and 1 preceding), 0) as newer
    from public.account_entries e
    where e.account_id = p_account and e.kind in ('cargo', 'ajuste') and e.amount_cents > 0
      and not exists (select 1 from public.account_entries r where r.reverses_id = e.id)
  ),
  calc as (
    select bal.*, term.*,
           (select min(c.business_date) from charges c where c.newer < bal.balance) as oldest,
           case when term.days is not null then
             greatest(0, bal.balance - coalesce((select sum(c.amount_cents) from charges c
                                                 where c.business_date + term.days >= term.today), 0))::bigint end as overdue
    from bal, term
  )
  select balance, n, last_on, oldest, overdue,
         case when overdue > 0 then today - (oldest + days) end
  from calc
$$;

create or replace function public.customer_accounts_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := private.opt_text(p, 'q');
begin
  perform private.require_permission('cuentas.ver');
  return coalesce((
    select jsonb_agg(x order by x ->> 'active' desc, x ->> 'name')
    from (
      select jsonb_build_object(
               'id', a.id, 'name', a.name, 'tax_id', a.tax_id, 'phone', a.phone, 'email', a.email,
               'credit_limit_cents', a.credit_limit_cents, 'notes', a.notes, 'active', a.active,
               'balance_cents', s.balance_cents, 'entries', s.entries, 'last_movement', s.last_movement,
               'oldest_unpaid_on', s.oldest_unpaid_on, 'overdue_cents', s.overdue_cents,
               'overdue_days', s.overdue_days) as x
      from public.customer_accounts a
      cross join lateral private.account_status(a.id) s
      where v_q is null or a.name ilike '%' || v_q || '%' or a.tax_id ilike '%' || v_q || '%'
      limit 500
    ) t), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- Estado de cuenta por período, con saldo inicial y saldo corrido
-- -----------------------------------------------------------------------------
create function public.customer_account_statement(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today   date := private.business_date();
  v_to      date := coalesce((p ->> 'to')::date, v_today);
  v_from    date := coalesce((p ->> 'from')::date, (date_trunc('month', v_to) - interval '2 months')::date);
  v_account public.customer_accounts;
  v_opening bigint;
begin
  perform private.require_permission('cuentas.ver');
  select * into v_account from public.customer_accounts where id = private.req_uuid(p, 'id');
  if not found then
    perform private.fail('NO_ENCONTRADO', 'La cuenta corriente no existe.');
  end if;
  if v_from > v_to then
    perform private.fail('PARAMETRO_INVALIDO', 'La fecha inicial es posterior a la final.');
  end if;
  if v_to - v_from > 370 then
    perform private.fail('PARAMETRO_INVALIDO', 'El rango máximo es de un año.');
  end if;
  select coalesce(sum(amount_cents), 0) into v_opening
    from public.account_entries where account_id = v_account.id and business_date < v_from;

  return (
    with e as (
      select e.*, v_opening + sum(e.amount_cents) over (order by e.business_date, e.created_at, e.id) as running
      from public.account_entries e
      where e.account_id = v_account.id and e.business_date between v_from and v_to
    )
    select jsonb_build_object(
      'account', to_jsonb(v_account),
      'status', (select to_jsonb(s) from private.account_status(v_account.id) s),
      'term_days', private.account_term_days(),
      'plant', private.setting('planta.datos'),
      'business_date', v_today, 'from', v_from, 'to', v_to,
      'opening_cents', v_opening,
      'charges_cents', coalesce((select sum(amount_cents) from e where amount_cents > 0), 0),
      'credits_cents', coalesce((select -sum(amount_cents) from e where amount_cents < 0), 0),
      'closing_cents', v_opening + coalesce((select sum(amount_cents) from e), 0),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', e.id, 'business_date', e.business_date, 'kind', e.kind, 'amount_cents', e.amount_cents,
                 'balance_cents', e.running, 'description', e.description,
                 'reversed', exists (select 1 from public.account_entries r where r.reverses_id = e.id),
                 'created_by', private.profile_name(e.created_by),
                 'inspection_id', i.id, 'inspection_number', i.number, 'plate', i.vehicle_snapshot ->> 'plate',
                 'payment_id', case when pa.origin = 'cuenta_corriente' then pa.id end,
                 'payment_number', case when pa.origin = 'cuenta_corriente' then pa.number end,
                 'method', l.name, 'reference', l.reference, 'surcharge_cents', l.surcharge_cents)
               order by e.business_date, e.created_at, e.id)
        from e
        left join public.payments pa on pa.id = e.payment_id
        left join public.inspections i on i.id = pa.inspection_id
        left join lateral (
          select m.name, pl.reference, pl.surcharge_cents
          from public.payment_lines pl join public.payment_methods m on m.id = pl.method_id
          where pl.payment_id = pa.id and pa.origin = 'cuenta_corriente' and pl.status <> 'reemplazada'
          limit 1) l on true), '[]'::jsonb)));
end $$;

-- -----------------------------------------------------------------------------
-- Registrar un pago. Idempotente por clave. Usa las mismas reglas de medios,
-- caja y acreditación que el cobro de una verificación.
-- -----------------------------------------------------------------------------
create function public.account_payment_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key     uuid;
  v_amount  bigint := (p ->> 'amount_cents')::bigint;
  v_account public.customer_accounts;
  v_payment public.payments;
  v_line    public.payment_lines;
  v_balance bigint;
  v_label   text;
begin
  perform private.require_permission('cuentas.gestionar');
  v_key := private.req_uuid(p, 'idempotency_key');
  if v_amount is null or v_amount <= 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'El importe debe ser mayor a cero.');
  end if;
  -- Bloquea la cuenta: dos pagos simultáneos se validan contra el saldo real.
  select * into v_account from public.customer_accounts where id = private.req_uuid(p, 'account_id') for update;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'La cuenta corriente no existe.');
  end if;
  select coalesce(sum(amount_cents), 0) into v_balance from public.account_entries where account_id = v_account.id;

  select * into v_payment from public.payments where idempotency_key = v_key;
  if found then
    if v_payment.origin <> 'cuenta_corriente' or v_payment.customer_account_id <> v_account.id then
      perform private.fail('PARAMETRO_INVALIDO', 'La clave de operación ya se usó en otro cobro.');
    end if;
    return jsonb_build_object('payment_id', v_payment.id, 'number', v_payment.number, 'balance_cents', v_balance, 'replayed', true);
  end if;

  if v_amount > greatest(v_balance, 0) and not private.opt_bool(p, 'allow_credit', false) then
    perform private.fail('SUPERA_SALDO', 'El importe supera la deuda de la cuenta. Confirmá que querés dejar saldo a favor.');
  end if;

  insert into public.payments (origin, customer_account_id, total_cents, idempotency_key)
  values ('cuenta_corriente', v_account.id, v_amount, v_key) returning * into v_payment;
  v_label := format('Pago N° %s · cuenta %s', v_payment.number, v_account.name);
  v_line := private.insert_payment_line(v_payment.id, p, v_label);
  update public.payments set total_cents = v_line.amount_cents + v_line.surcharge_cents where id = v_payment.id;
  -- El recargo por financiación no cancela deuda.
  insert into public.account_entries (account_id, business_date, kind, amount_cents, payment_id, description)
  values (v_account.id, v_payment.business_date, 'pago', -v_amount, v_payment.id,
          coalesce(private.opt_text(p, 'notes'), format('Pago N° %s', v_payment.number)));
  perform private.log_event('customer_accounts', v_account.id::text, 'registrar_pago',
                            jsonb_build_object('payment_id', v_payment.id, 'amount_cents', v_amount));
  return jsonb_build_object('payment_id', v_payment.id, 'number', v_payment.number,
                            'balance_cents', v_balance - v_amount, 'replayed', false);
end $$;

create function public.account_payment_annul(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('cuentas.gestionar');
  v_reason  text := private.req_text(p, 'reason');
  v_payment public.payments;
  v_line    public.payment_lines;
  v_entry   public.account_entries;
begin
  if length(v_reason) < 5 then
    perform private.fail('PARAMETRO_INVALIDO', 'Describí el motivo de la anulación.');
  end if;
  select * into v_payment from public.payments
   where id = private.req_uuid(p, 'id') and origin = 'cuenta_corriente' for update;
  if not found or v_payment.status <> 'vigente' then
    perform private.fail('ESTADO_INVALIDO', 'El pago no existe o ya está anulado.');
  end if;
  perform private.assert_period_open(v_payment.business_date);

  for v_line in select * from public.payment_lines where payment_id = v_payment.id and status = 'vigente' for update loop
    perform private.reverse_payment_line_effects(v_line, format('Anulación pago N° %s: %s', v_payment.number, v_reason));
    update public.payment_lines set status = 'anulada' where id = v_line.id;
  end loop;
  select * into strict v_entry from public.account_entries where payment_id = v_payment.id and kind = 'pago';
  insert into public.account_entries (account_id, business_date, kind, amount_cents, payment_id, reverses_id, description)
  values (v_entry.account_id, private.business_date(), 'reverso', -v_entry.amount_cents, v_payment.id, v_entry.id,
          format('Anulación pago N° %s: %s', v_payment.number, v_reason));
  update public.payments set status = 'anulado', annulled_at = now(), annulled_by = v_actor, annul_reason = v_reason
   where id = v_payment.id;
  perform private.log_event('customer_accounts', v_entry.account_id::text, 'anular_pago',
                            jsonb_build_object('payment_id', v_payment.id, 'motivo', v_reason));
  return jsonb_build_object('payment_id', v_payment.id, 'status', 'anulado');
end $$;

-- -----------------------------------------------------------------------------
-- Resumen mensual y panel: mismos cálculos, con ingresos desde income_lines.
-- -----------------------------------------------------------------------------
create or replace function private.period_summary(p_from date, p_to date)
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
                          select l.method_id, sum(l.income_cents) as total from private.income_lines l
                          where l.status = 'vigente' and l.business_date between p_from and p_to group by l.method_id having sum(l.income_cents) > 0) x
                          join public.payment_methods m on m.id = x.method_id), '{}'::jsonb),
    'income_cents', coalesce((select sum(l.income_cents) from private.income_lines l
                              where l.status = 'vigente' and l.business_date between p_from and p_to), 0),
    'expenses_cents', coalesce((select sum(e.amount_cents) from public.expenses e
                                where e.status = 'vigente' and e.business_date between p_from and p_to), 0),
    'expenses_profit_cents', coalesce((select sum(e.amount_cents) from public.expenses e
                                       join public.expense_categories c on c.id = e.category_id and c.affects_profit
                                       where e.status = 'vigente' and e.business_date between p_from and p_to), 0)
  )
$$;

create or replace function public.dashboard_summary(p jsonb default '{}')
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
    if private.has_permission('cuentas.ver') and private.account_term_days() is not null then
      select count(*) into v_n from public.customer_accounts a cross join lateral private.account_status(a.id) s
       where s.overdue_cents > 0;
      if v_n > 0 then
        v_alerts := v_alerts || jsonb_build_object('level', 'warning', 'code', 'cuentas_mora',
                      'message', case when v_n = 1 then '1 cuenta corriente con deuda vencida' else format('%s cuentas corrientes con deuda vencida', v_n) end, 'href', '/cuentas-corrientes');
      end if;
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
                   'income_cents', case when v_finance then (select coalesce(sum(l.income_cents), 0)
                                   from private.income_lines l where l.business_date = d.day and l.status = 'vigente') end)
                   order by d.day)
                from (select generate_series(v_from, v_to, interval '1 day')::date as day) d), '[]'::jsonb),
    'finance', case when v_finance then jsonb_build_object(
       'income_cents', coalesce((select sum(l.income_cents) from private.income_lines l
                                 where l.business_date between v_from and v_to and l.status = 'vigente'), 0),
       'income_by_method', coalesce((select jsonb_agg(jsonb_build_object('method', m.name, 'kind', m.kind, 'amount_cents', x.total) order by m.sort)
                                     from (select method_id, sum(income_cents) as total from private.income_lines
                                           where business_date between v_from and v_to and status = 'vigente'
                                           group by method_id having sum(income_cents) > 0) x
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

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke execute on function
  public.customer_account_statement(jsonb), public.account_payment_create(jsonb), public.account_payment_annul(jsonb),
  private.account_term_days(), private.account_status(uuid), private.guard_account_payment_method()
  from public, anon;
grant execute on function
  public.customer_account_statement(jsonb), public.account_payment_create(jsonb), public.account_payment_annul(jsonb)
  to authenticated;
