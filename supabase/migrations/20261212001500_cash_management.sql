-- =============================================================================
-- 1500 · Caja: entregas de efectivo, resumen semanal, acreditaciones y
--        rendiciones de caja chica.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Entregas de efectivo
-- -----------------------------------------------------------------------------
create function public.cash_handovers_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('caja.ver');
  return (
    with h as (
      select h.*, -m.amount_cents as amount_cents, m.business_date, m.description, b.name as box
      from public.cash_handovers h
      join public.cash_movements m on m.id = h.movement_id
      join public.cash_boxes b on b.id = m.box_id
    ), x as (
      select h.status, h.created_at, jsonb_build_object(
               'id', h.id, 'status', h.status, 'amount_cents', h.amount_cents, 'business_date', h.business_date,
               'description', h.description, 'box', h.box, 'notes', h.notes, 'created_at', h.created_at,
               'confirmed_at', h.confirmed_at, 'delivered_by', private.profile_name(h.delivered_by),
               'received_by', private.profile_name(h.received_by)) as j
      from h
    )
    select jsonb_build_object(
      'open', coalesce((select jsonb_agg(j order by created_at) from x where status <> 'confirmada'), '[]'::jsonb),
      'open_cents', coalesce((select sum(amount_cents) from h where status <> 'confirmada'), 0),
      'confirmed', coalesce((select jsonb_agg(j order by created_at desc)
                             from (select * from x where status = 'confirmada' order by created_at desc limit 50) c), '[]'::jsonb)));
end $$;

-- Una entrega observada queda abierta hasta que se aclara y se confirma.
create or replace function public.cash_handover_confirm(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('caja.entregas_confirmar');
  v_status text := coalesce(private.opt_text(p, 'status'), 'confirmada');
  v_notes  text := private.opt_text(p, 'notes');
  v_row    public.cash_handovers;
begin
  if v_status not in ('confirmada', 'observada') then
    perform private.fail('PARAMETRO_INVALIDO', 'Estado de entrega inválido.');
  end if;
  if v_status = 'observada' and length(coalesce(v_notes, '')) < 5 then
    perform private.fail('PARAMETRO_REQUERIDO', 'Describí qué no coincide en la entrega.');
  end if;
  update public.cash_handovers
     set status = v_status, received_by = v_actor,
         confirmed_at = case when v_status = 'confirmada' then now() end, notes = coalesce(v_notes, notes)
   where id = private.req_uuid(p, 'id') and status <> 'confirmada'
  returning * into v_row;
  if v_row.id is null then
    perform private.fail('ESTADO_INVALIDO', 'La entrega no existe o ya fue confirmada.');
  end if;
  return to_jsonb(v_row);
end $$;

-- -----------------------------------------------------------------------------
-- Resumen semanal (lunes a domingo). Un reverso se imputa al tipo que revierte.
-- -----------------------------------------------------------------------------
create function public.cash_week_summary(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_from date := date_trunc('week', coalesce((p ->> 'date')::date, private.business_date()))::date;
  v_to   date := v_from + 6;
begin
  perform private.require_permission('caja.ver');
  return (
    with mov as (
      select m.session_id, m.amount_cents, coalesce(o.kind, m.kind) as kind
      from public.cash_movements m left join public.cash_movements o on o.id = m.reverses_id
      where m.business_date between v_from and v_to
    ), days as (
      select s.box_id, s.business_date, s.status, s.opening_cents, s.counted_cents, s.difference_cents,
             coalesce(sum(m.amount_cents) filter (where m.kind = 'cobro'), 0) as cobros,
             coalesce(sum(m.amount_cents) filter (where m.kind = 'gasto'), 0) as gastos,
             coalesce(sum(m.amount_cents) filter (where m.kind = 'deposito_bancario'), 0) as depositos,
             coalesce(sum(m.amount_cents) filter (where m.kind = 'entrega_jefe'), 0) as entregas,
             coalesce(sum(m.amount_cents) filter (where m.kind not in ('cobro', 'gasto', 'deposito_bancario', 'entrega_jefe')), 0) as otros,
             s.opening_cents + coalesce(sum(m.amount_cents), 0) as expected
      from public.cash_sessions s left join mov m on m.session_id = s.id
      where s.business_date between v_from and v_to
      group by s.id
    )
    select jsonb_build_object(
      'from', v_from, 'to', v_to, 'business_date', private.business_date(),
      'boxes', coalesce((
        select jsonb_agg(jsonb_build_object('code', b.code, 'name', b.name, 'kind', b.kind,
                 'days', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'date', d.business_date, 'status', d.status, 'opening_cents', d.opening_cents,
                            'cobros_cents', d.cobros, 'gastos_cents', d.gastos, 'depositos_cents', d.depositos,
                            'entregas_cents', d.entregas, 'otros_cents', d.otros, 'expected_cents', d.expected,
                            'counted_cents', d.counted_cents, 'difference_cents', d.difference_cents)
                          order by d.business_date)
                   from days d where d.box_id = b.id), '[]'::jsonb))
               order by b.kind desc, b.name)
        from public.cash_boxes b where b.active), '[]'::jsonb),
      'collected_by_method', coalesce((
        select jsonb_agg(jsonb_build_object('method', x.name, 'kind', x.kind, 'amount_cents', x.total, 'count', x.n) order by x.sort)
        from (select m.name, m.kind, m.sort, sum(l.amount_cents + l.surcharge_cents) as total, count(*) as n
              from public.payment_lines l join public.payment_methods m on m.id = l.method_id
              where l.business_date between v_from and v_to and l.status = 'vigente'
              group by m.id) x), '[]'::jsonb)));
