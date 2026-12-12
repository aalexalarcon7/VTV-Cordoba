-- Alta del primer usuario Jefe (ejecutar UNA vez en el SQL Editor del proyecto Supabase).
-- 1. Crear antes el usuario en Authentication → Users → Add user (con "Auto Confirm User").
-- 2. Reemplazar el correo y el nombre de abajo y ejecutar.
-- No se ejecuta automáticamente: no es una migración.

do $$
declare
  v_email text := 'CORREO_DEL_JEFE@ejemplo.com';   -- ← reemplazar
  v_name  text := 'Nombre Apellido';                -- ← reemplazar
  v_id    uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(v_email);
  if v_id is null then
    raise exception 'No existe un usuario con el correo %. Crealo primero en Authentication → Users.', v_email;
  end if;

  -- El rol también queda en app_metadata (solo editable con credencial de servicio).
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'jefe')
   where id = v_id;

  insert into public.profiles (id, full_name, email, role_code, active)
  values (v_id, v_name, v_email, 'jefe', true)
  on conflict (id) do update set full_name = excluded.full_name, role_code = 'jefe', active = true;

  raise notice 'Listo: % es Jefe activo.', v_email;
end $$;
