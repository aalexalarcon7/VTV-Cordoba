import "server-only";
import { cookies } from "next/headers";
import { DEMO_SESSION_COOKIE, dataMode } from "@/lib/mode";
import { callRpcAs } from "./db/pglite-loader";
import { getDemoDb } from "./db/demo";
import { decodeDemoSession } from "./auth/demo-cookie";
import { createSupabaseServerClient } from "./supabase";

/**
 * Único punto de acceso a datos. Toda lectura y escritura es una RPC de la
 * base (`public.<fn>(p jsonb)`), que valida permisos y reglas. El mismo
 * contrato funciona contra Supabase (PostgREST) y contra la base demo.
 */
export type RpcName =
  | "session_me"
  | "users_list"
  | "users_update"
  | "user_invite_authorize"
  | "user_access_link_authorize"
  | "inspection_catalog"
  | "vehicle_lookup"
  | "inspection_create"
  | "inspection_record_result"
  | "inspection_finalize"
  | "inspection_annul"
  | "inspection_get"
  | "inspection_correct"
  | "inspection_photo_authorize"
  | "inspection_photo_add"
  | "inspection_photo_get"
  | "inspections_list"
  | "inspections_pending"
  | "reinspections_list"
  | "payment_correct_method"
  | "cash_overview"
  | "cash_movement_create"
  | "cash_session_close"
  | "cash_handover_confirm"
  | "payment_settlement_update"
  | "expense_create"
  | "expense_annul"
  | "expenses_list"
  | "documents_overview"
  | "document_get"
  | "document_register_print"
  | "document_annul"
  | "tariffs_overview"
  | "tariff_create"
  | "settings_list"
  | "settings_update"
  | "catalog_admin_overview"
  | "document_config_get"
  | "category_save"
  | "line_save"
  | "defect_save"
  | "document_series_create"
  | "document_series_set_active"
  | "document_rule_set"
  | "document_template_create"
  | "document_template_activate"
  | "print_offset_save"
  | "finance_catalog_get"
  | "customer_accounts_list"
  | "expense_category_save"
  | "bank_account_save"
  | "customer_account_save"
  | "customer_account_statement"
  | "account_payment_create"
  | "account_payment_annul"
  | "cash_handovers_list"
  | "cash_week_summary"
  | "settlements_list"
  | "settlements_update"
  | "petty_cash_overview"
  | "petty_cash_report_create"
  | "petty_cash_report_review"
  | "employees_list"
  | "employee_save"
  | "employee_end"
  | "employee_rehire"
  | "salaries_overview"
  | "salary_rate_save"
  | "salary_pay"
  | "salary_annul"
  | "period_overview"
  | "period_close_month"
  | "period_reopen_month"
  | "dashboard_summary"
  | "report_summary"
  | "obligations_overview"
  | "obligations_history"
  | "obligation_save"
  | "obligation_series_update"
  | "obligation_series_end"
  | "obligation_cancel"
  | "obligation_pay"
  | "obligation_unpay";

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

const GENERIC = "No se pudo completar la operación. Intentá nuevamente.";

function toAppError(error: unknown): AppError {
  const e = error as { hint?: string; message?: string; code?: string };
  if (e?.hint && /^[A-Z_]+$/.test(e.hint)) return new AppError(e.hint, e.message ?? GENERIC);
  if (e?.code === "42501" || /permission denied/i.test(e?.message ?? "")) {
    return new AppError("SIN_PERMISO", "No tenés permiso para realizar esta operación.");
  }
  if (e?.code === "23505") return new AppError("DUPLICADO", "El registro ya existe.");
  console.error("[rpc] error no controlado", e?.code, e?.message);
  return new AppError("ERROR_INTERNO", GENERIC);
}

export async function currentDemoUserId(): Promise<string | null> {
  return decodeDemoSession((await cookies()).get(DEMO_SESSION_COOKIE)?.value);
}

export async function rpc<T>(fn: RpcName, params: Record<string, unknown> = {}): Promise<T> {
  try {
    if (dataMode() === "demo") {
      const userId = await currentDemoUserId();
      if (!userId) throw new AppError("NO_AUTENTICADO", "La sesión no es válida. Ingresá nuevamente.");
      return await callRpcAs<T>(await getDemoDb(), userId, fn, params);
    }
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc(fn, { p: params });
    if (error) throw error;
    return data as T;
  } catch (error) {
    throw error instanceof AppError ? error : toAppError(error);
  }
}

/** Resultado serializable para Server Actions (nunca lanza al cliente). */
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; code: string; error: string; fieldErrors?: Record<string, string> };

export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    const e = error instanceof AppError ? error : toAppError(error);
    return { ok: false, code: e.code, error: e.message };
  }
}
