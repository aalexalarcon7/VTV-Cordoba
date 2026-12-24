-- =============================================================================
-- 1800 · Pagos y vencimientos: alta, repetición, pago con gasto automático
-- =============================================================================
insert into public.app_settings (key, value, description, is_pending) values
  ('obligaciones.anticipacion_dias', '45', 'Con cuántos días de anticipación aparece el próximo vencimiento de un pago que se repite', false);

-- Regla de un pago que se repite. El vencimiento N es first_due_on + N períodos:
-- se calcula siempre desde el primero, así un pago del día 31 no se corre al 28.
create table public.obligation_series (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  category_id   uuid not null references public.expense_categories (id),
  amount_cents  bigint check (amount_cents > 0),  -- null = importe variable
  every_months  smallint not null check (every_months in (1, 2, 3, 4, 6, 12)),
  first_due_on  date not null,
  next_index    integer not null default 0,
  notes         text,
  active        boolean not null default true,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now()
);
alter table public.obligation_series enable row level security;
revoke all on public.obligation_series from public, anon, authenticated;
create index obligation_series_category_idx on public.obligation_series (category_id);

alter table public.payment_obligations
  add column series_id uuid references public.obligation_series (id),
  add column cancel_reason text,
  add constraint payment_obligations_paid check ((status = 'pagada') = (paid_expense_id is not null));
create index payment_obligations_series_idx on public.payment_obligations (series_id) where series_id is not null;
create index payment_obligations_expense_idx on public.payment_obligations (paid_expense_id) where paid_expense_id is not null;

create trigger obligation_series_audit after insert or update on public.obligation_series
  for each row execute function private.audit_row();
create trigger payment_obligations_audit after insert or update on public.payment_obligations
  for each row execute function private.audit_row();

-- Crea los vencimientos que entran en la ventana de anticipación. El primero se
-- crea siempre. next_index evita recrear uno que después se movió de fecha.
create function private.generate_obligations()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_limit date := private.business_date() + coalesce((private.setting('obligaciones.anticipacion_dias') #>> '{}')::integer, 0);
  v_s public.obligation_series;
  v_due date;
begin
  for v_s in select * from public.obligation_series s
              where s.active and (s.next_index = 0 or (s.first_due_on + make_interval(months => s.next_index * s.every_months))::date <= v_limit)
              for update loop
    loop
      v_due := (v_s.first_due_on + make_interval(months => v_s.next_index * v_s.every_months))::date;
      exit when v_s.next_index > 0 and v_due > v_limit;
      insert into public.payment_obligations (name, category_id, amount_cents, due_on, notes, series_id)
      values (v_s.name, v_s.category_id, v_s.amount_cents, v_due, v_s.notes, v_s.id);
      v_s.next_index := v_s.next_index + 1;
    end loop;
    update public.obligation_series set next_index = v_s.next_index where id = v_s.id;
  end loop;
end $$;

create function private.obligation_amount(p jsonb)
returns bigint language plpgsql immutable set search_path = '' as $$
declare v bigint := (p ->> 'amount_cents')::bigint;
begin
  if v is not null and v <= 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'El importe debe ser mayor a cero.');
  end if;
  return v;
end $$;

create function private.obligation_category(p jsonb)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.req_uuid(p, 'category_id');
begin
  if not exists (select 1 from public.expense_categories where id = v and active) then
    perform private.fail('PARAMETRO_INVALIDO', 'Categoría de gasto inválida.');
  end if;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- Consulta
-- -----------------------------------------------------------------------------
create function public.obligations_overview(p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_today date := private.business_date();
begin
  perform private.require_permission('obligaciones.ver');
  perform private.generate_obligations();
  return jsonb_build_object(
    'business_date', v_today,
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'category_id', o.category_id, 'category', c.name,
                         'amount_cents', o.amount_cents, 'due_on', o.due_on, 'days', o.due_on - v_today,
                         'notes', o.notes, 'series_id', o.series_id) order by o.due_on, o.name)
      from public.payment_obligations o left join public.expense_categories c on c.id = o.category_id
      where o.status = 'pendiente'), '[]'::jsonb),
    'series', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'category_id', s.category_id, 'category', c.name,
                         'amount_cents', s.amount_cents, 'every_months', s.every_months, 'notes', s.notes,
                         'next_due_on', coalesce((select min(o.due_on) from public.payment_obligations o
                                                  where o.series_id = s.id and o.status = 'pendiente' and o.due_on >= v_today),
                                                 (s.first_due_on + make_interval(months => s.next_index * s.every_months))::date))
                       order by s.name)
      from public.obligation_series s join public.expense_categories c on c.id = s.category_id
      where s.active), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort, name)
                            from public.expense_categories where active), '[]'::jsonb));
end $$;

