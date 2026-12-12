import "server-only";
import type { PGlite } from "@electric-sql/pglite";
import { createPgliteDatabase } from "./pglite-loader";

const g = globalThis as typeof globalThis & { __vtvDemoDb?: Promise<PGlite> };

/** Instancia única por proceso (sobrevive a recargas en desarrollo). */
export function getDemoDb(): Promise<PGlite> {
  if (!g.__vtvDemoDb) {
    g.__vtvDemoDb = createPgliteDatabase({ demoData: true }).catch((error) => {
      g.__vtvDemoDb = undefined;
      throw error;
    });
  }
  return g.__vtvDemoDb;
}

export const DEMO_USERS = [
  { id: "00000000-0000-4000-a000-000000000001", name: "Laura Méndez", role: "Jefe" },
  { id: "00000000-0000-4000-a000-000000000002", name: "Diego Ferreyra", role: "Gerente" },
  { id: "00000000-0000-4000-a000-000000000003", name: "Sofía Paz", role: "Trabajador" },
  { id: "00000000-0000-4000-a000-000000000004", name: "Martín Ríos", role: "Trabajador" },
] as const;
