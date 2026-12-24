"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult, type RpcName } from "@/server/rpc";
import { parseMoneyToCents } from "@/lib/format";

const text = (max: number) => z.string().trim().min(1, "Campo obligatorio.").max(max);
const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());
const optInt = (min: number, max: number, msg: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().int(msg).min(min, msg).max(max, msg).optional(),
  );

const categorySchema = z.object({
  id: z.uuid().optional(),
  code: text(20),
  name: text(80),
  description: optText(200),
  validity_months: optInt(1, 120, "La vigencia debe estar entre 1 y 120 meses."),
  sort: optInt(0, 999, "Orden inválido."),
  active: z.boolean(),
});
const lineSchema = z.object({ id: z.uuid().optional(), code: text(10), name: text(60), sort: optInt(0, 999, "Orden inválido."), active: z.boolean() });
const defectSchema = z.object({ id: z.uuid().optional(), code: text(20), description: text(200), group_name: optText(60), active: z.boolean() });
const kindCode = z.string().regex(/^[a-z_]+$/);
const seriesSchema = z.object({
  kind_code: kindCode,
  code: text(30),
  prefix: z.string().trim().toUpperCase().max(10),
  pad_length: optInt(1, 12, "Los dígitos deben estar entre 1 y 12."),
  range_start: z.preprocess((v) => Number(v), z.number().int("Número inicial inválido.").min(1, "Número inicial inválido.")),
  range_end: optInt(1, Number.MAX_SAFE_INTEGER, "Número final inválido."),
  activate: z.boolean(),
});
const seriesActiveSchema = z.object({ id: z.uuid(), active: z.boolean() });
const ruleSchema = z.object({ kind_code: kindCode, result: z.enum(["aprobado", "condicional", "rechazado"]), enabled: z.boolean() });
const templateSchema = z.object({ kind_code: kindCode, name: text(80), layout: z.record(z.string(), z.unknown()), activate: z.boolean() });
const idSchema = z.object({ id: z.uuid() });

type Values = Record<string, unknown>;

async function run(schema: z.ZodType, fn: RpcName, input: Values, paths: string[]): Promise<ActionResult<unknown>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc(fn, parsed.data as Values));
  if (res.ok) for (const p of paths) revalidatePath(p);
  return res;
}

export async function saveCategoryAction(input: Values) {
  return run(categorySchema, "category_save", input, ["/configuracion/categorias", "/tarifas", "/verificaciones/nueva"]);
}
export async function saveLineAction(input: Values) {
  return run(lineSchema, "line_save", input, ["/configuracion/lineas", "/verificaciones/nueva"]);
}
export async function saveDefectAction(input: Values) {
  return run(defectSchema, "defect_save", input, ["/configuracion/defectos"]);
}
export async function createSeriesAction(input: Values) {
  return run(seriesSchema, "document_series_create", input, ["/configuracion/documentos", "/documentos"]);
}
export async function setSeriesActiveAction(input: Values) {
  return run(seriesActiveSchema, "document_series_set_active", input, ["/configuracion/documentos", "/documentos"]);
}
export async function setRuleAction(input: Values) {
  return run(ruleSchema, "document_rule_set", input, ["/configuracion/documentos"]);
}
export async function createTemplateAction(input: Values) {
  return run(templateSchema, "document_template_create", input, ["/configuracion/documentos", "/documentos"]);
}
export async function activateTemplateAction(input: Values) {
  return run(idSchema, "document_template_activate", input, ["/configuracion/documentos", "/documentos"]);
}

// --- Catálogos financieros -------------------------------------------------
const expenseCategorySchema = z.object({
  id: z.uuid().optional(),
  name: text(80),
  sort: optInt(0, 999, "Orden inválido."),
  affects_profit: z.boolean(),
  active: z.boolean(),
});
const bankAccountSchema = z.object({ id: z.uuid().optional(), name: text(80), bank_name: optText(80), account_ref: optText(60), active: z.boolean() });
const customerAccountSchema = z
  .object({
    id: z.uuid().optional(),
    name: text(120),
    tax_id: optText(20),
    phone: optText(30),
    email: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.email("Correo inválido.").optional()),
    credit_limit: z.preprocess((v) => (v === null || v === undefined ? "" : String(v)), z.string()),
    notes: optText(300),
    active: z.boolean(),
  })
  .transform(({ credit_limit, ...rest }, ctx) => {
    if (credit_limit.trim() === "") return { ...rest, credit_limit_cents: undefined };
    const cents = parseMoneyToCents(credit_limit);
    if (cents === null) {
      ctx.addIssue({ code: "custom", message: "Límite de crédito inválido." });
      return z.NEVER;
    }
    return { ...rest, credit_limit_cents: cents };
  });

export async function saveExpenseCategoryAction(input: Values) {
  return run(expenseCategorySchema, "expense_category_save", input, ["/configuracion/finanzas", "/gastos"]);
}
export async function saveBankAccountAction(input: Values) {
  return run(bankAccountSchema, "bank_account_save", input, ["/configuracion/finanzas", "/caja"]);
}
export async function saveCustomerAccountAction(input: Values) {
  return run(customerAccountSchema, "customer_account_save", input, ["/cuentas-corrientes"]);
}

const offsetSchema = z.object({ x: z.number().min(-30, "El ajuste no puede superar los 30 mm.").max(30, "El ajuste no puede superar los 30 mm."), y: z.number().min(-30, "El ajuste no puede superar los 30 mm.").max(30, "El ajuste no puede superar los 30 mm.") });
export async function saveOffsetAction(input: Values) {
  return run(offsetSchema, "print_offset_save", input, ["/configuracion/documentos"]);
}

// --- Planta y reglas -------------------------------------------------------
const NUMBER = "Ingresá un número entero, sin puntos ni letras.";
const setting = <K extends string, V extends z.ZodType>(key: K, value: V) => z.object({ key: z.literal(key), value });
const days = z.preprocess((v) => (typeof v === "string" ? (v.trim() === "" ? null : Number(v)) : v), z.number(NUMBER).int(NUMBER).nullable());
const plantText = z.string().trim().max(160, "Máximo 160 caracteres.");
const reinspection = z.object({ plazo_dias: days, cobra: z.boolean().nullable() });
const settingSchema = z.discriminatedUnion("key", [
  setting("planta.datos", z.object({ nombre: plantText, direccion: plantText, cuit: plantText, telefono: plantText })),
  setting("reinspeccion.condicional", reinspection),
  setting("reinspeccion.rechazado", reinspection),
  setting("cuentas.plazo_pago_dias", days),
  setting("obligaciones.anticipacion_dias", days),
  setting("documentos.alerta_stock_minimo", days),
]);

export async function saveSettingAction(input: Values) {
  const res = await run(settingSchema, "settings_update", input, []);
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