end $$;

-- -----------------------------------------------------------------------------
-- Acreditaciones de transferencias y tarjetas
-- -----------------------------------------------------------------------------
create function public.settlements_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today  date := private.business_date();
  v_status text := coalesce(private.opt_text(p, 'status'), 'pendiente');
  v_method uuid := private.opt_uuid(p, 'method_id');
  v_from   date := (p ->> 'from')::date;
  v_to     date := (p ->> 'to')::date;
begin
  perform private.require_permission('caja.ver');
  if v_status not in ('pendiente', 'acreditado', 'rechazado') then
    perform private.fail('PARAMETRO_INVALIDO', 'Estado de acreditación inválido.');
  end if;
  return (
    with f as (
      select l.* from public.payment_lines l
      where l.status = 'vigente' and l.settlement_status = v_status
        and (v_method is null or l.method_id = v_method)
        and (v_from is null or l.business_date >= v_from) and (v_to is null or l.business_date <= v_to)
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'sum_cents', coalesce((select sum(amount_cents + surcharge_cents) from f), 0),
      'page', greatest(coalesce((p ->> 'page')::integer, 1), 1), 'page_size', private.page_size(p),
      'summary', (select jsonb_build_object(
                    'pending_cents', coalesce(sum(amount_cents + surcharge_cents) filter (where settlement_status = 'pendiente'), 0),
                    'pending_count', count(*) filter (where settlement_status = 'pendiente'),
                    'late_cents', coalesce(sum(amount_cents + surcharge_cents)
                                    filter (where settlement_status = 'pendiente' and expected_settlement_on < v_today), 0),
                    'late_count', count(*) filter (where settlement_status = 'pendiente' and expected_settlement_on < v_today),
                    'rejected_cents', coalesce(sum(amount_cents + surcharge_cents) filter (where settlement_status = 'rechazado'), 0),
                    'rejected_count', count(*) filter (where settlement_status = 'rechazado'))
                  from public.payment_lines where status = 'vigente' and settlement_status in ('pendiente', 'rechazado')),
      'methods', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort)
                           from public.payment_methods where requires_settlement), '[]'::jsonb),
      'bank_accounts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name)
                                 from public.bank_accounts where active), '[]'::jsonb),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', l.id, 'business_date', l.business_date, 'method', m.name, 'plan', pl.name, 'reference', l.reference,
                 'amount_cents', l.amount_cents + l.surcharge_cents, 'expected_on', l.expected_settlement_on,
                 'late', coalesce(l.settlement_status = 'pendiente' and l.expected_settlement_on < v_today, false),
                 'settled_on', l.settled_on, 'settled_by', private.profile_name(l.settled_by), 'bank_account', ba.name,
                 'inspection_id', i.id, 'inspection_number', i.number, 'plate', i.vehicle_snapshot ->> 'plate',
                 'account_id', ca.id, 'account', ca.name) order by l.business_date, l.created_at, l.id)
        from (select * from f order by business_date, created_at, id
              limit private.page_size(p) offset private.page_offset(p)) l
        join public.payments pa on pa.id = l.payment_id
        join public.payment_methods m on m.id = l.method_id
        left join public.financing_plans pl on pl.id = l.plan_id
        left join public.bank_accounts ba on ba.id = l.bank_account_id
        left join public.inspections i on i.id = pa.inspection_id
        left join public.customer_accounts ca on ca.id = pa.customer_account_id), '[]'::jsonb)));
