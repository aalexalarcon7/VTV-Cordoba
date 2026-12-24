-- =============================================================================
-- 1700 · Reportes por período con comparación
-- =============================================================================
-- Los totales salen de private.period_summary (los mismos del cierre mensual).
-- Resultado = ingresos − gastos de categorías que afectan el resultado.

-- Período de comparación. "anio": mismas fechas del año anterior.
-- "anterior": meses completos contra meses completos; mes en curso contra los
-- mismos días del mes anterior; cualquier otro rango, los días previos.
create function private.report_previous_range(p_from date, p_to date, p_mode text, out prev_from date, out prev_to date)
language plpgsql immutable set search_path = '' as $$
declare
  v_starts boolean := extract(day from p_from) = 1;
  v_whole  boolean := extract(day from p_from) = 1 and extract(day from p_to + 1) = 1;
  v_months integer;
begin
  if p_mode = 'anio' then
    prev_from := (p_from - interval '1 year')::date;
    prev_to := case when v_whole then (p_to + 1 - interval '1 year')::date - 1 else (p_to - interval '1 year')::date end;
  elsif v_whole then
    v_months := (extract(year from age(p_to + 1, p_from)) * 12 + extract(month from age(p_to + 1, p_from)))::integer;
    prev_from := (p_from - make_interval(months => v_months))::date;
    prev_to := p_from - 1;
  elsif v_starts and date_trunc('month', p_from) = date_trunc('month', p_to) then
    prev_from := (p_from - interval '1 month')::date;
    prev_to := least(prev_from + (p_to - p_from), p_from - 1);
  else
    prev_to := p_from - 1;
    prev_from := prev_to - (p_to - p_from);
  end if;
end $$;