create function public.obligations_history(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_total bigint;
  v_rows jsonb;
begin
  perform private.require_permission('obligaciones.ver');
  select count(*) into v_total from public.payment_obligations where status <> 'pendiente';
  select coalesce(jsonb_agg(x.r), '[]'::jsonb) into v_rows from (
    select jsonb_build_object('id', o.id, 'name', o.name, 'category', c.name, 'due_on', o.due_on, 'status', o.status,
             'cancel_reason', o.cancel_reason, 'paid_on', e.business_date, 'amount_cents', coalesce(e.amount_cents, o.amount_cents),
             'method', m.name, 'box', b.name, 'expense_number', e.number, 'paid_by', private.profile_name(e.created_by)) as r
    from public.payment_obligations o
    left join public.expense_categories c on c.id = o.category_id
    left join public.expenses e on e.id = o.paid_expense_id
    left join public.payment_methods m on m.id = e.payment_method_id
    left join public.cash_boxes b on b.id = e.box_id
    where o.status <> 'pendiente'
    order by coalesce(e.business_date, o.due_on) desc, o.due_on desc, o.id
    limit private.page_size(p) offset private.page_offset(p)) x;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'page', greatest(coalesce((p ->> 'page')::integer, 1), 1),
                            'page_size', private.page_size(p));
end $$;

-- -----------------------------------------------------------------------------
-- Alta y edición
-- -----------------------------------------------------------------------------
create function public.obligation_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('obligaciones.gestionar');
  v_id     uuid := private.opt_uuid(p, 'id');
  v_name   text := private.req_text(p, 'name');
  v_due    date := private.req_text(p, 'due_on')::date;
  v_every  smallint := (p ->> 'every_months')::smallint;
  v_amount bigint := private.obligation_amount(p);
  v_cat    uuid := private.obligation_category(p);
  v_row    public.payment_obligations;
  v_series uuid;
begin
  if v_id is not null then
    update public.payment_obligations
       set name = v_name, category_id = v_cat, amount_cents = v_amount, due_on = v_due, notes = private.opt_text(p, 'notes')
     where id = v_id and status = 'pendiente' returning * into v_row;
    if not found then
      perform private.fail('ESTADO_INVALIDO', 'El pago no existe o ya no está pendiente.');
    end if;
    return to_jsonb(v_row);
  end if;

  if v_every is null then
    insert into public.payment_obligations (name, category_id, amount_cents, due_on, notes)
    values (v_name, v_cat, v_amount, v_due, private.opt_text(p, 'notes')) returning * into v_row;
    return to_jsonb(v_row);
  end if;

  if v_every not in (1, 2, 3, 4, 6, 12) then
    perform private.fail('PARAMETRO_INVALIDO', 'La frecuencia indicada no existe.');
  end if;
  if v_due < date_trunc('month', private.business_date())::date then
    perform private.fail('PARAMETRO_INVALIDO', 'El primer vencimiento de un pago que se repite no puede ser de un mes anterior.');
  end if;
  insert into public.obligation_series (name, category_id, amount_cents, every_months, first_due_on, notes)
  values (v_name, v_cat, v_amount, v_every, v_due, private.opt_text(p, 'notes')) returning id into v_series;
  perform private.generate_obligations();
  select * into strict v_row from public.payment_obligations where series_id = v_series order by due_on limit 1;
  return to_jsonb(v_row);
end $$;

-- Cambia la regla y los vencimientos pendientes que todavía no llegaron.
-- Los vencidos quedan como estaban: corresponden a lo ya facturado.
create function public.obligation_series_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('obligaciones.gestionar');
  v_name   text := private.req_text(p, 'name');
  v_amount bigint := private.obligation_amount(p);
  v_cat    uuid := private.obligation_category(p);
  v_row    public.obligation_series;
begin
  update public.obligation_series
     set name = v_name, category_id = v_cat, amount_cents = v_amount, notes = private.opt_text(p, 'notes')
   where id = private.req_uuid(p, 'id') and active returning * into v_row;
  if not found then
    perform private.fail('ESTADO_INVALIDO', 'La repetición no existe o ya terminó.');
  end if;
  update public.payment_obligations
     set name = v_row.name, category_id = v_row.category_id, amount_cents = v_row.amount_cents, notes = v_row.notes
   where series_id = v_row.id and status = 'pendiente' and due_on >= private.business_date();
  return to_jsonb(v_row);
end $$;

