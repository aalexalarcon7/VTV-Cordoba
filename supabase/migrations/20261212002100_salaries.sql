-- =============================================================================
-- 2100 · Sueldos: forma de pago por empleado, pagos y saldo del mes
-- =============================================================================
-- Sueldo vigente desde un mes. Un aumento agrega una fila y no altera los meses
-- anteriores. amount_cents es por período: mes, quincena o jornal.
create table public.salary_rates (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees (id),
  from_month    date not null check (extract(day from from_month) = 1),
  pay_period    text not null check (pay_period in ('mensual', 'quincenal', 'jornal')),
  amount_cents  bigint not null check (amount_cents > 0),
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  unique (employee_id, from_month)
);
alter table public.salary_rates enable row level security;
revoke all on public.salary_rates from public, anon, authenticated;
create trigger salary_rates_audit after insert or update on public.salary_rates
  for each row execute function private.audit_row();

-- employees.base_salary_cents deja de usarse: lo reemplaza salary_rates.
insert into public.salary_rates (employee_id, from_month, pay_period, amount_cents)
select id, date_trunc('month', coalesce(hired_on, private.business_date()))::date, 'mensual', base_salary_cents
from public.employees where base_salary_cents > 0;
comment on column public.employees.base_salary_cents is 'En desuso: ver salary_rates.';

alter table public.salary_payments add column days numeric(4, 1) check (days > 0 and days <= 31);

create function private.salary_month(p jsonb)
returns date language plpgsql stable security definer set search_path = '' as $$
declare
  v_current date := date_trunc('month', private.business_date())::date;
  v date;
begin
  v := coalesce(date_trunc('month', private.opt_text(p, 'month')::date)::date, v_current);
  if v > v_current then
    perform private.fail('PARAMETRO_INVALIDO', 'El mes no puede ser futuro.');
  end if;
  return v;
exception when invalid_datetime_format or datetime_field_overflow then
  perform private.fail('PARAMETRO_INVALIDO', 'El mes no es válido.');
  return null;
end $$;

-- Los adelantos descuentan del sueldo; aguinaldo, bonos y otros van aparte.
-- Por jornal no hay un total esperado: depende de los días que se paguen.
create function public.salaries_overview(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date;
  v_end   date;
begin
  perform private.require_permission('sueldos.ver');
  v_month := private.salary_month(p);
  v_end := (v_month + interval '1 month - 1 day')::date;
  return jsonb_build_object(
    'month', v_month, 'current_month', date_trunc('month', private.business_date())::date,
    'employees', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'full_name', e.full_name, 'position', e.position,
               'hired_on', case when e.hired_on > v_month then e.hired_on end, 'ended_on', case when e.ended_on <= v_end then e.ended_on end,
               'pay_period', r.pay_period, 'rate_cents', r.amount_cents, 'rate_from', r.from_month,
               'expected_cents', x.expected, 'salary_cents', s.salary, 'advance_cents', s.advance, 'extra_cents', s.extra, 'days', s.days,
               'remaining_cents', x.expected - s.salary - s.advance) order by lower(e.full_name))
      from public.employees e
      left join lateral (select * from public.salary_rates sr where sr.employee_id = e.id and sr.from_month <= v_month
                         order by sr.from_month desc limit 1) r on true
      cross join lateral (select case r.pay_period when 'mensual' then r.amount_cents when 'quincenal' then r.amount_cents * 2 end as expected) x
      cross join lateral (
        select coalesce(sum(sp.amount_cents) filter (where sp.concept = 'sueldo'), 0) as salary,
               coalesce(sum(sp.amount_cents) filter (where sp.concept = 'adelanto'), 0) as advance,
               coalesce(sum(sp.amount_cents) filter (where sp.concept not in ('sueldo', 'adelanto')), 0) as extra,
               coalesce(sum(sp.days), 0) as days, count(*) as n
        from public.salary_payments sp where sp.employee_id = e.id and sp.period_month = v_month and sp.status = 'vigente') s
      where s.n > 0 or ((e.hired_on is null or e.hired_on <= v_end) and (e.ended_on is null or e.ended_on >= v_month))), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', sp.id, 'full_name', e.full_name, 'concept', sp.concept, 'amount_cents', sp.amount_cents, 'days', sp.days,
               'paid_on', sp.paid_on, 'method', m.name, 'box', b.name, 'expense_number', ex.number, 'notes', sp.notes,
               'status', sp.status, 'annul_reason', sp.annul_reason) order by sp.paid_on desc, sp.created_at desc)
      from public.salary_payments sp
      join public.employees e on e.id = sp.employee_id
      left join public.expenses ex on ex.id = sp.expense_id
      left join public.payment_methods m on m.id = ex.payment_method_id
      left join public.cash_boxes b on b.id = ex.box_id
      where sp.period_month = v_month), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort, name)
                            from public.expense_categories where active), '[]'::jsonb),
    -- Propone la categoría usada la última vez.
    'default_category', coalesce(
      (select ex.category_id from public.salary_payments sp join public.expenses ex on ex.id = sp.expense_id
       join public.expense_categories c on c.id = ex.category_id and c.active order by sp.created_at desc limit 1),
      (select id from public.expense_categories where code = 'sueldos' and active)));
