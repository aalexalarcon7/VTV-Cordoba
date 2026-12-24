"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAccessLink, inviteUser, type AccessLink } from "@/server/auth/access-links";
import { runAction, type ActionResult } from "@/server/rpc";

const inviteSchema = z.object({
  full_name: z.string().trim().min(3, "Ingresá nombre y apellido.").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("Ingresá un correo válido.")),
  role_code: z.enum(["jefe", "gerente", "trabajador"], "Elegí un rol."),
});

export async function inviteUserAction(input: unknown): Promise<ActionResult<AccessLink>> {
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => inviteUser(parsed.data));
  revalidatePath("/usuarios");
  return res;
}

export async function accessLinkAction(id: unknown): Promise<ActionResult<AccessLink>> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: "Usuario inválido." };
  return runAction(() => createAccessLink(parsed.data));
}
