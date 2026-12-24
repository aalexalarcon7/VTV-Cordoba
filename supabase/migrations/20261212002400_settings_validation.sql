-- =============================================================================
-- 2400 · Parámetros de la planta: cada uno se valida antes de guardarse
--   Un dato incompleto se puede guardar, pero sigue figurando como pendiente.
-- =============================================================================

-- Entero dentro de un rango, o null si no está definido.
create function private.setting_int(p_value jsonb, p_min integer, p_max integer, p_message text)
returns integer language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or p_value = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric)
     or (p_value #>> '{}')::numeric not between p_min and p_max then
    perform private.fail('VALOR_INVALIDO', p_message);
  end if;
  return (p_value #>> '{}')::numeric::integer;
end $$;

-- CUIT con su dígito verificador, en formato 00-00000000-0.
create function private.normalize_cuit(p_value text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_digits text := regexp_replace(coalesce(p_value, ''), '[\s.-]', '', 'g');
  v_weights integer[] := array[5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  v_sum integer := 0;
begin
  if v_digits = '' then
    return null;
  end if;
  if v_digits !~ '^[0-9]{11}$' then
    perform private.fail('VALOR_INVALIDO', 'El CUIT debe tener 11 números.');
  end if;
  for i in 1..10 loop
    v_sum := v_sum + substr(v_digits, i, 1)::integer * v_weights[i];
  end loop;
  if (11 - v_sum % 11) % 11 <> substr(v_digits, 11, 1)::integer then
    perform private.fail('VALOR_INVALIDO', 'El CUIT no es válido: revisá los números.');
  end if;
  return substr(v_digits, 1, 2) || '-' || substr(v_digits, 3, 8) || '-' || substr(v_digits, 11, 1);
end $$;

create or replace function public.settings_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor   uuid := private.require_permission('configuracion.gestionar');
  v_key     text := private.req_text(p, 'key');
  v_in      jsonb := p -> 'value';
  v_value   jsonb;
  v_pending boolean := false;
  v_row     public.app_settings;
begin
  if v_in is null then
    perform private.fail('PARAMETRO_REQUERIDO', 'Falta el valor.');
  end if;
  if not exists (select 1 from public.app_settings where key = v_key) then
    perform private.fail('NO_ENCONTRADO', 'Parámetro inexistente.');
  end if;

  case
    when v_key = 'planta.datos' then
      if jsonb_typeof(v_in) <> 'object' then
        perform private.fail('VALOR_INVALIDO', 'Los datos de la planta no son válidos.');
      end if;
      if greatest(length(v_in ->> 'nombre'), length(v_in ->> 'direccion'), length(v_in ->> 'telefono')) > 160 then
        perform private.fail('VALOR_INVALIDO', 'Los datos de la planta no pueden superar los 160 caracteres.');
      end if;
      v_value := jsonb_build_object('nombre', private.opt_text(v_in, 'nombre'), 'direccion', private.opt_text(v_in, 'direccion'),
                                    'cuit', private.normalize_cuit(v_in ->> 'cuit'), 'telefono', private.opt_text(v_in, 'telefono'));
      v_pending := v_value ->> 'nombre' is null or v_value ->> 'direccion' is null or v_value ->> 'cuit' is null;

    when v_key in ('reinspeccion.condicional', 'reinspeccion.rechazado') then
      if jsonb_typeof(v_in) <> 'object' or coalesce(jsonb_typeof(v_in -> 'cobra'), 'null') not in ('boolean', 'null') then
        perform private.fail('VALOR_INVALIDO', 'Indicá si la reinspección se cobra o no.');
      end if;
      v_value := jsonb_build_object(
        'plazo_dias', private.setting_int(v_in -> 'plazo_dias', 1, 365, 'El plazo de reinspección debe estar entre 1 y 365 días.'),
        'cobra', (v_in ->> 'cobra')::boolean);
      v_pending := v_value ->> 'plazo_dias' is null or v_value ->> 'cobra' is null;

    when v_key = 'cuentas.plazo_pago_dias' then
      v_value := coalesce(to_jsonb(private.setting_int(v_in, 0, 3650, 'El plazo de pago debe estar entre 0 y 3650 días.')), 'null'::jsonb);
      v_pending := v_value = 'null'::jsonb;

    when v_key = 'obligaciones.anticipacion_dias' then
      v_value := to_jsonb(private.setting_int(v_in, 0, 365, 'La anticipación debe estar entre 0 y 365 días.'));

    when v_key = 'documentos.alerta_stock_minimo' then
      v_value := to_jsonb(private.setting_int(v_in, 0, 100000, 'El aviso de stock debe estar entre 0 y 100000.'));

    else
      perform private.fail('NO_EDITABLE', 'Este parámetro no se edita desde acá.');
  end case;
  if v_value is null then
    perform private.fail('PARAMETRO_REQUERIDO', 'Completá el valor.');
  end if;

  update public.app_settings set value = v_value, is_pending = v_pending, updated_by = v_actor
   where key = v_key returning * into v_row;
  return to_jsonb(v_row);
end $$;

revoke execute on function private.setting_int(jsonb, integer, integer, text), private.normalize_cuit(text) from public, anon, authenticated;
