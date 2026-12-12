-- =============================================================================
-- 0300 · Planta (líneas y puestos), categorías, tarifas, defectos,
--        titulares y vehículos
-- =============================================================================

create table public.inspection_lines (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  active      boolean not null default true,
  sort        smallint not null default 0,
  created_at  timestamptz not null default now()
);

create table public.workstations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  kind        text not null default 'general' check (kind in ('recepcion', 'inspeccion', 'cobro', 'general')),
  line_id     uuid references public.inspection_lines (id),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- validity_months null = vigencia pendiente de definir por la planta.
create table public.vehicle_categories (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[A-Z0-9_]+$'),
  name             text not null,
  description      text,
  validity_months  smallint check (validity_months between 1 and 120),
  active           boolean not null default true,
  sort             smallint not null default 0,
  created_at       timestamptz not null default now()
);

-- Tarifas versionadas: nunca se editan; un cambio de precio es una fila nueva
-- con otra fecha de vigencia. Las verificaciones guardan su importe (snapshot).
create table public.tariffs (
  id            uuid primary key default gen_random_uuid(),
  category_id   uuid not null references public.vehicle_categories (id),
  concept       text not null check (concept in ('inspeccion', 'reinspeccion')),
  amount_cents  bigint not null check (amount_cents >= 0),
  valid_from    date not null,
  notes         text,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  unique (category_id, concept, valid_from)
);
create index tariffs_lookup_idx on public.tariffs (category_id, concept, valid_from desc);

create trigger tariffs_immutable before update on public.tariffs
  for each row execute function private.forbid_mutation();
create trigger tariffs_audit after insert or delete on public.tariffs
  for each row execute function private.audit_row();
create trigger vehicle_categories_audit after insert or update or delete on public.vehicle_categories
  for each row execute function private.audit_row();

create function private.current_tariff(p_category uuid, p_concept text, p_on date)
returns public.tariffs language sql stable security definer set search_path = '' as $$
  select t.* from public.tariffs t
  where t.category_id = p_category and t.concept = p_concept and t.valid_from <= p_on
  order by t.valid_from desc limit 1
$$;

create table public.defect_catalog (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,
  description  text not null,
  group_name   text,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Titulares y vehículos
-- -----------------------------------------------------------------------------
create function private.normalize_plate(p text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create table public.persons (
  id                 uuid primary key default gen_random_uuid(),
  doc_type           text not null default 'DNI' check (doc_type in ('DNI', 'CUIT', 'CUIL', 'PASAPORTE', 'OTRO')),
  doc_number         text not null check (doc_number ~ '^[A-Za-z0-9]{4,20}$'),
  full_name          text not null check (length(btrim(full_name)) >= 2),
  phone              text check (phone is null or phone ~ '^\+?[0-9]{8,15}$'),
  email              text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address            text,
  city               text,
  preferred_channel  text not null default 'ninguno' check (preferred_channel in ('whatsapp', 'email', 'ninguno')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (doc_type, doc_number)
);
create index persons_name_idx on public.persons (lower(full_name));

create table public.vehicles (
  id               uuid primary key default gen_random_uuid(),
  plate            text not null unique check (plate = private.normalize_plate(plate) and length(plate) between 5 and 10),
  brand            text,
  model            text,
  year             smallint check (year between 1900 and 2100),
  chassis_number   text,
  engine_number    text,
  category_id      uuid references public.vehicle_categories (id),
  owner_person_id  uuid references public.persons (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index vehicles_owner_idx on public.vehicles (owner_person_id);

create trigger persons_touch before update on public.persons
  for each row execute function private.touch_updated_at();
create trigger vehicles_touch before update on public.vehicles
  for each row execute function private.touch_updated_at();
