-- =============================================================================
-- 0400 · Verificaciones, defectos, adjuntos y documentación emitida
-- =============================================================================
-- Ciclo de vida:  en_inspeccion → pendiente_cobro → finalizada
--                       └──────────────┴──────────→ anulada
-- La transición a "finalizada" (cobro + documentos) es una única RPC atómica.

create table public.inspections (
  id                     uuid primary key default gen_random_uuid(),
  number                 bigint generated always as identity unique,
  kind                   text not null default 'inicial' check (kind in ('inicial', 'reinspeccion')),
  parent_inspection_id   uuid references public.inspections (id),
  vehicle_id             uuid not null references public.vehicles (id),
  owner_person_id        uuid references public.persons (id),
  vehicle_snapshot       jsonb not null,
  owner_snapshot         jsonb,
  category_id            uuid not null references public.vehicle_categories (id),
  tariff_id              uuid references public.tariffs (id),
  amount_cents           bigint not null check (amount_cents >= 0),
  line_id                uuid references public.inspection_lines (id),
  inspector_id           uuid references public.profiles (id),
  status                 text not null default 'en_inspeccion'
                           check (status in ('en_inspeccion', 'pendiente_cobro', 'finalizada', 'anulada')),
  result                 text check (result in ('aprobado', 'condicional', 'rechazado')),
  result_at              timestamptz,
  result_by              uuid references public.profiles (id),
  observations           text,
  valid_until            date,
  reinspection_deadline  date,
  business_date          date not null default private.business_date(),
  created_by             uuid not null default auth.uid() references public.profiles (id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  finalized_at           timestamptz,
  finalized_by           uuid references public.profiles (id),
  annulled_at            timestamptz,
  annulled_by            uuid references public.profiles (id),
  annul_reason           text,
  constraint inspections_result_required check (status in ('en_inspeccion', 'anulada') or result is not null),
  constraint inspections_reinspection_parent check ((kind = 'reinspeccion') = (parent_inspection_id is not null)),
  constraint inspections_annul_fields check ((status = 'anulada') = (annulled_at is not null and annul_reason is not null)),
  constraint inspections_finalized_fields check (status <> 'finalizada' or finalized_at is not null)
);

-- Un vehículo no puede tener dos verificaciones abiertas a la vez.
create unique index inspections_one_open_per_vehicle on public.inspections (vehicle_id)
  where status in ('en_inspeccion', 'pendiente_cobro');
-- Una verificación tiene a lo sumo una reinspección vigente.
create unique index inspections_one_reinspection on public.inspections (parent_inspection_id)
  where kind = 'reinspeccion' and status <> 'anulada';
create index inspections_date_idx on public.inspections (business_date desc, number desc);
create index inspections_vehicle_idx on public.inspections (vehicle_id, created_at desc);
create index inspections_creator_open_idx on public.inspections (created_by) where status in ('en_inspeccion', 'pendiente_cobro');
create index inspections_valid_until_idx on public.inspections (valid_until) where status = 'finalizada';
create index inspections_deadline_idx on public.inspections (reinspection_deadline)
  where status = 'finalizada' and result in ('condicional', 'rechazado');

create trigger inspections_touch before update on public.inspections
  for each row execute function private.touch_updated_at();

-- Historial de estados (trazabilidad de cada verificación).
create table public.inspection_events (
  id             bigint generated always as identity primary key,
  inspection_id  uuid not null references public.inspections (id),
  event          text not null,
  from_status    text,
  to_status      text,
  data           jsonb,
  actor_id       uuid,
  occurred_at    timestamptz not null default now()
);
create index inspection_events_idx on public.inspection_events (inspection_id, occurred_at);
create trigger inspection_events_immutable before update or delete on public.inspection_events
  for each row execute function private.forbid_mutation();

create function private.track_inspection_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.inspection_events (inspection_id, event, to_status, actor_id)
    values (new.id, 'creada', new.status, auth.uid());
  elsif new.status is distinct from old.status or new.result is distinct from old.result then
    insert into public.inspection_events (inspection_id, event, from_status, to_status, data, actor_id)
    values (new.id, case when new.status is distinct from old.status then 'cambio_estado' else 'cambio_resultado' end,
            old.status, new.status,
            jsonb_build_object('resultado_anterior', old.result, 'resultado', new.result), auth.uid());
  end if;
  return new;
end $$;

create trigger inspections_track after insert or update on public.inspections
  for each row execute function private.track_inspection_status();

create table public.inspection_defects (
  id                         uuid primary key default gen_random_uuid(),
  inspection_id              uuid not null references public.inspections (id),
  catalog_id                 uuid references public.defect_catalog (id),
  description                text not null,
  notes                      text,
  resolved_by_inspection_id  uuid references public.inspections (id),
  created_at                 timestamptz not null default now()
);
create index inspection_defects_idx on public.inspection_defects (inspection_id);

create table public.inspection_attachments (
  id             uuid primary key default gen_random_uuid(),
  inspection_id  uuid not null references public.inspections (id),
  kind           text not null check (kind in ('foto', 'documento')),
  storage_path   text not null unique,
  file_name      text,
  mime_type      text,
  size_bytes     integer check (size_bytes > 0),
  uploaded_by    uuid default auth.uid(),
  created_at     timestamptz not null default now()
);
create index inspection_attachments_idx on public.inspection_attachments (inspection_id);

-- =============================================================================
-- Documentación propia de la planta (obleas, formularios, otros).
-- Formatos configurables (plantillas versionadas en JSON), series con
-- numeración controlada y documentos emitidos con snapshot de datos.
-- =============================================================================
create table public.document_kinds (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[a-z_]+$'),
  name        text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- layout: { "page": {"width_mm","height_mm","margin_mm"}, "elements": [...] }
create table public.document_templates (
  id          uuid primary key default gen_random_uuid(),
  kind_id     uuid not null references public.document_kinds (id),
  version     integer not null check (version > 0),
  name        text not null,
  layout      jsonb not null,
  status      text not null default 'borrador' check (status in ('borrador', 'activa', 'archivada')),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (kind_id, version)
);
create unique index document_templates_one_active on public.document_templates (kind_id) where status = 'activa';
create trigger document_templates_audit after insert or update on public.document_templates
  for each row execute function private.audit_row();

-- Serie = rango de numeración (un lote). Solo una serie activa por tipo.
create table public.document_series (
  id           uuid primary key default gen_random_uuid(),
  kind_id      uuid not null references public.document_kinds (id),
  code         text not null,
  prefix       text not null default '',
  pad_length   smallint not null default 8 check (pad_length between 1 and 12),
  range_start  bigint not null check (range_start > 0),
  range_end    bigint check (range_end is null or range_end >= range_start),
  next_number  bigint not null,
  active       boolean not null default true,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (kind_id, code),
  constraint document_series_next_in_range check (next_number >= range_start and (range_end is null or next_number <= range_end + 1))
);
create unique index document_series_one_active on public.document_series (kind_id) where active;
create trigger document_series_audit after insert or update on public.document_series
  for each row execute function private.audit_row();

-- Qué documentos corresponden a cada resultado (configurable).
create table public.document_rules (
  result   text not null check (result in ('aprobado', 'condicional', 'rechazado')),
  kind_id  uuid not null references public.document_kinds (id),
  primary key (result, kind_id)
);

create table public.issued_documents (
  id             uuid primary key default gen_random_uuid(),
  kind_id        uuid not null references public.document_kinds (id),
  series_id      uuid not null references public.document_series (id),
  number         bigint not null,
  full_number    text not null,
  inspection_id  uuid references public.inspections (id),
  template_id    uuid references public.document_templates (id),
  data_snapshot  jsonb not null,
  status         text not null default 'emitido' check (status in ('emitido', 'anulado')),
  print_count    integer not null default 0 check (print_count >= 0),
  issued_by      uuid default auth.uid(),
  issued_at      timestamptz not null default now(),
  annulled_by    uuid,
  annulled_at    timestamptz,
  annul_reason   text,
  unique (series_id, number),
  constraint issued_documents_annul_fields check ((status = 'anulado') = (annulled_at is not null and annul_reason is not null))
);
-- Una verificación no puede tener dos documentos vigentes del mismo tipo.
create unique index issued_documents_one_per_kind on public.issued_documents (inspection_id, kind_id)
  where status = 'emitido' and inspection_id is not null;
create index issued_documents_issued_idx on public.issued_documents (issued_at desc);

create table public.document_events (
  id           bigint generated always as identity primary key,
  document_id  uuid not null references public.issued_documents (id),
  event        text not null check (event in ('emision', 'impresion', 'reimpresion', 'anulacion')),
  reason       text,
  actor_id     uuid default auth.uid(),
  occurred_at  timestamptz not null default now()
);
create index document_events_idx on public.document_events (document_id, occurred_at);
create trigger document_events_immutable before update or delete on public.document_events
  for each row execute function private.forbid_mutation();

-- Asigna el siguiente número de la serie activa con bloqueo de fila:
-- dos cobros simultáneos nunca obtienen el mismo número.
create function private.issue_document(p_kind_id uuid, p_inspection_id uuid, p_snapshot jsonb)
returns public.issued_documents language plpgsql security definer set search_path = '' as $$
declare
  v_series public.document_series;
  v_template uuid;
  v_doc public.issued_documents;
begin
  select * into v_series from public.document_series
   where kind_id = p_kind_id and active for update;
  if not found then
    perform private.fail('DOCUMENTO_SIN_SERIE', 'No hay una serie de numeración activa para este tipo de documento.');
  end if;
  if v_series.range_end is not null and v_series.next_number > v_series.range_end then
    perform private.fail('DOCUMENTO_SIN_NUMEROS', 'La serie activa no tiene números disponibles. Cargá un nuevo lote.');
  end if;

  select id into v_template from public.document_templates where kind_id = p_kind_id and status = 'activa';

  insert into public.issued_documents (kind_id, series_id, number, full_number, inspection_id, template_id, data_snapshot)
  values (p_kind_id, v_series.id, v_series.next_number,
          v_series.prefix || lpad(v_series.next_number::text, v_series.pad_length, '0'),
          p_inspection_id, v_template, p_snapshot)
  returning * into v_doc;

  update public.document_series set next_number = next_number + 1 where id = v_series.id;
  insert into public.document_events (document_id, event) values (v_doc.id, 'emision');
  return v_doc;
end $$;
