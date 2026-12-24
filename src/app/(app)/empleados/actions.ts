"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult, type RpcName } from "@/server/rpc";

const saveSchema = z.object({
  id: z.uuid().optional(),
  full_name: z.string().trim().min(2, "Ingresá el nombre y apellido.").max(120),
  doc_number: z.string().trim().max(20).optional(),
  position: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  hired_on: z.union([z.literal(""), z.iso.date("La fecha de ingreso no es válida.")]).optional(),
  profile_id: z.union([z.literal(""), z.uuid()]).optional(),
  notes: z.string().trim().max(500).optional(),
});
const endSchema = z.object({ id: z.uuid(), ended_on: z.iso.date("Ingresá la fecha de baja."), reason: z.string().trim().max(300).optional() });
const rehireSchema = z.object({ id: z.uuid(), hired_on: z.iso.date("Ingresá la fecha de reingreso.") });

async function run(fn: RpcName, schema: z.ZodType<Record<string, unknown>>, input: unknown): Promise<ActionResult<unknown>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc(fn, parsed.data));
  if (res.ok) revalidatePath("/empleados");
  return res;
}

export const saveEmployeeAction = async (input: unknown) => run("employee_save", saveSchema, input);
export const endEmployeeAction = async (input: unknown) => run("employee_end", endSchema, input);
export const rehireEmployeeAction = async (input: unknown) => run("employee_rehire", rehireSchema, input);
