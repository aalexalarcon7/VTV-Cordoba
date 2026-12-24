-- =============================================================================
-- 1900 · Cierre de mes: resumen previo, avisos y reapertura
-- =============================================================================
-- El cierre en sí es public.period_close_month (0800), sin cambios.

-- Lo que quedó sin resolver en el mes. blocking = impide cerrar; el resto avisa.
create function private.period_checks(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'count', x.n, 'amount_cents', x.cents, 'blocking', x.blocking, 'dates', x.dates) order by x.ord), '[]'::jsonb)
  from (
    select 1 as ord, 'cajas_abiertas' as key, count(*) as n, null::bigint as cents, true as blocking,
           jsonb_agg(distinct business_date) as dates
      from public.cash_sessions where status = 'abierta' and business_date between p_from and p_to
    union all
    select 2, 'cobros_pendientes', count(*), sum(amount_cents), false, null
      from public.inspections where status = 'pendiente_cobro' and business_date between p_from and p_to
    union all
    select 3, 'en_inspeccion', count(*), null, false, null
      from public.inspections where status = 'en_inspeccion' and business_date between p_from and p_to
    union all
    select 4, 'pagos_vencidos', count(*), sum(amount_cents), false, null
      from public.payment_obligations where status = 'pendiente' and due_on between p_from and p_to
    union all
    select 5, 'acreditaciones', count(*), sum(amount_cents + surcharge_cents), false, null
      from public.payment_lines where status = 'vigente' and settlement_status = 'pendiente' and business_date between p_from and p_to
    union all
    select 6, 'entregas', count(*), sum(-m.amount_cents), false, null
      from public.cash_handovers h join public.cash_movements m on m.id = h.movement_id
     where h.status = 'pendiente' and m.business_date between p_from and p_to
    union all
    select 7, 'caja_chica', count(*), sum(e.amount_cents), false, null
      from public.expenses e join public.cash_boxes b on b.id = e.box_id and b.kind = 'caja_chica'
      left join public.petty_cash_reports r on r.id = e.petty_report_id
     where e.status = 'vigente' and e.business_date between p_from and p_to and r.status is distinct from 'aprobada'
    union all
    select 8, 'diferencias', count(*), sum(difference_cents), false, jsonb_agg(distinct business_date)
      from public.cash_sessions where status = 'cerrada' and difference_cents <> 0 and business_date between p_from and p_to
  ) x
  where x.n > 0
$$;

-- Meses terminados con actividad y detalle del elegido (por defecto, el más
-- antiguo sin cerrar). Un mes cerrado muestra los totales guardados al cerrar.
create function public.period_overview(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_current date;
  v_months  date[];
  v_month   date;
  v_end     date;
  v_closure public.period_closures;
begin
  perform private.require_permission('periodos.cerrar');
  v_current := date_trunc('month', private.business_date())::date;
  select coalesce(array_agg(x.m order by x.m desc), '{}') into v_months from (
    select date_trunc('month', business_date)::date as m from public.inspections
    union select date_trunc('month', business_date)::date from public.payments
    union select date_trunc('month', business_date)::date from public.expenses
    union select date_trunc('month', business_date)::date from public.cash_sessions
    union select starts_on from public.period_closures where period_kind = 'mes') x
  where x.m < v_current;

  v_month := date_trunc('month', private.opt_text(p, 'month')::date)::date;
  if v_month is null or not v_month = any (v_months) then
    select coalesce(min(m) filter (where not exists (select 1 from public.period_closures c
                                                     where c.period_kind = 'mes' and c.status = 'cerrado' and c.starts_on = m)), max(m))
      into v_month from unnest(v_months) m;
  end if;
  v_end := (v_month + interval '1 month - 1 day')::date;
  select * into v_closure from public.period_closures where period_kind = 'mes' and starts_on = v_month;

  return jsonb_build_object(
    'current_month', v_current,
    'months', coalesce((
      select jsonb_agg(jsonb_build_object('month', m, 'status', coalesce(c.status, 'abierto'),
                         'closed_at', c.closed_at, 'closed_by', private.profile_name(c.closed_by),
                         'summary', case when c.status = 'cerrado' then c.summary end) order by m desc)
      from unnest(v_months) m left join public.period_closures c on c.period_kind = 'mes' and c.starts_on = m), '[]'::jsonb),
    'selected', case when v_month is not null then jsonb_build_object(
      'month', v_month, 'ends_on', v_end, 'status', coalesce(v_closure.status, 'abierto'),
      'closed_at', v_closure.closed_at, 'closed_by', private.profile_name(v_closure.closed_by),
      'reopened_at', v_closure.reopened_at, 'reopened_by', private.profile_name(v_closure.reopened_by),
      'reopen_reason', v_closure.reopen_reason,
      'summary', case when v_closure.status = 'cerrado' then v_closure.summary else private.period_summary(v_month, v_end) end,
      'checks', private.period_checks(v_month, v_end)) end);
exception when invalid_datetime_format or datetime_field_overflow then
  perform private.fail('PARAMETRO_INVALIDO', 'El mes no es válido.');
  return null;
end $$;

-- Reabrir exige motivo. El resumen del cierre anterior queda en la auditoría.
create function public.period_reopen_month(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('periodos.cerrar');
  v_reason text := private.req_text(p, 'reason');
  v_row    public.period_closures;
begin
  if length(v_reason) < 5 then
    perform private.fail('PARAMETRO_INVALIDO', 'Contá brevemente el motivo.');
  end if;
  update public.period_closures
     set status = 'reabierto', reopened_by = v_actor, reopened_at = now(), reopen_reason = v_reason
   where period_kind = 'mes' and status = 'cerrado'
     and starts_on = date_trunc('month', private.req_text(p, 'month')::date)::date
  returning * into v_row;
  if v_row.id is null then
    perform private.fail('ESTADO_INVALIDO', 'El mes no está cerrado.');
  end if;
  return to_jsonb(v_row);
end $$;

revoke execute on function public.period_overview(jsonb), public.period_reopen_month(jsonb), private.period_checks(date, date)
  from public, anon;
grant execute on function public.period_overview(jsonb), public.period_reopen_month(jsonb) to authenticated;
