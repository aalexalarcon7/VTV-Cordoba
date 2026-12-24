"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult, type RpcName } from "@/server/rpc";

const amount = z.number().int().positive("Ingresá un importe válido.");
const reason = z.string().trim().min(5, "Contá brevemente el motivo.").max(300);
const base = {
  name: z.string().trim().min(2, "Ingresá un nombre.").max(120),
  category_id: z.uuid("Elegí una categoría."),
  amount_cents: amount.nullable(),
  notes: z.string().trim().max(300).optional(),
};
const saveSchema = z.object({ ...base, id: z.uuid().optional(), due_on: z.iso.date("Ingresá el vencimiento."), every_months: z.number().int().optional() });
const seriesSchema = z.object({ ...base, id: z.uuid() });
const paySchema = z.object({
  id: z.uuid(),
  amount_cents: amount,
  payment_method_id: z.uuid("Elegí el medio de pago."),
  box_code: z.string().max(40).optional(),
  business_date: z.iso.date("Ingresá la fecha de pago.").optional(),
});
const reasonSchema = z.object({ id: z.uuid(), reason });
const idSchema = z.object({ id: z.uuid() });

async function run(fn: RpcName, schema: z.ZodType<Record<string, unknown>>, input: unknown): Promise<ActionResult<unknown>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc(fn, parsed.data));
  // Un pago también cambia Caja, Gastos, Reportes y el Panel.
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export const saveObligationAction = async (input: unknown) => run("obligation_save", saveSchema, input);
export const updateSeriesAction = async (input: unknown) => run("obligation_series_update", seriesSchema, input);
export const endSeriesAction = async (input: unknown) => run("obligation_series_end", idSchema, input);
export const cancelObligationAction = async (input: unknown) => run("obligation_cancel", reasonSchema, input);
export const payObligationAction = async (input: unknown) => run("obligation_pay", paySchema, input);
export const unpayObligationAction = async (input: unknown) => run("obligation_unpay", reasonSchema, input);
