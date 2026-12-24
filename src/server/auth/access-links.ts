import "server-only";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { dataMode, supabaseConfig } from "@/lib/mode";
import { getDemoDb } from "../db/demo";
import { AppError, rpc } from "../rpc";

/**
 * Alta de usuarios y enlaces de un solo uso para crear la contraseña.
 *
 * Junto con `photos.ts`, es el único que usa la clave de servicio de Supabase. Cada operación
 * se autoriza antes con una RPC que corre con la sesión de quien la pide.
 * No se envía ningún correo: el enlace se muestra para que lo comparta el jefe.
 */
export type AccessLinkType = "invite" | "recovery";
export type AccessLink = { path: string; full_name: string; email: string };

type DemoLink = { userId: string; expires: number };
const g = globalThis as typeof globalThis & { __vtvDemoLinks?: Map<string, DemoLink> };
const demoLinks = () => (g.__vtvDemoLinks ??= new Map());

export function accessLinksReady() {
  return dataMode() === "demo" || Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function adminAuth() {
  const config = supabaseConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !key) {
    throw new AppError("FALTA_CONFIGURACION", "Falta cargar la clave de servicio de Supabase en el servidor.");
  }
  return createClient(config.url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
}

const linkPath = (type: AccessLinkType, token: string) => `/crear-clave?${new URLSearchParams({ tipo: type, token })}`;

function demoLink(userId: string): string {
  const token = randomBytes(24).toString("hex");
  demoLinks().set(token, { userId, expires: Date.now() + 60 * 60 * 1000 });
  return token;
}

function providerError(error: { code?: string; message: string }): AppError {
  if (error.code === "email_exists" || error.code === "user_already_exists") return new AppError("DUPLICADO", "Ya hay un usuario con ese correo.");
  console.error("[usuarios] Supabase Auth", error.code, error.message);
  return new AppError("ERROR_PROVEEDOR", "Supabase no pudo generar el enlace. Revisá la clave de servicio e intentá de nuevo.");
}

export async function inviteUser(input: { full_name: string; email: string; role_code: string }): Promise<AccessLink> {
  const user = await rpc<typeof input>("user_invite_authorize", input);
  let id: string;
  let token: string;
  if (dataMode() === "demo") {
    const res = await (await getDemoDb()).query<{ id: string }>(
      "insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id",
      [user.email, JSON.stringify({ full_name: user.full_name })],
    );
    id = res.rows[0]!.id;
    token = demoLink(id);
  } else {
    const { data, error } = await adminAuth().generateLink({ type: "invite", email: user.email, options: { data: { full_name: user.full_name } } });
    if (error) throw providerError(error);
    id = data.user.id;
    token = data.properties.hashed_token;
  }
  // La cuenta nace inactiva. El rol lo asigna la sesión del jefe, así queda a su nombre.
  await rpc("users_update", { id, role_code: user.role_code, active: true });
  return { path: linkPath("invite", token), full_name: user.full_name, email: user.email };
}

export async function createAccessLink(userId: string): Promise<AccessLink> {
  const user = await rpc<{ id: string; full_name: string; email: string }>("user_access_link_authorize", { id: userId });
  let token: string;
  if (dataMode() === "demo") {
    token = demoLink(user.id);
  } else {
    const { data, error } = await adminAuth().generateLink({ type: "recovery", email: user.email });
    if (error) throw providerError(error);
    token = data.properties.hashed_token;
  }
  return { path: linkPath("recovery", token), full_name: user.full_name, email: user.email };
}

/** Consume un enlace demo (un solo uso, una hora). */
export async function redeemDemoLink(token: string): Promise<string | null> {
  const link = demoLinks().get(token);
  demoLinks().delete(token);
  if (!link || link.expires < Date.now()) return null;
  await (await getDemoDb()).query("update auth.users set last_sign_in_at = now() where id = $1", [link.userId]);
  return link.userId;
}

export const isAccessLinkType = (v: unknown): v is AccessLinkType => v === "invite" || v === "recovery";
