"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult, type RpcName } from "@/server/rpc";

const amount = z.number().int().positive("Ingresá un importe válido.");
const month = z.iso.date("Elegí un mes.");
const rateSchema = z.object({ employee_id: z.uuid(), pay_period: z.enum(["mensual", "quincenal", "jornal"], "Elegí la forma de pago."), amount_cents: amount, month });
const paySchema = z.object({
  employee_id: z.uuid(),
  concept: z.enum(["sueldo", "adelanto", "aguinaldo", "bono", "otro"]),
  month,
  amount_cents: amount,
  days: z.number().positive("Ingresá los jornales.").max(31, "No puede haber más de 31 jornales en el mes.").optional(),
  category_id: z.uuid("Elegí la categoría de gasto."),
  payment_method_id: z.uuid("Elegí el medio de pago."),
  box_code: z.string().max(40).optional(),
  paid_on: z.iso.date("Ingresá la fecha de pago.").optional(),
  notes: z.string().trim().max(300).optional(),
});
const annulSchema = z.object({ id: z.uuid(), reason: z.string().trim().min(5, "Contá brevemente el motivo.").max(300) });

async function run(fn: RpcName, schema: z.ZodType<Record<string, unknown>>, input: unknown): Promise<ActionResult<unknown>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc(fn, parsed.data));
  // Un pago también cambia Caja, Gastos, Reportes y el Panel.
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export const saveRateAction = async (input: unknown) => run("salary_rate_save", rateSchema, input);
export const paySalaryAction = async (input: unknown) => run("salary_pay", paySchema, input);
export const annulSalaryAction = async (input: unknown) => run("salary_annul", annulSchema, input);
