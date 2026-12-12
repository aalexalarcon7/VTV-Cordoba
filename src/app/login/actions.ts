"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DEMO_SESSION_COOKIE, dataMode } from "@/lib/mode";
import { DEMO_USERS } from "@/server/db/demo";
import { encodeDemoSession } from "@/server/auth/demo-cookie";
import { createSupabaseServerClient } from "@/server/supabase";

export type LoginState = { error?: string } | undefined;

const credentials = z.object({
  email: z.email("Ingresá un correo válido."),
  password: z.string().min(1, "Ingresá la contraseña."),
});

export async function loginAction(_: LoginState, formData: FormData): Promise<LoginState> {
  if (dataMode() !== "supabase") return { error: "El inicio con contraseña requiere Supabase configurado." };
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  // Mensaje genérico: no revela si el correo existe.
  if (error) return { error: "Correo o contraseña incorrectos." };
  redirect("/");
}

export async function demoLoginAction(formData: FormData) {
  if (dataMode() !== "demo") redirect("/login");
  const userId = String(formData.get("user_id") ?? "");
  if (!DEMO_USERS.some((u) => u.id === userId)) redirect("/login");
  (await cookies()).set(DEMO_SESSION_COOKIE, encodeDemoSession(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
  redirect("/");
}

export async function logoutAction() {
  if (dataMode() === "demo") {
    (await cookies()).delete(DEMO_SESSION_COOKIE);
  } else {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