end $$;

-- Cambia varias líneas a la vez: se aplican todas o ninguna.
create function public.settlements_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('caja.conciliar');
  v_status text := private.req_text(p, 'settlement_status');
  v_today  date := private.business_date();
  v_on     date := coalesce((p ->> 'settled_on')::date, v_today);
  v_bank   uuid := private.opt_uuid(p, 'bank_account_id');
  v_reason text := private.opt_text(p, 'reason');
  v_ids    uuid[];
  v_line   public.payment_lines;
  v_n      integer := 0;
  v_sum    bigint := 0;
begin
  if v_status not in ('pendiente', 'acreditado', 'rechazado') then
    perform private.fail('PARAMETRO_INVALIDO', 'Estado de acreditación inválido.');
  end if;
  if jsonb_typeof(p -> 'line_ids') is distinct from 'array' then
    perform private.fail('PARAMETRO_REQUERIDO', 'Elegí al menos un cobro.');
  end if;
  select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(p -> 'line_ids') x;
  if coalesce(cardinality(v_ids), 0) not between 1 and 200 then
    perform private.fail('PARAMETRO_INVALIDO', 'Elegí entre 1 y 200 cobros.');
  end if;
  if v_status = 'acreditado' and v_on > v_today then
    perform private.fail('PARAMETRO_INVALIDO', 'La fecha de acreditación no puede ser futura.');
  end if;
  if v_status <> 'acreditado' and length(coalesce(v_reason, '')) < 5 then
    perform private.fail('PARAMETRO_REQUERIDO', 'Describí el motivo.');
  end if;
  if v_bank is not null and not exists (select 1 from public.bank_accounts where id = v_bank and active) then
    perform private.fail('PARAMETRO_INVALIDO', 'La cuenta bancaria no existe o está inactiva.');
  end if;

  for v_line in select * from public.payment_lines where id = any (v_ids) order by id for update loop
    if v_line.status <> 'vigente' or v_line.settlement_status in ('no_aplica', v_status) then
      perform private.fail('ESTADO_INVALIDO', 'Alguno de los cobros elegidos ya cambió. Actualizá la lista.');
    end if;
    if v_status = 'acreditado' and v_on < v_line.business_date then
      perform private.fail('PARAMETRO_INVALIDO', 'La acreditación no puede ser anterior al cobro.');
    end if;
    update public.payment_lines
       set settlement_status = v_status,
           settled_on = case when v_status = 'acreditado' then v_on end,
           settled_by = case when v_status <> 'pendiente' then v_actor end,
           bank_account_id = case when v_status = 'acreditado' then coalesce(v_bank, bank_account_id) else bank_account_id end
     where id = v_line.id;
    if v_reason is not null then
      perform private.log_event('payment_lines', v_line.id::text, 'acreditacion_' || v_status, jsonb_build_object('motivo', v_reason));
    end if;
    v_n := v_n + 1;
    v_sum := v_sum + v_line.amount_cents + v_line.surcharge_cents;
  end loop;
  if v_n <> cardinality(v_ids) then
    perform private.fail('NO_ENCONTRADO', 'Alguno de los cobros elegidos no existe.');
  end if;
  return jsonb_build_object('count', v_n, 'sum_cents', v_sum);
