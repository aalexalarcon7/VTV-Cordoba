-- =============================================================================
-- 1300 · Administración de catálogos financieros: categorías de gasto,
--        cuentas bancarias y cuentas corrientes de clientes.
-- =============================================================================
-- Nada se borra: lo que deja de usarse se desactiva y el historial queda intacto.

create trigger expense_categories_audit after insert or update or delete on public.expense_categories
  for each row execute function private.audit_row();
create trigger bank_accounts_audit after insert or update or delete on public.bank_accounts
  for each row execute function private.audit_row();
create trigger customer_accounts_audit after insert or update or delete on public.customer_accounts
  for each row execute function private.audit_row();

-- Código técnico a partir del nombre: "Luz y gas" → "luz_y_gas".
create function private.slug_code(p text)
returns text language sql immutable as $$
  select btrim(regexp_replace(lower(translate(coalesce(p, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '[^a-z]+', '_', 'g'), '_')
$$;

-- -----------------------------------------------------------------------------
-- Lectura
-- -----------------------------------------------------------------------------
create function public.finance_catalog_get(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_permission('configuracion.ver');
  return jsonb_build_object(
    'expense_categories', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'code', c.code, 'name', c.name, 'affects_profit', c.affects_profit,
               'active', c.active, 'sort', c.sort,
               'expenses', (select count(*) from public.expenses e where e.category_id = c.id))
             order by c.sort, c.name)
      from public.expense_categories c), '[]'::jsonb),
    'bank_accounts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'name', b.name, 'bank_name', b.bank_name, 'account_ref', b.account_ref, 'active', b.active)
             order by b.active desc, b.name)
      from public.bank_accounts b), '[]'::jsonb)
  );
end $$;

create function public.customer_accounts_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := private.opt_text(p, 'q');
begin
  perform private.require_permission('cuentas.ver');
  return coalesce((
    select jsonb_agg(x order by x ->> 'active' desc, x ->> 'name')
    from (
      select jsonb_build_object(
               'id', a.id, 'name', a.name, 'tax_id', a.tax_id, 'phone', a.phone, 'email', a.email,
               'credit_limit_cents', a.credit_limit_cents, 'notes', a.notes, 'active', a.active,
               'balance_cents', coalesce(s.balance, 0), 'entries', coalesce(s.entries, 0),
               'last_movement', s.last_movement) as x
      from public.customer_accounts a
      left join lateral (
        select sum(e.amount_cents) as balance, count(*) as entries, max(e.business_date) as last_movement
        from public.account_entries e where e.account_id = a.id
      ) s on true
      where v_q is null or a.name ilike '%' || v_q || '%' or a.tax_id ilike '%' || v_q || '%'
      limit 500
    ) t), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- Escritura
-- -----------------------------------------------------------------------------
create function public.expense_category_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id   uuid := private.opt_uuid(p, 'id');
  v_name text := private.req_text(p, 'name');
  v_code text := private.slug_code(coalesce(private.opt_text(p, 'code'), v_name));
  v_row  public.expense_categories;
begin
  perform private.require_permission('configuracion.gestionar');
  if v_id is null then
    if v_code = '' then
      perform private.fail('PARAMETRO_INVALIDO', 'El nombre debe contener letras.');
    end if;
    insert into public.expense_categories (code, name, affects_profit, active, sort)
    values (v_code, v_name, private.opt_bool(p, 'affects_profit', true), private.opt_bool(p, 'active', true),
            coalesce(private.opt_int(p, 'sort'), 0))
    returning * into v_row;
  else
    -- El código no cambia: puede estar referenciado por integraciones o reportes.
    update public.expense_categories
       set name = v_name, affects_profit = private.opt_bool(p, 'affects_profit', true),
           active = private.opt_bool(p, 'active', true), sort = coalesce(private.opt_int(p, 'sort'), sort)
     where id = v_id returning * into v_row;
    if not found then perform private.fail('NO_ENCONTRADO', 'La categoría no existe.'); end if;
  end if;
  return to_jsonb(v_row);
exception when unique_violation then
  perform private.fail('DUPLICADO', 'Ya existe una categoría de gasto con un nombre equivalente.');
end $$;

create function public.bank_account_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id  uuid := private.opt_uuid(p, 'id');
  v_row public.bank_accounts;
begin
  perform private.require_permission('configuracion.gestionar');
  if v_id is null then
    insert into public.bank_accounts (name, bank_name, account_ref, active)
    values (private.req_text(p, 'name'), private.opt_text(p, 'bank_name'), private.opt_text(p, 'account_ref'),
            private.opt_bool(p, 'active', true))
    returning * into v_row;
  else
    update public.bank_accounts
       set name = private.req_text(p, 'name'), bank_name = private.opt_text(p, 'bank_name'),
           account_ref = private.opt_text(p, 'account_ref'), active = private.opt_bool(p, 'active', true)
     where id = v_id returning * into v_row;
    if not found then perform private.fail('NO_ENCONTRADO', 'La cuenta bancaria no existe.'); end if;
  end if;
  return to_jsonb(v_row);
end $$;

create function public.customer_account_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid := private.opt_uuid(p, 'id');
  v_limit bigint := private.opt_int(p, 'credit_limit_cents');
  v_row   public.customer_accounts;
begin
  perform private.require_permission('cuentas.gestionar');
  if v_limit is not null and v_limit < 0 then
    perform private.fail('PARAMETRO_INVALIDO', 'El límite de crédito no puede ser negativo.');
  end if;
  if v_id is null then
    insert into public.customer_accounts (name, tax_id, phone, email, credit_limit_cents, notes, active)
    values (private.req_text(p, 'name'), private.opt_text(p, 'tax_id'), private.opt_text(p, 'phone'),
            private.opt_text(p, 'email'), v_limit, private.opt_text(p, 'notes'), private.opt_bool(p, 'active', true))
    returning * into v_row;
  else
    update public.customer_accounts
       set name = private.req_text(p, 'name'), tax_id = private.opt_text(p, 'tax_id'),
           phone = private.opt_text(p, 'phone'), email = private.opt_text(p, 'email'),
           credit_limit_cents = v_limit, notes = private.opt_text(p, 'notes'),
           active = private.opt_bool(p, 'active', true)
     where id = v_id returning * into v_row;
    if not found then perform private.fail('NO_ENCONTRADO', 'La cuenta corriente no existe.'); end if;
  end if;
  return to_jsonb(v_row);
end $$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------
revoke execute on function
  public.finance_catalog_get(jsonb), public.customer_accounts_list(jsonb), public.expense_category_save(jsonb),
  public.bank_account_save(jsonb), public.customer_account_save(jsonb)
  from public, anon;
grant execute on function
  public.finance_catalog_get(jsonb), public.customer_accounts_list(jsonb), public.expense_category_save(jsonb),
  public.bank_account_save(jsonb), public.customer_account_save(jsonb)
  to authenticated;
revoke execute on function private.slug_code(text) from public, anon;
