"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult } from "@/server/rpc";

const cents = z.number().int().positive("Ingresá un importe mayor a cero.");

const movementSchema = z.object({
  kind: z.enum(["deposito_bancario", "entrega_jefe", "transferencia_entre_cajas", "ingreso_extra", "egreso_extra", "ajuste"]),
  box_code: z.string().regex(/^[a-z_]+$/),
  target_box_code: z.string().regex(/^[a-z_]+$/).optional(),
  amount_cents: cents,
  negative: z.boolean().optional(),
  description: z.string().trim().min(3, "Agregá una descripción.").max(200),
  bank_account_id: z.uuid().optional(),
});

const closeSchema = z.object({ box_code: z.string().regex(/^[a-z_]+$/), counted_cents: z.number().int().min(0), date: z.iso.date().optional(), notes: z.string().max(300).optional() });

const expenseSchema = z.object({
  category_id: z.uuid("Elegí la categoría."),
  payment_method_id: z.uuid("Elegí el medio de pago."),
  amount_cents: cents,
  description: z.string().trim().min(3, "Agregá una descripción.").max(200),
  box_code: z.string().regex(/^[a-z_]+$/).optional(),
  business_date: z.iso.date().optional(),
});

const annulExpenseSchema = z.object({ id: z.uuid(), reason: z.string().trim().min(5, "Describí el motivo.").max(300) });

const note = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(300).optional());
const handoverSchema = z.object({ id: z.uuid(), status: z.enum(["confirmada", "observada"]), notes: note });
const settlementSchema = z.object({
  line_ids: z.array(z.uuid()).min(1, "Elegí al menos un cobro.").max(200, "Elegí hasta 200 cobros."),
  settlement_status: z.enum(["pendiente", "acreditado", "rechazado"]),
  settled_on: z.iso.date("Fecha inválida.").optional(),
  bank_account_id: z.uuid().optional(),
  reason: note,
});
const pettyReportSchema = z.object({ box_code: z.string().regex(/^[a-z_]+$/), notes: note });
const pettyReviewSchema = z.object({ id: z.uuid(), status: z.enum(["aprobada", "observada"]), notes: note });

function invalid(error: z.ZodError): ActionResult<never> {
  return { ok: false, code: "VALIDACION", error: error.issues[0]!.message };
}

export async function cashMovementAction(input: unknown) {
  const parsed = movementSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("cash_movement_create", parsed.data));
  if (res.ok) revalidatePath("/caja");
  return res;
}

export async function closeCashAction(input: unknown) {
  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc<{ difference_cents: number }>("cash_session_close", parsed.data));
  if (res.ok) revalidatePath("/caja");
  return res;
}

export async function expenseAction(input: unknown) {
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("expense_create", parsed.data));
  if (res.ok) {
    revalidatePath("/gastos");
    revalidatePath("/caja");
  }
  return res;
}

export async function annulExpenseAction(input: unknown) {
  const parsed = annulExpenseSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("expense_annul", parsed.data));
  if (res.ok) {
    revalidatePath("/gastos");
    revalidatePath("/caja");
  }
  return res;
}

export async function handoverAction(input: unknown): Promise<ActionResult<unknown>> {
  const parsed = handoverSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("cash_handover_confirm", parsed.data));
  if (res.ok) revalidatePath("/caja", "layout");
  return res;
}

export async function settlementsAction(input: unknown): Promise<ActionResult<{ count: number; sum_cents: number }>> {
  const parsed = settlementSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc<{ count: number; sum_cents: number }>("settlements_update", parsed.data));
  if (res.ok) {
    revalidatePath("/caja", "layout");
    revalidatePath("/");
  }
  return res;
}

export async function pettyReportAction(input: unknown): Promise<ActionResult<unknown>> {
  const parsed = pettyReportSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("petty_cash_report_create", parsed.data));
  if (res.ok) revalidatePath("/caja", "layout");
  return res;
}

export async function pettyReviewAction(input: unknown): Promise<ActionResult<unknown>> {
  const parsed = pettyReviewSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("petty_cash_report_review", parsed.data));
  if (res.ok) {
    revalidatePath("/caja", "layout");
    revalidatePath("/gastos");
  }
  return res;
}
