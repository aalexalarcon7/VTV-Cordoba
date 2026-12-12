-- =============================================================================
-- 0500 · Finanzas: medios de pago, cobros, caja, gastos, cuentas corrientes,
--        obligaciones, conciliación y cierres de período
-- =============================================================================
-- Tres conceptos separados desde el diseño:
--   * Medio de pago      → payment_methods   (efectivo, transferencia, tarjeta…)
--   * Modalidad/financ.  → financing_plans   (débito, 1 cuota, 3 cuotas…)
--   * Acreditación       → payment_lines.settlement_status (pendiente/acreditado…)
-- Fuentes de verdad (sin cálculos duplicados):
--   * Ingresos por medio      = payment_lines vigentes
--   * Efectivo físico en caja = cash_movements (libro inmutable, solo físico)
--   * Deuda de clientes       = account_entries (libro inmutable)

create table public.payment_methods (
  id                     uuid primary key default gen_random_uuid(),
  code                   text not null unique check (code ~ '^[a-z_]+$'),
  name                   text not null,
  kind                   text not null check (kind in ('efectivo', 'transferencia', 'tarjeta', 'cuenta_corriente', 'otro')),
  affects_physical_cash  boolean not null,
  requires_settlement    boolean not null default false,
  requires_reference     boolean not null default false,
  active                 boolean not null default true,
  sort                   smallint not null default 0,
  created_at             timestamptz not null default now(),
  constraint payment_methods_cash_rule check (
    (kind = 'efectivo' and affects_physical_cash) or (kind <> 'efectivo' and not affects_physical_cash)),
  constraint payment_methods_settlement_rule check (not (affects_physical_cash and requires_settlement))
);

-- surcharge_bps / settlement_days null = pendiente de definir.
create table public.financing_plans (
  id               uuid primary key default gen_random_uuid(),
  method_id        uuid not null references public.payment_methods (id),
  code             text not null check (code ~ '^[a-z0-9_]+$'),
  name             text not null,
  installments     smallint not null default 1 check (installments between 1 and 48),
  surcharge_bps    integer check (surcharge_bps between 0 and 10000),
  settlement_days  smallint check (settlement_days between 0 and 365),
  active           boolean not null default true,
  sort             smallint not null default 0,
  unique (method_id, code)
);

