"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult } from "@/server/rpc";

const tariffSchema = z.object({
  category_id: z.uuid(),
  concept: z.enum(["inspeccion", "reinspeccion"]),
  amount_cents: z.number().int().min(0, "Importe inválido."),
  valid_from: z.iso.date(),
  notes: z.string().trim().max(200).optional(),
});

const userSchema = z.object({ id: z.uuid(), role_code: z.enum(["jefe", "gerente", "trabajador"]), active: z.boolean() });

const invalid = (e: z.ZodError): ActionResult<never> => ({ ok: false, code: "VALIDACION", error: e.issues[0]!.message });

export async function createTariffAction(input: unknown) {
  const parsed = tariffSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("tariff_create", parsed.data));
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function updateUserAction(input: unknown) {
  const parsed = userSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const res = await runAction(() => rpc("users_update", parsed.data));
  if (res.ok) revalidatePath("/usuarios");
  return res;
}
