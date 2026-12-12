-- =============================================================================
-- 0600 · Personal (empleados, asistencia, sueldos) y comunicaciones
-- =============================================================================

create table public.employees (
  id                 uuid primary key default gen_random_uuid(),
  profile_id         uuid unique references public.profiles (id),
  full_name          text not null,
  doc_number         text,
  position           text,
  phone              text,
  hired_on           date,
  base_salary_cents  bigint check (base_salary_cents >= 0),
  active             boolean not null default true,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger employees_touch before update on public.employees
  for each row execute function private.touch_updated_at();
create trigger employees_audit after insert or update on public.employees
  for each row execute function private.audit_row();

create table public.attendance_records (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references public.employees (id),
  work_date    date not null,
  status       text not null check (status in ('presente', 'ausente', 'tarde', 'licencia', 'franco')),
  check_in     timestamptz,
  check_out    timestamptz,
  notes        text,
  recorded_by  uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (employee_id, work_date),
  constraint attendance_times check (check_out is null or check_in is null or check_out > check_in)
);
create index attendance_date_idx on public.attendance_records (work_date desc);
create trigger attendance_audit after insert or update on public.attendance_records
  for each row execute function private.audit_row();

-- Un pago de sueldo genera un gasto vinculado (source = 'sueldos').
create table public.salary_payments (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees (id),
  period_month  date not null check (extract(day from period_month) = 1),
  concept       text not null default 'sueldo' check (concept in ('sueldo', 'adelanto', 'aguinaldo', 'bono', 'otro')),
  amount_cents  bigint not null check (amount_cents > 0),
  paid_on       date not null,
  expense_id    uuid unique references public.expenses (id),
  status        text not null default 'vigente' check (status in ('vigente', 'anulado')),
  notes         text,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  annulled_by   uuid,
  annulled_at   timestamptz,
  annul_reason  text
);
create index salary_payments_idx on public.salary_payments (employee_id, period_month desc);
create trigger salary_payments_audit after insert or update on public.salary_payments
  for each row execute function private.audit_row();

-- =============================================================================
-- Comunicaciones (recordatorios de vencimiento). Infraestructura preparada,
-- sin proveedor conectado: nada se envía desde la base.
-- =============================================================================
create table public.contact_consents (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references public.persons (id),
  channel     text not null check (channel in ('whatsapp', 'email')),
  status      text not null check (status in ('otorgado', 'revocado')),
  source      text not null check (source in ('mostrador', 'formulario', 'mensaje', 'importacion')),
  evidence    text,
  recorded_by uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
-- El consentimiento vigente es el último registro por persona y canal.
create index contact_consents_idx on public.contact_consents (person_id, channel, created_at desc);
create trigger contact_consents_immutable before update or delete on public.contact_consents
  for each row execute function private.forbid_mutation();

create table public.reminder_rules (
  id             uuid primary key default gen_random_uuid(),
  channel        text not null default 'whatsapp' check (channel in ('whatsapp', 'email')),
  days_before    smallint not null check (days_before between 0 and 120),
  template_code  text,
  active         boolean not null default false,
  unique (channel, days_before)
);

create table public.reminder_queue (
  id                   uuid primary key default gen_random_uuid(),
  inspection_id        uuid not null references public.inspections (id),
  person_id            uuid not null references public.persons (id),
  rule_id              uuid not null references public.reminder_rules (id),
  channel              text not null,
  destination          text not null,
  scheduled_for        date not null,
  status               text not null default 'pendiente'
                         check (status in ('pendiente', 'procesando', 'enviado', 'entregado', 'leido', 'fallido', 'cancelado', 'omitido')),
  attempts             smallint not null default 0,
  last_error           text,
  provider             text,
  provider_message_id  text unique,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- Prevención de duplicados: un recordatorio por verificación y regla.
  unique (inspection_id, rule_id)
);
create index reminder_queue_due_idx on public.reminder_queue (scheduled_for) where status = 'pendiente';
create trigger reminder_queue_touch before update on public.reminder_queue
  for each row execute function private.touch_updated_at();

create table public.message_events (
  id           bigint generated always as identity primary key,
  queue_id     uuid references public.reminder_queue (id),
  status       text not null,
  payload      jsonb,
  occurred_at  timestamptz not null default now()
);
create index message_events_idx on public.message_events (queue_id, occurred_at);

create table public.opt_out_requests (
  id            uuid primary key default gen_random_uuid(),
  person_id     uuid references public.persons (id),
  destination   text not null,
  channel       text not null check (channel in ('whatsapp', 'email')),
  source        text not null check (source in ('mensaje', 'mostrador', 'otro')),
  processed_at  timestamptz,
  created_at    timestamptz not null default now()
);

create function private.has_consent(p_person uuid, p_channel text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select c.status = 'otorgado' from public.contact_consents c
                   where c.person_id = p_person and c.channel = p_channel
                   order by c.created_at desc limit 1), false)
$$;
