-- =============================================================================
-- 2500 · Lotes de numeración: la superposición se controla por tipo de documento
--   Obleas y certificados son papeles distintos, numerados por separado: sus
--   rangos pueden coincidir. Dentro del mismo tipo, no.
-- =============================================================================
create or replace function public.document_series_create(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind     public.document_kinds := private.document_kind_by_code(private.req_text(p, 'kind_code'));
  v_prefix   text := coalesce(p ->> 'prefix', '');
  v_pad      bigint := coalesce(private.opt_int(p, 'pad_length'), 6);
  v_start    bigint := private.opt_int(p, 'range_start');
  v_end      bigint := private.opt_int(p, 'range_end');
  v_activate boolean := private.opt_bool(p, 'activate', true);
  v_row      public.document_series;
begin
  perform private.require_permission('documentos.configurar');
  if v_prefix !~ '^[A-Z0-9-]{0,10}$' then
    perform private.fail('PARAMETRO_INVALIDO', 'El prefijo admite mayúsculas, números y guion (hasta 10).');
  end if;
  if v_pad not between 1 and 12 then
    perform private.fail('PARAMETRO_INVALIDO', 'Los dígitos deben estar entre 1 y 12.');
  end if;
  if v_start is null or v_start < 1 then
    perform private.fail('PARAMETRO_REQUERIDO', 'Indicá el número inicial del lote.');
  end if;
  if v_end is not null and v_end < v_start then
    perform private.fail('PARAMETRO_INVALIDO', 'El número final no puede ser menor que el inicial.');
  end if;
  if length(coalesce(v_end, v_start)::text) > v_pad then
    perform private.fail('PARAMETRO_INVALIDO', 'Los números del lote tienen más dígitos que los configurados.');
  end if;

  perform 1 from public.document_series where kind_id = v_kind.id and prefix = v_prefix for update;
  if exists (select 1 from public.document_series s
              where s.kind_id = v_kind.id and s.prefix = v_prefix
                and s.range_start <= coalesce(v_end, 9223372036854775807)
                and v_start <= coalesce(s.range_end, 9223372036854775807)) then
    perform private.fail('PARAMETRO_INVALIDO', 'El rango se superpone con otro lote de este documento con el mismo prefijo.');
  end if;

  if v_activate then
    update public.document_series set active = false where kind_id = v_kind.id and active;
  end if;
  insert into public.document_series (kind_id, code, prefix, pad_length, range_start, range_end, next_number, active)
  values (v_kind.id, private.req_text(p, 'code'), v_prefix, v_pad, v_start, v_end, v_start, v_activate)
  returning * into v_row;
  return to_jsonb(v_row);
exception when unique_violation then
  perform private.fail('DUPLICADO', 'Ya existe un lote con ese código para este tipo de documento.');
end $$;
