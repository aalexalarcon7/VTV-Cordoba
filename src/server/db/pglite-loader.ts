/**
 * Base PostgreSQL embebida (PGlite) para el modo demostración y los tests.
 * Aplica exactamente las mismas migraciones que Supabase, así la lógica de
 * negocio (RPC, RLS, constraints) es idéntica en demo y en producción.
 * No importa "server-only" para poder usarse desde Vitest.
 */
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const SUPABASE_DIR = path.join(process.cwd(), "supabase");

export async function listMigrations(): Promise<string[]> {
  const dir = path.join(SUPABASE_DIR, "migrations");
  const files = (await readdir(dir)).filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f)).sort();
  return files.map((f) => path.join(dir, f));
}

export async function createPgliteDatabase(options: { demoData: boolean }): Promise<PGlite> {
  const db = await PGlite.create();
  await db.exec(await readFile(path.join(SUPABASE_DIR, "local", "pglite-bootstrap.sql"), "utf8"));
  for (const file of await listMigrations()) {
    try {
      await db.exec(await readFile(file, "utf8"));
    } catch (error) {
      throw new Error(`Falló la migración ${path.basename(file)}: ${(error as Error).message}`);
    }
  }
  if (options.demoData) {
    await db.exec(await readFile(path.join(SUPABASE_DIR, "seed", "demo.sql"), "utf8"));
  }
  return db;
}

export type RpcError = { message: string; code: string };

/**
 * Ejecuta una RPC como un usuario autenticado (o anónimo si userId es null),
 * con las mismas restricciones de rol que aplica PostgREST en Supabase.
 */
export async function callRpcAs<T>(db: PGlite, userId: string | null, fn: string, params: unknown): Promise<T> {
  if (!/^[a-z][a-z0-9_]*$/.test(fn)) throw new Error("Nombre de RPC inválido");
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role: "authenticated" } : { role: "anon" }),
    ]);
    await tx.exec(userId ? "set local role authenticated" : "set local role anon");
    const res = await tx.query<{ r: T }>(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(params ?? {})]);
    return res.rows[0]?.r as T;
  });
}