create table public.bank_accounts (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  bank_name    text,
  account_ref  text,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table public.customer_accounts (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  tax_id              text,
  phone               text,
  email               text,
  credit_limit_cents  bigint check (credit_limit_cents >= 0),
  notes               text,
  active              boolean not null default true,
  created_at          timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Cierres de período: un mes cerrado bloquea cualquier escritura monetaria.
-- -----------------------------------------------------------------------------
create table public.period_closures (
  id             uuid primary key default gen_random_uuid(),
  period_kind    text not null check (period_kind in ('semana', 'mes')),
  starts_on      date not null,
  ends_on        date not null check (ends_on >= starts_on),
  status         text not null default 'cerrado' check (status in ('cerrado', 'reabierto')),
  summary        jsonb not null,
  closed_by      uuid default auth.uid(),
  closed_at      timestamptz not null default now(),
  reopened_by    uuid,
  reopened_at    timestamptz,
  reopen_reason  text,
  unique (period_kind, starts_on)
);
create trigger period_closures_audit after insert or update on public.period_closures
  for each row execute function private.audit_row();

create function private.assert_period_open(p_date date)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.period_closures
             where period_kind = 'mes' and status = 'cerrado' and p_date between starts_on and ends_on) then
    perform private.fail('PERIODO_CERRADO', format('El período que incluye el %s está cerrado.', to_char(p_date, 'DD/MM/YYYY')));
  end if;
end $$;

create function private.guard_period_open()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_period_open(new.business_date);
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Cobros
-- -----------------------------------------------------------------------------
create table public.payments (
  id                   uuid primary key default gen_random_uuid(),
  number               bigint generated always as identity unique,
  origin               text not null check (origin in ('verificacion', 'cuenta_corriente', 'otro')),
  inspection_id        uuid references public.inspections (id),
  customer_account_id  uuid references public.customer_accounts (id),
  business_date        date not null default private.business_date(),
  total_cents          bigint not null check (total_cents > 0),
  status               text not null default 'vigente' check (status in ('vigente', 'anulado')),
  idempotency_key      uuid unique,
  created_by           uuid not null default auth.uid(),
  created_at           timestamptz not null default now(),
  annulled_by          uuid,
  annulled_at          timestamptz,
  annul_reason         text,
  constraint payments_origin_refs check (
    (origin = 'verificacion' and inspection_id is not null) or
    (origin = 'cuenta_corriente' and customer_account_id is not null) or origin = 'otro')
);
create unique index payments_one_per_inspection on public.payments (inspection_id) where status = 'vigente' and origin = 'verificacion';
create index payments_date_idx on public.payments (business_date desc);
create trigger payments_period before insert on public.payments
  for each row execute function private.guard_period_open();

create table public.payment_lines (
  id                      uuid primary key default gen_random_uuid(),
  payment_id              uuid not null references public.payments (id),
  method_id               uuid not null references public.payment_methods (id),
  plan_id                 uuid references public.financing_plans (id),
  customer_account_id     uuid references public.customer_accounts (id),
  amount_cents            bigint not null check (amount_cents > 0),
  surcharge_cents         bigint not null default 0 check (surcharge_cents >= 0),
  reference               text,
  receipt_path            text,
  settlement_status       text not null check (settlement_status in ('no_aplica', 'pendiente', 'acreditado', 'rechazado')),
  expected_settlement_on  date,
  settled_on              date,
  settled_by              uuid,
  bank_account_id         uuid references public.bank_accounts (id),
  status                  text not null default 'vigente' check (status in ('vigente', 'reemplazada', 'anulada')),
  replaced_by_line_id     uuid references public.payment_lines (id),
  business_date           date not null,
  created_by              uuid not null default auth.uid(),
  created_at              timestamptz not null default now(),
  constraint payment_lines_replaced check ((status = 'reemplazada') = (replaced_by_line_id is not null))
);
create index payment_lines_payment_idx on public.payment_lines (payment_id);
create index payment_lines_date_idx on public.payment_lines (business_date, method_id) where status = 'vigente';
create index payment_lines_settlement_idx on public.payment_lines (settlement_status, expected_settlement_on)
  where status = 'vigente' and settlement_status = 'pendiente';
create trigger payment_lines_audit after insert or update on public.payment_lines
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- Caja física: cajas, sesiones diarias y libro de movimientos inmutable.
-- -----------------------------------------------------------------------------
create table public.cash_boxes (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[a-z_]+$'),
  name        text not null,
  kind        text not null check (kind in ('principal', 'caja_chica')),
  active      boolean not null default true
);

create table public.cash_sessions (
  id                uuid primary key default gen_random_uuid(),
  box_id            uuid not null references public.cash_boxes (id),
  business_date     date not null,
  status            text not null default 'abierta' check (status in ('abierta', 'cerrada')),
  opening_cents     bigint not null,
  opening_source    text not null check (opening_source in ('arrastre', 'manual', 'inicial')),
  opened_by         uuid default auth.uid(),
  opened_at         timestamptz not null default now(),
  expected_cents    bigint,
  counted_cents     bigint,
  difference_cents  bigint,
  closed_by         uuid,
  closed_at         timestamptz,
  notes             text,
  unique (box_id, business_date),
  constraint cash_sessions_closed_fields check ((status = 'cerrada') = (closed_at is not null and counted_cents is not null))
);
create trigger cash_sessions_audit after insert or update on public.cash_sessions
  for each row execute function private.audit_row();

create table public.cash_movements (
  id               uuid primary key default gen_random_uuid(),
  number           bigint generated always as identity unique,
  box_id           uuid not null references public.cash_boxes (id),
  session_id       uuid not null references public.cash_sessions (id),
  business_date    date not null,
  kind             text not null check (kind in ('cobro', 'gasto', 'deposito_bancario', 'entrega_jefe',
                                                  'transferencia_entre_cajas', 'ingreso_extra', 'egreso_extra',
                                                  'ajuste', 'reverso')),
  amount_cents     bigint not null check (amount_cents <> 0),
  payment_line_id  uuid references public.payment_lines (id),
  expense_id       uuid,
  bank_account_id  uuid references public.bank_accounts (id),
  reverses_id      uuid unique references public.cash_movements (id),
  description      text,
  created_by       uuid not null default auth.uid(),
  created_at       timestamptz not null default now(),
  constraint cash_movements_deposit_bank check (kind <> 'deposito_bancario' or bank_account_id is not null),
  constraint cash_movements_reverse_ref check ((kind = 'reverso') = (reverses_id is not null))
);
create index cash_movements_session_idx on public.cash_movements (session_id);
create index cash_movements_date_idx on public.cash_movements (box_id, business_date);
create trigger cash_movements_immutable before update or delete on public.cash_movements
  for each row execute function private.forbid_mutation();
create trigger cash_movements_period before insert on public.cash_movements
  for each row execute function private.guard_period_open();

-- Entregas de efectivo al jefe (rendición con confirmación de recepción).
create table public.cash_handovers (
  id            uuid primary key default gen_random_uuid(),
  movement_id   uuid not null unique references public.cash_movements (id),
  delivered_by  uuid not null default auth.uid(),
  received_by   uuid references public.profiles (id),
  status        text not null default 'pendiente' check (status in ('pendiente', 'confirmada', 'observada')),
  confirmed_at  timestamptz,
  notes         text,
  created_at    timestamptz not null default now()
);
create trigger cash_handovers_audit after insert or update on public.cash_handovers
  for each row execute function private.audit_row();

-- Extractos bancarios importados para conciliar acreditaciones.
create table public.bank_statement_entries (
  id               uuid primary key default gen_random_uuid(),
  bank_account_id  uuid not null references public.bank_accounts (id),
  posted_on        date not null,
  amount_cents     bigint not null,
  description      text,
  external_ref     text,
  matched_line_id  uuid references public.payment_lines (id),
  matched_by       uuid,
  matched_at       timestamptz,
  imported_at      timestamptz not null default now(),
  unique (bank_account_id, external_ref)
);

-- -----------------------------------------------------------------------------
-- Gastos. affects_profit distingue egreso físico de gasto que afecta utilidad
-- (ej.: compra de insumos documentales puede configurarse distinta).
-- -----------------------------------------------------------------------------
create table public.expense_categories (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code ~ '^[a-z_]+$'),
  name            text not null,
  affects_profit  boolean not null default true,
  active          boolean not null default true,
  sort            smallint not null default 0
);