create function public.obligation_series_end(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('obligaciones.gestionar');
  v_row   public.obligation_series;
begin
  update public.obligation_series set active = false where id = private.req_uuid(p, 'id') and active returning * into v_row;
  if not found then
    perform private.fail('ESTADO_INVALIDO', 'La repetición no existe o ya terminó.');
  end if;
  update public.payment_obligations set status = 'cancelada', cancel_reason = 'Se terminó la repetición'
   where series_id = v_row.id and status = 'pendiente' and due_on > private.business_date();
  return to_jsonb(v_row);
end $$;

create function public.obligation_cancel(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('obligaciones.gestionar');
  v_row   public.payment_obligations;
begin
  update public.payment_obligations set status = 'cancelada', cancel_reason = private.req_text(p, 'reason')
   where id = private.req_uuid(p, 'id') and status = 'pendiente' returning * into v_row;
  if not found then
    perform private.fail('ESTADO_INVALIDO', 'El pago no existe o ya no está pendiente.');
  end if;
  return to_jsonb(v_row);
end $$;

-- -----------------------------------------------------------------------------
-- Pago: registra el gasto con la misma RPC que Gastos (caja, período y permisos)
-- -----------------------------------------------------------------------------
create function public.obligation_pay(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('obligaciones.gestionar');
  v_date    date := coalesce(private.opt_text(p, 'business_date')::date, private.business_date());
  v_row     public.payment_obligations;
  v_expense uuid;
begin
  select * into v_row from public.payment_obligations where id = private.req_uuid(p, 'id') for update;
  if not found or v_row.status <> 'pendiente' then
    perform private.fail('ESTADO_INVALIDO', 'El pago no existe o ya no está pendiente.');
  end if;
  if v_date > private.business_date() then
    perform private.fail('PARAMETRO_INVALIDO', 'La fecha de pago no puede ser futura.');
  end if;
  v_expense := (public.expense_create(jsonb_build_object(
    'category_id', v_row.category_id, 'payment_method_id', p ->> 'payment_method_id', 'amount_cents', p -> 'amount_cents',
    'business_date', v_date, 'box_code', p ->> 'box_code',
    'description', v_row.name || ' (vto. ' || to_char(v_row.due_on, 'DD/MM/YYYY') || ')')) ->> 'id')::uuid;
  update public.expenses set source = 'obligacion', source_id = v_row.id where id = v_expense;
  update public.payment_obligations set status = 'pagada', paid_expense_id = v_expense where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end $$;

-- Anulación de un gasto: misma lógica que antes, separada para reutilizarla.
create function private.annul_expense(p_id uuid, p_reason text)
returns public.expenses language plpgsql security definer set search_path = '' as $$
declare
  v_row public.expenses;
  v_mov public.cash_movements;
begin
  select * into v_row from public.expenses where id = p_id for update;
  if not found or v_row.status <> 'vigente' then
    perform private.fail('ESTADO_INVALIDO', 'El gasto no existe o ya está anulado.');
  end if;
  perform private.assert_period_open(v_row.business_date);
  for v_mov in select * from public.cash_movements m where m.expense_id = v_row.id and m.kind = 'gasto'
                 and not exists (select 1 from public.cash_movements r where r.reverses_id = m.id) loop
    perform private.add_cash_movement((select code from public.cash_boxes where id = v_mov.box_id), 'reverso',
                                      -v_mov.amount_cents, 'Anulación gasto: ' || p_reason, null, v_row.id, null, v_mov.id);
  end loop;
  update public.expenses set status = 'anulado', annulled_by = auth.uid(), annulled_at = now(), annul_reason = p_reason
   where id = v_row.id returning * into v_row;
  return v_row;
end $$;

create or replace function public.expense_annul(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('gastos.anular');
  v_reason text := private.req_text(p, 'reason');
  v_id     uuid := private.req_uuid(p, 'id');
begin
  if exists (select 1 from public.expenses where id = v_id and status = 'vigente' and source <> 'manual') then
    perform private.fail('OPERACION_NO_PERMITIDA', 'Este gasto se generó desde otro módulo; anulalo desde su origen.');
  end if;
  return to_jsonb(private.annul_expense(v_id, v_reason));
end $$;

-- Deshace un pago cargado por error: anula el gasto y vuelve a quedar pendiente.
create function public.obligation_unpay(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor  uuid := private.require_permission('obligaciones.gestionar');
  v_reason text := private.req_text(p, 'reason');
  v_row    public.payment_obligations;
begin
  perform private.require_permission('gastos.anular');
  select * into v_row from public.payment_obligations where id = private.req_uuid(p, 'id') for update;
  if not found or v_row.status <> 'pagada' then
    perform private.fail('ESTADO_INVALIDO', 'El pago no existe o no está pagado.');
  end if;
  perform private.annul_expense(v_row.paid_expense_id, v_reason);
  update public.payment_obligations set status = 'pendiente', paid_expense_id = null where id = v_row.id returning * into v_row;
  return to_jsonb(v_row);
end $$;

revoke execute on function
  public.obligations_overview(jsonb), public.obligations_history(jsonb), public.obligation_save(jsonb),
  public.obligation_series_update(jsonb), public.obligation_series_end(jsonb), public.obligation_cancel(jsonb),
  public.obligation_pay(jsonb), public.obligation_unpay(jsonb), private.generate_obligations(),
  private.obligation_amount(jsonb), private.obligation_category(jsonb), private.annul_expense(uuid, text)
  from public, anon;
grant execute on function
  public.obligations_overview(jsonb), public.obligations_history(jsonb), public.obligation_save(jsonb),
  public.obligation_series_update(jsonb), public.obligation_series_end(jsonb), public.obligation_cancel(jsonb),
  public.obligation_pay(jsonb), public.obligation_unpay(jsonb)
  to authenticated;
