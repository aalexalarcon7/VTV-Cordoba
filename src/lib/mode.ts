/**
 * Modo de datos:
 *  - "supabase": hay URL y clave pública de Supabase configuradas.
 *  - "demo": base PostgreSQL embebida (PGlite) con datos de demostración,
 *    mismas migraciones que producción. Se reinicia con el servidor.
 * El modo demo está bloqueado en un despliegue de producción.
 */
export type DataMode = "demo" | "supabase";

export const DEMO_SESSION_COOKIE = "vtv_demo_session";

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}

export function dataMode(): DataMode {
  if (supabaseConfig()) return "supabase";
  if (process.env.VERCEL_ENV === "production" && process.env.ALLOW_DEMO_MODE !== "true") {
    throw new Error("Producción sin Supabase configurado: el modo demostración no está permitido.");
  }
  return "demo";
}
