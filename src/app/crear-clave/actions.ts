"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DEMO_SESSION_COOKIE, dataMode } from "@/lib/mode";
import { redeemDemoLink } from "@/server/auth/access-links";
import { encodeDemoSession } from "@/server/auth/demo-cookie";
import { createSupabaseServerClient } from "@/server/supabase";

/** `verified`: el enlace ya se usó y la sesión está abierta; solo falta una contraseña válida. */
export type SetPasswordState = { error?: string; verified?: boolean } | undefined;

const schema = z
  .object({
    tipo: z.enum(["invite", "recovery"]),
    token: z.string().regex(/^[\w-]{16,200}$/),
    password: z.string().min(10, "Usá al menos 10 caracteres.").max(72, "Usá como máximo 72 caracteres."),
    repeat: z.string(),
  })
  .refine((v) => v.password === v.repeat, "Las contraseñas no coinciden.");

const EXPIRED = "El enlace venció o ya se usó. Pedile uno nuevo a quien administra los usuarios.";

/**
 * El enlace se consume al enviar el formulario, nunca al abrir la página: las
 * vistas previas de WhatsApp o del correo lo visitan y lo dejarían inutilizado.
 */
export async function setPasswordAction(prev: SetPasswordState, form: FormData): Promise<SetPasswordState> {
  const verified = prev?.verified;
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { verified, error: ["tipo", "token"].includes(String(issue.path[0])) ? EXPIRED : issue.message };
  }
  const { tipo, token, password } = parsed.data;

  if (dataMode() === "demo") {
    // La demo no guarda contraseñas: solo comprueba el enlace.
    const userId = await redeemDemoLink(token);
    if (!userId) return { error: EXPIRED };
    (await cookies()).set(DEMO_SESSION_COOKIE, encodeDemoSession(userId), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    redirect("/");
  }

  const supabase = await createSupabaseServerClient();
  if (!verified) {
    const { error } = await supabase.auth.verifyOtp({ type: tipo, token_hash: token });
    if (error) return { error: EXPIRED };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { verified: true, error: "Elegí una contraseña distinta de la actual." };
    if (error.code === "weak_password") return { verified: true, error: "La contraseña es muy fácil de adivinar. Probá con una más larga." };
    console.error("[crear-clave] Supabase Auth", error.code, error.message);
    return { verified: true, error: "No se pudo guardar la contraseña. Intentá de nuevo." };
  }
  await supabase.auth.signOut({ scope: "others" }); // cierra sesiones abiertas con la contraseña anterior
  redirect("/");
}