end $$;

-- -----------------------------------------------------------------------------
-- Rendiciones de caja chica: agrupan gastos para que el responsable los apruebe.
-- `details` congela lo presentado; una observada libera sus gastos para volver
-- a rendirlos y conserva el detalle original.
-- -----------------------------------------------------------------------------
create table public.petty_cash_reports (
  id             uuid primary key default gen_random_uuid(),
  number         bigint generated always as identity unique,
  box_id         uuid not null references public.cash_boxes (id),
  status         text not null default 'presentada' check (status in ('presentada', 'aprobada', 'observada')),
  total_cents    bigint not null check (total_cents > 0),
  balance_cents  bigint not null,
  details        jsonb not null,
  notes          text,
  created_by     uuid not null default auth.uid(),
  created_at     timestamptz not null default now(),
  reviewed_by    uuid,
  reviewed_at    timestamptz,
  review_notes   text,
  constraint petty_cash_reports_review check ((status = 'presentada') = (reviewed_at is null))
);
alter table public.petty_cash_reports enable row level security;
revoke all on public.petty_cash_reports from public, anon, authenticated;
create trigger petty_cash_reports_audit after insert or update on public.petty_cash_reports
  for each row execute function private.audit_row();

alter table public.expenses add column petty_report_id uuid references public.petty_cash_reports (id);
create index expenses_petty_report_idx on public.expenses (petty_report_id) where petty_report_id is not null;

create function private.guard_reported_expense()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.petty_cash_reports where id = old.petty_report_id and status <> 'observada') then
    perform private.fail('GASTO_RENDIDO', 'El gasto está incluido en una rendición de caja chica. Primero hay que observarla.');
  end if;
  return new;
end $$;
create trigger expenses_reported before update on public.expenses
  for each row when (old.status = 'vigente' and new.status = 'anulado' and old.petty_report_id is not null)
  execute function private.guard_reported_expense();

-- Saldo de una caja según su última jornada.
create function private.box_balance(p_box uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select coalesce(s.counted_cents, private.session_expected(s.id)) from public.cash_sessions s
                   where s.box_id = p_box order by s.business_date desc limit 1), 0)
$$;

create view private.unreported_petty_expenses as
  select e.id, e.number, e.business_date, e.amount_cents, e.description, e.box_id, e.created_by, c.name as category
  from public.expenses e
  join public.cash_boxes b on b.id = e.box_id and b.kind = 'caja_chica'
  join public.expense_categories c on c.id = e.category_id
  left join public.petty_cash_reports r on r.id = e.petty_report_id
  where e.status = 'vigente' and (r.id is null or r.status = 'observada');
revoke all on private.unreported_petty_expenses from public, anon, authenticated;

create function private.petty_expense_json(e private.unreported_petty_expenses)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'number', e.number, 'business_date', e.business_date, 'category', e.category,
                            'description', e.description, 'amount_cents', e.amount_cents,
                            'created_by', private.profile_name(e.created_by))
$$;

create function public.petty_cash_overview(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('caja.ver');
  return jsonb_build_object(
    'boxes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', b.code, 'name', b.name, 'balance_cents', private.box_balance(b.id),
               'pending_cents', coalesce((select sum(e.amount_cents) from private.unreported_petty_expenses e where e.box_id = b.id), 0),
               'pending', coalesce((select jsonb_agg(private.petty_expense_json(e) order by e.business_date, e.number)
                                    from private.unreported_petty_expenses e where e.box_id = b.id), '[]'::jsonb)) order by b.name)
      from public.cash_boxes b where b.kind = 'caja_chica' and b.active), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'number', r.number, 'box', b.name, 'status', r.status, 'total_cents', r.total_cents,
               'balance_cents', r.balance_cents, 'details', r.details, 'notes', r.notes, 'created_at', r.created_at,
               'created_by', private.profile_name(r.created_by), 'reviewed_by', private.profile_name(r.reviewed_by),
               'reviewed_at', r.reviewed_at, 'review_notes', r.review_notes) order by r.number desc)
      from (select * from public.petty_cash_reports order by (status = 'presentada') desc, number desc limit 50) r
      join public.cash_boxes b on b.id = r.box_id), '[]'::jsonb));
