-- =============================================================================
-- 2000 · Empleados: legajo, vínculo con usuario, baja y reingreso
-- =============================================================================
-- El sueldo base está en la misma tabla pero requiere sueldos.ver: ninguna de
-- estas funciones lo devuelve ni lo modifica.
alter table public.employees
  add column ended_on   date,
  add column end_reason text,
  add constraint employees_ended check ((active and ended_on is null and end_reason is null) or (not active and ended_on is not null)),
  add constraint employees_dates check (ended_on is null or hired_on is null or ended_on >= hired_on);
create unique index employees_doc_idx on public.employees (doc_number) where doc_number is not null;

create function public.employees_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('empleados.ver');
  return jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'full_name', e.full_name, 'doc_number', e.doc_number, 'position', e.position, 'phone', e.phone,
               'hired_on', e.hired_on, 'notes', e.notes, 'active', e.active, 'ended_on', e.ended_on, 'end_reason', e.end_reason,
               'profile_id', e.profile_id, 'user_name', pr.full_name, 'user_role', r.name, 'user_active', pr.active)
               order by e.active desc, lower(e.full_name))
      from public.employees e
      left join public.profiles pr on pr.id = e.profile_id
      left join public.roles r on r.code = pr.role_code), '[]'::jsonb),
    'positions', coalesce((select jsonb_agg(distinct position) from public.employees where position is not null), '[]'::jsonb),
    -- Usuarios que todavía se pueden vincular.
    'free_users', case when private.has_permission('empleados.gestionar') then coalesce((
      select jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.full_name, 'role', r.name) order by pr.full_name)
      from public.profiles pr join public.roles r on r.code = pr.role_code
      where pr.active and not exists (select 1 from public.employees e where e.profile_id = pr.id)), '[]'::jsonb) else '[]'::jsonb end);
end $$;

create function public.employee_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('empleados.gestionar');
  v_id      uuid := private.opt_uuid(p, 'id');
  v_name    text := private.req_text(p, 'full_name');
  v_doc     text := nullif(regexp_replace(coalesce(p ->> 'doc_number', ''), '[.\s-]', '', 'g'), '');
  v_phone   text := nullif(regexp_replace(coalesce(p ->> 'phone', ''), '[().\s-]', '', 'g'), '');
  v_hired   date := private.opt_text(p, 'hired_on')::date;
  v_profile uuid := private.opt_uuid(p, 'profile_id');
  v_old     public.employees;
begin
  if v_doc !~ '^[0-9]{7,8}$' then
    perform private.fail('PARAMETRO_INVALIDO', 'El DNI tiene que tener 7 u 8 números.');
  end if;
  if v_phone !~ '^\+?[0-9]{8,15}$' then
    perform private.fail('PARAMETRO_INVALIDO', 'El teléfono no es válido. Incluí el código de área.');
  end if;
  if v_id is not null then
    select * into v_old from public.employees where id = v_id for update;
    if not found then
      perform private.fail('NO_ENCONTRADO', 'El empleado no existe.');
    end if;
    if v_old.ended_on < v_hired then
      perform private.fail('PARAMETRO_INVALIDO', 'La fecha de ingreso no puede ser posterior a la baja.');
    end if;
  end if;
  if exists (select 1 from public.employees where doc_number = v_doc and id is distinct from v_id) then
    perform private.fail('DUPLICADO', 'Ya hay un empleado con ese DNI. Si volvió a trabajar, buscalo entre las bajas y reingresalo.');
  end if;
  if v_profile is not null and v_profile is distinct from v_old.profile_id then
    if not exists (select 1 from public.profiles where id = v_profile and active) then
      perform private.fail('PARAMETRO_INVALIDO', 'El usuario elegido no existe o está inactivo.');
    end if;
    if exists (select 1 from public.employees where profile_id = v_profile) then
      perform private.fail('DUPLICADO', 'Ese usuario ya está vinculado a otro empleado.');
    end if;
  end if;

  if v_id is null then
    insert into public.employees (full_name, doc_number, position, phone, hired_on, profile_id, notes)
    values (v_name, v_doc, private.opt_text(p, 'position'), v_phone, v_hired, v_profile, private.opt_text(p, 'notes'))
    returning id into v_id;
  else
    update public.employees
       set full_name = v_name, doc_number = v_doc, position = private.opt_text(p, 'position'), phone = v_phone,
           hired_on = v_hired, profile_id = v_profile, notes = private.opt_text(p, 'notes')
     where id = v_id;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- La baja conserva la ficha, su asistencia y sus pagos. No toca el acceso al
-- sistema (requiere usuarios.gestionar): la pantalla avisa si sigue activo.
create function public.employee_end(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('empleados.gestionar');
  v_date  date := private.req_text(p, 'ended_on')::date;
  v_row   public.employees;
begin
  select * into v_row from public.employees where id = private.req_uuid(p, 'id') for update;
  if not found or not v_row.active then
    perform private.fail('ESTADO_INVALIDO', 'El empleado no existe o ya está dado de baja.');
  end if;
  if v_date > private.business_date() then
    perform private.fail('PARAMETRO_INVALIDO', 'La fecha de baja no puede ser futura.');
  end if;
  if v_date < v_row.hired_on then
    perform private.fail('PARAMETRO_INVALIDO', 'La fecha de baja no puede ser anterior al ingreso.');
  end if;
  update public.employees set active = false, ended_on = v_date, end_reason = private.opt_text(p, 'reason') where id = v_row.id;
  return jsonb_build_object('id', v_row.id);
end $$;

-- Reingreso: vuelve a la lista con la nueva fecha. El período anterior queda en la auditoría.
create function public.employee_rehire(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.require_permission('empleados.gestionar');
  v_date  date := private.req_text(p, 'hired_on')::date;
  v_row   public.employees;
begin
  select * into v_row from public.employees where id = private.req_uuid(p, 'id') for update;
  if not found or v_row.active then
    perform private.fail('ESTADO_INVALIDO', 'El empleado no existe o no está dado de baja.');
  end if;
  if v_date < v_row.ended_on then
    perform private.fail('PARAMETRO_INVALIDO', 'El reingreso no puede ser anterior a la baja.');
  end if;
  update public.employees set active = true, hired_on = v_date, ended_on = null, end_reason = null where id = v_row.id;
  return jsonb_build_object('id', v_row.id);
end $$;

revoke execute on function public.employees_list(jsonb), public.employee_save(jsonb), public.employee_end(jsonb), public.employee_rehire(jsonb)
  from public, anon;
grant execute on function public.employees_list(jsonb), public.employee_save(jsonb), public.employee_end(jsonb), public.employee_rehire(jsonb)
  to authenticated;
