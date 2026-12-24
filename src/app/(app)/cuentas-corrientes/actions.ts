"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult } from "@/server/rpc";

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(max).optional());

const paymentSchema = z.object({
  account_id: z.uuid(),
  idempotency_key: z.uuid(),
  method_id: z.uuid("Elegí el medio de pago."),
  plan_id: z.preprocess((v) => v || undefined, z.uuid().optional()),
  amount_cents: z.number().int().positive("Ingresá un importe mayor a cero."),
  reference: optText(100),
  notes: optText(200),
  allow_credit: z.boolean(),
});
const annulSchema = z.object({ id: z.uuid(), reason: z.string().trim().min(5, "Describí el motivo.").max(300) });

function refresh() {
  for (const p of ["/cuentas-corrientes", "/caja", "/"]) revalidatePath(p);
  revalidatePath("/cuentas-corrientes/[id]", "page");
}

export async function accountPaymentAction(input: unknown): Promise<ActionResult<{ number: number; balance_cents: number }>> {
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc<{ number: number; balance_cents: number }>("account_payment_create", parsed.data));
  if (res.ok) refresh();
  return res;
}

export async function annulAccountPaymentAction(input: unknown): Promise<ActionResult<unknown>> {
  const parsed = annulSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc("account_payment_annul", parsed.data));
  if (res.ok) refresh();
  return res;
}