create table public.expenses (
  id                 uuid primary key default gen_random_uuid(),
  number             bigint generated always as identity unique,
  business_date      date not null,
  category_id        uuid not null references public.expense_categories (id),
  amount_cents       bigint not null check (amount_cents > 0),
  description        text not null,
  payment_method_id  uuid not null references public.payment_methods (id),
  box_id             uuid references public.cash_boxes (id),
  source             text not null default 'manual' check (source in ('manual', 'sueldos', 'obligacion')),
  source_id          uuid,
  receipt_path       text,
  status             text not null default 'vigente' check (status in ('vigente', 'anulado')),
  created_by         uuid not null default auth.uid(),
  created_at         timestamptz not null default now(),
  annulled_by        uuid,
  annulled_at        timestamptz,
  annul_reason       text
);
create index expenses_date_idx on public.expenses (business_date desc);
create trigger expenses_period before insert on public.expenses
  for each row execute function private.guard_period_open();
create trigger expenses_audit after insert or update on public.expenses
  for each row execute function private.audit_row();

alter table public.cash_movements
  add constraint cash_movements_expense_fk foreign key (expense_id) references public.expenses (id);

-- Libro de cuentas corrientes (cargo +, pago −). Inmutable.
create table public.account_entries (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.customer_accounts (id),
  business_date  date not null,
  kind           text not null check (kind in ('cargo', 'pago', 'ajuste', 'reverso')),
  amount_cents   bigint not null check (amount_cents <> 0),
  inspection_id  uuid references public.inspections (id),
  payment_id     uuid references public.payments (id),
  payment_line_id uuid references public.payment_lines (id),
  reverses_id    uuid unique references public.account_entries (id),
  description    text,
  created_by     uuid not null default auth.uid(),
  created_at     timestamptz not null default now()
);
create index account_entries_account_idx on public.account_entries (account_id, business_date desc);
create trigger account_entries_immutable before update or delete on public.account_entries
  for each row execute function private.forbid_mutation();
