-- =============================================================================
-- 1200 · Corrección: expenses_list devolvía `categories: null` cuando no hay
--        categorías de gasto (base recién creada) y la pantalla Gastos fallaba.
-- =============================================================================
-- `create or replace` conserva los privilegios ya otorgados a la función.

create or replace function public.expenses_list(p jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := private.business_date();
  v_from date := coalesce((p ->> 'from')::date, date_trunc('month', v_today)::date);
  v_to date := coalesce((p ->> 'to')::date, v_today);
  v_cat uuid := private.opt_uuid(p, 'category_id');
  v_total bigint; v_sum bigint; v_rows jsonb;
begin
  perform private.require_permission('gastos.ver');
  with f as (
    select e.* from public.expenses e
    where e.business_date between v_from and v_to and (v_cat is null or e.category_id = v_cat)
  )
  select (select count(*) from f), (select coalesce(sum(amount_cents), 0) from f where status = 'vigente'),
         coalesce((select jsonb_agg(x) from (
           select jsonb_build_object('id', f.id, 'number', f.number, 'business_date', f.business_date,
                    'category', c.name, 'affects_profit', c.affects_profit, 'amount_cents', f.amount_cents,
                    'description', f.description, 'method', m.name, 'status', f.status, 'source', f.source,
                    'created_by', private.profile_name(f.created_by)) as x
           from f join public.expense_categories c on c.id = f.category_id
           join public.payment_methods m on m.id = f.payment_method_id
           order by f.business_date desc, f.number desc
           limit private.page_size(p) offset private.page_offset(p)) s), '[]'::jsonb)
    into v_total, v_sum, v_rows;
  return jsonb_build_object('rows', v_rows, 'total', v_total, 'sum_cents', v_sum, 'from', v_from, 'to', v_to,
                            'page', greatest(coalesce((p ->> 'page')::integer, 1), 1), 'page_size', private.page_size(p),
                            'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort, name)
                                                    from public.expense_categories where active), '[]'::jsonb));
end $$;
