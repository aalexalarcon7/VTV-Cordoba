import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { dataMode } from "@/lib/mode";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import { AppError, currentDemoUserId, rpc } from "../rpc";
import { createSupabaseServerClient } from "../supabase";

export type SessionUser = {
  id: string;
  full_name: string;
  email: string | null;
  role_code: string;
  role_name: string;
  permissions: string[];
  business_date: string;
};

/** Sesión validada contra la base (una vez por request). */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  if (dataMode() === "demo") {
    if (!(await currentDemoUserId())) return null;
  } else {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser(); // valida el JWT con Supabase
    if (!data.user) return null;
  }
  try {
    return await rpc<SessionUser | null>("session_me");
  } catch (error) {
    if (error instanceof AppError && error.code === "NO_AUTENTICADO") return null;
    throw error;
  }
});

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Corte en el servidor para páginas; la base vuelve a validar cada RPC. */
export async function requirePermission(permission: Permission | Permission[]): Promise<SessionUser> {
  const session = await requireSession();
  if (!hasPermission(session.permissions, permission)) redirect("/sin-acceso");
  return session;
}

export function can(session: SessionUser, permission: Permission | Permission[]) {
  return hasPermission(session.permissions, permission);
}