create trigger account_entries_period before insert on public.account_entries
  for each row execute function private.guard_period_open();

-- Pagos y vencimientos de la planta (impuestos, servicios, proveedores).
create table public.payment_obligations (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  category_id      uuid references public.expense_categories (id),
  amount_cents     bigint check (amount_cents > 0),
  due_on           date not null,
  status           text not null default 'pendiente' check (status in ('pendiente', 'pagada', 'cancelada')),
  paid_expense_id  uuid references public.expenses (id),
  notes            text,
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now()
);
create index payment_obligations_due_idx on public.payment_obligations (due_on) where status = 'pendiente';

-- -----------------------------------------------------------------------------
-- Helpers de caja
-- -----------------------------------------------------------------------------
-- Saldo esperado de una sesión = apertura + movimientos.
create function private.session_expected(p_session_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select s.opening_cents + coalesce((select sum(m.amount_cents) from public.cash_movements m where m.session_id = s.id), 0)
  from public.cash_sessions s where s.id = p_session_id
$$;

-- Devuelve la sesión abierta de hoy; si no existe la abre con arrastre del
-- saldo anterior (contado si se cerró; esperado si quedó abierta).
create function private.ensure_cash_session(p_box_code text, p_date date)
returns public.cash_sessions language plpgsql security definer set search_path = '' as $$
declare
  v_box public.cash_boxes;
  v_session public.cash_sessions;
  v_prev public.cash_sessions;
  v_opening bigint := 0;
  v_source text := 'inicial';
begin
  select * into v_box from public.cash_boxes where code = p_box_code and active;
  if not found then
    perform private.fail('CAJA_NO_CONFIGURADA', format('No existe la caja "%s".', p_box_code));
  end if;

  select * into v_session from public.cash_sessions where box_id = v_box.id and business_date = p_date for update;
  if found then
    if v_session.status = 'cerrada' then
      perform private.fail('CAJA_CERRADA', 'La caja del día ya fue cerrada. Pedí a un responsable que la reabra.');
    end if;
    return v_session;
  end if;

  select * into v_prev from public.cash_sessions
   where box_id = v_box.id and business_date < p_date order by business_date desc limit 1;
  if found then
    v_opening := coalesce(v_prev.counted_cents, private.session_expected(v_prev.id));
    v_source := 'arrastre';
  end if;

  insert into public.cash_sessions (box_id, business_date, opening_cents, opening_source)
  values (v_box.id, p_date, v_opening, v_source)
  on conflict (box_id, business_date) do nothing
  returning * into v_session;

  if v_session.id is null then  -- creada en paralelo por otra transacción
    select * into v_session from public.cash_sessions where box_id = v_box.id and business_date = p_date;
  end if;
  return v_session;
end $$;

create function private.add_cash_movement(
  p_box_code text, p_kind text, p_amount bigint, p_description text,
  p_payment_line uuid default null, p_expense uuid default null,
  p_bank_account uuid default null, p_reverses uuid default null)
returns public.cash_movements language plpgsql security definer set search_path = '' as $$
declare
  v_date date := private.business_date();
  v_session public.cash_sessions := private.ensure_cash_session(p_box_code, v_date);
  v_mov public.cash_movements;
begin
  insert into public.cash_movements (box_id, session_id, business_date, kind, amount_cents, description,
                                     payment_line_id, expense_id, bank_account_id, reverses_id)
  values (v_session.box_id, v_session.id, v_date, p_kind, p_amount, p_description,
          p_payment_line, p_expense, p_bank_account, p_reverses)
  returning * into v_mov;
  return v_mov;
end $$;
