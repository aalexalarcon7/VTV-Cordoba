-- =============================================================================
-- 0900 · Seguridad: RLS en todas las tablas, privilegios mínimos.
-- =============================================================================
-- Modelo: el rol `authenticated` NO tiene permisos de escritura sobre ninguna
-- tabla. Toda escritura pasa por RPC SECURITY DEFINER que valida permisos y
-- reglas. La lectura directa solo se habilita para catálogos; los datos
-- operativos y financieros se leen mediante RPC (paginadas y filtradas).

-- 1) Sin acceso por defecto.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema private revoke execute on functions from public, anon;

-- 2) RLS activo en todas las tablas del esquema public.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    -- Sin FORCE: las RPC SECURITY DEFINER (dueño de las tablas) operan sin RLS
    -- porque validan permisos explícitamente.
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- 3) Catálogos legibles por personal activo.
do $$
declare t text;
begin
  foreach t in array array['roles', 'permissions', 'role_permissions', 'app_settings', 'inspection_lines',
                           'workstations', 'vehicle_categories', 'tariffs', 'defect_catalog', 'payment_methods',
                           'financing_plans', 'cash_boxes', 'document_kinds', 'document_rules',
                           'expense_categories', 'reminder_rules'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_active_staff()))',
                   t || '_staff_read', t);
  end loop;
end $$;

-- 4) Perfiles: el propio o quien administra usuarios.
grant select on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.has_permission('usuarios.gestionar')));

-- 5) Auditoría: solo lectura para quien tiene permiso.
grant select on public.audit_log to authenticated;
create policy audit_log_read on public.audit_log for select to authenticated
  using ((select private.has_permission('auditoria.ver')));

-- 6) RPC públicas ejecutables por usuarios autenticados (cada una valida
--    permisos internamente). Los helpers de `private` no son ejecutables
--    salvo los que usan las políticas.
grant execute on all functions in schema public to authenticated;
grant execute on function private.is_active_staff(), private.has_permission(text) to authenticated;
