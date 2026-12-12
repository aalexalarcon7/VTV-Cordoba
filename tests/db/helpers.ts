import type { PGlite } from "@electric-sql/pglite";
import { expect } from "vitest";
import { callRpcAs } from "@/server/db/pglite-loader";

export const USERS = {
  jefe: "00000000-0000-4000-a000-000000000001",
  gerente: "00000000-0000-4000-a000-000000000002",
  trabajador: "00000000-0000-4000-a000-000000000003",
  trabajador2: "00000000-0000-4000-a000-000000000004",
} as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export function rpc(db: PGlite, user: keyof typeof USERS | null, fn: string, params: unknown = {}) {
  return callRpcAs<Json>(db, user ? USERS[user] : null, fn, params);
}

/** Verifica que la RPC falle con el código de negocio (HINT) esperado. */
export async function expectCode(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (error) {
    expect((error as { hint?: string }).hint ?? (error as Error).message).toBe(code);
    return;
  }
  throw new Error(`Se esperaba el error ${code} y la operación se completó`);
}

export async function scalar<T = Json>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const res = await db.query<Record<string, T>>(sql, params);
  return Object.values(res.rows[0] ?? {})[0] as T;
}

export async function ids(db: PGlite) {
  const one = async (sql: string) => scalar<string>(db, sql);
  return {
    auto: await one("select id from vehicle_categories where code = 'AUTO'"),
    cash: await one("select id from payment_methods where code = 'efectivo'"),
    transfer: await one("select id from payment_methods where code = 'transferencia'"),
    card: await one("select id from payment_methods where code = 'tarjeta'"),
    current: await one("select id from payment_methods where code = 'cuenta_corriente'"),
    debit: await one("select id from financing_plans where code = 'debito'"),
    account: await one("select id from customer_accounts order by name limit 1"),
    defect: await one("select id from defect_catalog where code = 'FRE-01'"),
  };
}

export function newInspection(plate: string, categoryId: string, extra: Record<string, unknown> = {}) {
  return {
    plate,
    category_id: categoryId,
    vehicle: { brand: "Marca", model: "Modelo", year: 2018 },
    owner: { doc_number: String(10000000 + Math.floor(Math.random() * 80000000)), full_name: "Titular de prueba" },
    ...extra,
  };
}