end $$;

create function public.salary_rate_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('sueldos.gestionar');
  v_emp    uuid := private.req_uuid(p, 'employee_id');
  v_period text := private.req_text(p, 'pay_period');
  v_amount bigint := (p ->> 'amount_cents')::bigint;
  v_month  date := private.salary_month(p);
  v_row    public.salary_rates;
begin
  if v_period not in ('mensual', 'quincenal', 'jornal') then
    perform private.fail('PARAMETRO_INVALIDO', 'La forma de pago no existe.');
  end if;
  if v_amount is null or v_amount <= 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'El importe debe ser mayor a cero.');
  end if;
  if not exists (select 1 from public.employees where id = v_emp) then
    perform private.fail('NO_ENCONTRADO', 'El empleado no existe.');
  end if;
  insert into public.salary_rates (employee_id, from_month, pay_period, amount_cents)
  values (v_emp, v_month, v_period, v_amount)
  on conflict (employee_id, from_month) do update set pay_period = excluded.pay_period, amount_cents = excluded.amount_cents
  returning * into v_row;
  return to_jsonb(v_row);
end $$;

-- El gasto no lleva nombre ni concepto: Gastos y Caja los ve también quien no
-- tiene permiso para ver sueldos.
create function public.salary_pay(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('sueldos.gestionar');
  v_emp     uuid := private.req_uuid(p, 'employee_id');
  v_concept text := private.req_text(p, 'concept');
  v_month   date := private.salary_month(p);
  v_date    date := coalesce(private.opt_text(p, 'paid_on')::date, private.business_date());
  v_days    numeric := (p ->> 'days')::numeric;
  v_expense uuid;
  v_row     public.salary_payments;
begin
  if v_concept not in ('sueldo', 'adelanto', 'aguinaldo', 'bono', 'otro') then
    perform private.fail('PARAMETRO_INVALIDO', 'El concepto no existe.');
  end if;
  if v_date > private.business_date() then
    perform private.fail('PARAMETRO_INVALIDO', 'La fecha de pago no puede ser futura.');
  end if;
  if v_days <= 0 or v_days > 31 then
    perform private.fail('PARAMETRO_INVALIDO', 'La cantidad de jornales no es válida.');
  end if;
  if not exists (select 1 from public.employees where id = v_emp) then
    perform private.fail('NO_ENCONTRADO', 'El empleado no existe.');
  end if;
  v_expense := (public.expense_create(jsonb_build_object(
    'category_id', p ->> 'category_id', 'payment_method_id', p ->> 'payment_method_id', 'amount_cents', p -> 'amount_cents',
    'business_date', v_date, 'box_code', p ->> 'box_code',
    'description', 'Pago al personal ' || to_char(v_month, 'MM/YYYY'))) ->> 'id')::uuid;
  insert into public.salary_payments (employee_id, period_month, concept, amount_cents, days, paid_on, expense_id, notes)
  values (v_emp, v_month, v_concept, (p ->> 'amount_cents')::bigint, case when v_concept = 'sueldo' then v_days end, v_date, v_expense,
          private.opt_text(p, 'notes'))
  returning * into v_row;
  update public.expenses set source = 'sueldos', source_id = v_row.id where id = v_expense;
  return to_jsonb(v_row);
end $$;

create function public.salary_annul(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('sueldos.gestionar');
  v_reason text := private.req_text(p, 'reason');
  v_row    public.salary_payments;
begin
  perform private.require_permission('gastos.anular');
  select * into v_row from public.salary_payments where id = private.req_uuid(p, 'id') for update;
  if not found or v_row.status <> 'vigente' then
    perform private.fail('ESTADO_INVALIDO', 'El pago no existe o ya está anulado.');
  end if;
  -- El motivo queda en el pago: en el gasto y en la caja lo vería cualquiera con acceso a Caja.
  perform private.annul_expense(v_row.expense_id, 'Pago al personal anulado');
  update public.salary_payments set status = 'anulado', annulled_by = v_actor, annulled_at = now(), annul_reason = v_reason
   where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end $$;

revoke execute on function public.salaries_overview(jsonb), public.salary_rate_save(jsonb), public.salary_pay(jsonb),
  public.salary_annul(jsonb), private.salary_month(jsonb) from public, anon;
grant execute on function public.salaries_overview(jsonb), public.salary_rate_save(jsonb), public.salary_pay(jsonb),
  public.salary_annul(jsonb) to authenticated;