end $$;

create function public.petty_cash_report_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_box    public.cash_boxes;
  v_ids    uuid[];
  v_total  bigint;
  v_detail jsonb;
  v_row    public.petty_cash_reports;
begin
  perform private.require_permission('caja.operar');
  -- El bloqueo evita que dos rendiciones simultáneas tomen los mismos gastos.
  select * into v_box from public.cash_boxes
   where code = private.req_text(p, 'box_code') and kind = 'caja_chica' and active for update;
  if not found then
    perform private.fail('NO_ENCONTRADO', 'La caja chica no existe.');
  end if;
  perform 1 from public.expenses where box_id = v_box.id and status = 'vigente' for update;
  select array_agg(e.id), sum(e.amount_cents), jsonb_agg(private.petty_expense_json(e) order by e.business_date, e.number)
    into v_ids, v_total, v_detail
    from private.unreported_petty_expenses e where e.box_id = v_box.id;
  if v_ids is null then
    perform private.fail('SIN_GASTOS', 'No hay gastos de caja chica para rendir.');
  end if;
  insert into public.petty_cash_reports (box_id, total_cents, balance_cents, details, notes)
  values (v_box.id, v_total, private.box_balance(v_box.id), v_detail, private.opt_text(p, 'notes'))
  returning * into v_row;
  update public.expenses set petty_report_id = v_row.id where id = any (v_ids);
  return jsonb_build_object('id', v_row.id, 'number', v_row.number, 'total_cents', v_row.total_cents, 'count', cardinality(v_ids));
end $$;

create function public.petty_cash_report_review(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('caja.entregas_confirmar');
  v_status text := private.req_text(p, 'status');
  v_notes  text := private.opt_text(p, 'notes');
  v_row    public.petty_cash_reports;
begin
  if v_status not in ('aprobada', 'observada') then
    perform private.fail('PARAMETRO_INVALIDO', 'Estado de rendición inválido.');
  end if;
  if v_status = 'observada' and length(coalesce(v_notes, '')) < 5 then
    perform private.fail('PARAMETRO_REQUERIDO', 'Describí qué hay que corregir.');
  end if;
  update public.petty_cash_reports
     set status = v_status, reviewed_by = v_actor, reviewed_at = now(), review_notes = v_notes
   where id = private.req_uuid(p, 'id') and status = 'presentada'
  returning * into v_row;
  if v_row.id is null then
    perform private.fail('ESTADO_INVALIDO', 'La rendición no existe o ya fue revisada.');
  end if;
  return jsonb_build_object('id', v_row.id, 'number', v_row.number, 'status', v_row.status);
end $$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke execute on function
  public.cash_handovers_list(jsonb), public.cash_week_summary(jsonb), public.settlements_list(jsonb),
  public.settlements_update(jsonb), public.petty_cash_overview(jsonb), public.petty_cash_report_create(jsonb),
  public.petty_cash_report_review(jsonb), private.guard_reported_expense(), private.box_balance(uuid),
  private.petty_expense_json(private.unreported_petty_expenses)
  from public, anon;
grant execute on function
  public.cash_handovers_list(jsonb), public.cash_week_summary(jsonb), public.settlements_list(jsonb),
  public.settlements_update(jsonb), public.petty_cash_overview(jsonb), public.petty_cash_report_create(jsonb),
  public.petty_cash_report_review(jsonb)
  to authenticated;