create function public.report_summary(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today    date;
  v_from     date;
  v_to       date;
  v_mode     text := coalesce(private.opt_text(p, 'compare'), 'anterior');
  v_bucket   text;
  v_finance  boolean;
  v_pf       date;
  v_pt       date;
  v_cur      jsonb;
  v_prev     jsonb;
begin
  perform private.require_permission('reportes.ver');
  v_finance := private.has_permission('dashboard.finanzas');
  v_today := private.business_date();
  v_from := coalesce(private.opt_text(p, 'from')::date, date_trunc('month', v_today)::date);
  v_to := least(coalesce(private.opt_text(p, 'to')::date, v_today), v_today);
  if v_mode not in ('anterior', 'anio') then
    perform private.fail('PARAMETRO_INVALIDO', 'La comparación indicada no existe.');
  end if;
  if v_from > v_to then
    perform private.fail('PARAMETRO_INVALIDO', 'La fecha desde tiene que ser anterior a la fecha hasta y no puede ser futura.');
  end if;
  if v_to - v_from > 366 then
    perform private.fail('PARAMETRO_INVALIDO', 'El rango máximo es de un año.');
  end if;

  v_bucket := case when (p ->> 'daily')::boolean then 'day'
                   when v_to - v_from < 45 then 'day'
                   when v_to - v_from < 190 then 'week' else 'month' end;
  select r.prev_from, r.prev_to into v_pf, v_pt from private.report_previous_range(v_from, v_to, v_mode) r;
  v_cur := private.period_summary(v_from, v_to);
  v_prev := private.period_summary(v_pf, v_pt);
  if not v_finance then
    v_cur := jsonb_build_object('inspections', v_cur -> 'inspections');
    v_prev := jsonb_build_object('inspections', v_prev -> 'inspections');
  end if;

  return jsonb_build_object(
    'from', v_from, 'to', v_to, 'prev_from', v_pf, 'prev_to', v_pt, 'compare', v_mode,
    'business_date', v_today, 'finance', v_finance, 'bucket', v_bucket,
    'current', v_cur, 'previous', v_prev,
    'active_days', (select count(distinct business_date) from public.inspections
                    where business_date between v_from and v_to and status <> 'anulada'),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object('name', c.name, 'count', x.n, 'prev_count', x.prev_n, 'aprobado', x.a,
                         'condicional', x.c, 'rechazado', x.r, 'income_cents', case when v_finance then coalesce(i.cents, 0) end)
                       order by x.n desc, c.sort)
      from (select category_id,
                   count(*) filter (where business_date between v_from and v_to) as n,
                   count(*) filter (where business_date between v_pf and v_pt) as prev_n,
                   count(*) filter (where business_date between v_from and v_to and status = 'finalizada' and result = 'aprobado') as a,
                   count(*) filter (where business_date between v_from and v_to and status = 'finalizada' and result = 'condicional') as c,
                   count(*) filter (where business_date between v_from and v_to and status = 'finalizada' and result = 'rechazado') as r
            from public.inspections
            where status <> 'anulada' and (business_date between v_from and v_to or business_date between v_pf and v_pt)
            group by category_id) x
      join public.vehicle_categories c on c.id = x.category_id
      left join (select ins.category_id, sum(l.income_cents) as cents
                 from private.income_lines l
                 join public.payment_lines pl on pl.id = l.id
                 join public.payments pa on pa.id = pl.payment_id and pa.origin = 'verificacion'
                 join public.inspections ins on ins.id = pa.inspection_id
                 where l.status = 'vigente' and l.business_date between v_from and v_to
                 group by ins.category_id) i on i.category_id = x.category_id), '[]'::jsonb),
    'other_income_cents', case when v_finance then coalesce((
      select sum(l.income_cents) from private.income_lines l
      join public.payment_lines pl on pl.id = l.id
      join public.payments pa on pa.id = pl.payment_id and pa.origin <> 'verificacion'
      where l.status = 'vigente' and l.business_date between v_from and v_to), 0) end,
    'by_line', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(n.name, 'Sin línea asignada'), 'count', x.n, 'prev_count', x.prev_n,
                         'aprobado', x.a, 'condicional', x.c, 'rechazado', x.r) order by n.sort nulls last, n.name)
      from (select line_id,
                   count(*) filter (where business_date between v_from and v_to) as n,
                   count(*) filter (where business_date between v_pf and v_pt) as prev_n,
                   count(*) filter (where business_date between v_from and v_to and status = 'finalizada' and result = 'aprobado') as a,
                   count(*) filter (where business_date between v_from and v_to and status = 'finalizada' and result = 'condicional') as c,
                   count(*) filter (where business_date between v_from and v_to and status = 'finalizada' and result = 'rechazado') as r
            from public.inspections
            where status <> 'anulada' and (business_date between v_from and v_to or business_date between v_pf and v_pt)
            group by line_id) x
      left join public.inspection_lines n on n.id = x.line_id), '[]'::jsonb),
    'income_by_method', case when v_finance then coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'kind', m.kind, 'amount_cents', x.cents, 'prev_cents', x.prev) order by m.sort)
      from (select method_id,
                   coalesce(sum(income_cents) filter (where business_date between v_from and v_to), 0) as cents,
                   coalesce(sum(income_cents) filter (where business_date between v_pf and v_pt), 0) as prev
            from private.income_lines
            where status = 'vigente' and (business_date between v_from and v_to or business_date between v_pf and v_pt)
            group by method_id) x
      join public.payment_methods m on m.id = x.method_id
      where x.cents > 0 or x.prev > 0), '[]'::jsonb) end,
    'expenses_by_category', case when v_finance then coalesce((
      select jsonb_agg(jsonb_build_object('name', c.name, 'affects_profit', c.affects_profit, 'amount_cents', x.cents, 'prev_cents', x.prev)
                       order by c.affects_profit desc, x.cents desc, c.sort)
      from (select category_id,
                   coalesce(sum(amount_cents) filter (where business_date between v_from and v_to), 0) as cents,
                   coalesce(sum(amount_cents) filter (where business_date between v_pf and v_pt), 0) as prev
            from public.expenses
            where status = 'vigente' and (business_date between v_from and v_to or business_date between v_pf and v_pt)
            group by category_id) x
      join public.expense_categories c on c.id = x.category_id), '[]'::jsonb) end,
    'series', (
      with buckets as (
        select b::date as start,
               greatest(b::date, v_from) as f,
               least((b + ('1 ' || v_bucket)::interval)::date - 1, v_to) as t
        from generate_series(date_trunc(v_bucket, v_from::timestamp), v_to::timestamp, ('1 ' || v_bucket)::interval) b
      ),
      ins as (select date_trunc(v_bucket, business_date::timestamp)::date as start, count(*) as n
              from public.inspections where status <> 'anulada' and business_date between v_from and v_to group by 1),
      inc as (select date_trunc(v_bucket, business_date::timestamp)::date as start, sum(income_cents) as cents
              from private.income_lines where v_finance and status = 'vigente' and business_date between v_from and v_to group by 1),
      gas as (select date_trunc(v_bucket, e.business_date::timestamp)::date as start, sum(e.amount_cents) as cents
              from public.expenses e join public.expense_categories c on c.id = e.category_id and c.affects_profit
              where v_finance and e.status = 'vigente' and e.business_date between v_from and v_to group by 1)
      select jsonb_agg(jsonb_build_object('from', k.f, 'to', k.t, 'count', coalesce(ins.n, 0),
                         'income_cents', case when v_finance then coalesce(inc.cents, 0) end,
                         'expenses_cents', case when v_finance then coalesce(gas.cents, 0) end) order by k.start)
      from buckets k left join ins using (start) left join inc using (start) left join gas using (start))
  );
exception when invalid_datetime_format or datetime_field_overflow then
  perform private.fail('PARAMETRO_INVALIDO', 'La fecha no es válida.');
  return null;
end $$;

revoke execute on function public.report_summary(jsonb), private.report_previous_range(date, date, text) from public, anon;
grant execute on function public.report_summary(jsonb) to authenticated;
