import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, type RoleCode } from "@/lib/auth/permissions";
import { callRpcAs } from "@/server/db/pglite-loader";
import { USERS, expectCode, rpc, scalar } from "./helpers";

let db: PGlite;

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
});

async function asUser(sql: string, user: string) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
    await tx.exec("set local role authenticated");
    return tx.query(sql);
  });
}

describe("catálogo de permisos", () => {
  it("la base y la aplicación definen los mismos permisos", async () => {
    const rows = await db.query<{ code: string }>("select code from permissions order by code");
    expect(rows.rows.map((r) => r.code)).toEqual(Object.keys(PERMISSIONS).sort());
  });

  it("los roles tienen la asignación inicial documentada", async () => {
    for (const role of Object.keys(DEFAULT_ROLE_PERMISSIONS) as RoleCode[]) {
      const rows = await db.query<{ c: string }>("select permission_code c from role_permissions where role_code = $1 order by 1", [role]);
      expect(rows.rows.map((r) => r.c)).toEqual([...DEFAULT_ROLE_PERMISSIONS[role]].sort());
    }
  });
});

describe("autorización en la base de datos", () => {
  it("un usuario anónimo no obtiene sesión ni datos", async () => {
    await expect(callRpcAs(db, null, "session_me", {})).rejects.toThrow(/permission denied/);
  });

  it("un trabajador no accede a caja, gastos ni usuarios", async () => {
    await expectCode(rpc(db, "trabajador", "cash_overview"), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "expenses_list"), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "users_list"), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "inspections_list", { scope: "todas" }), "SIN_PERMISO");
  });

  it("el dashboard de un trabajador no incluye finanzas", async () => {
    const d = await rpc(db, "trabajador", "dashboard_summary");
    expect(d.finance).toBeNull();
    expect(d.series.every((s: { income_cents: unknown }) => s.income_cents === null)).toBe(true);
  });

  it("nadie escribe tablas directamente: todo pasa por RPC", async () => {
    await expect(asUser("update profiles set role_code = 'jefe'", USERS.trabajador)).rejects.toThrow(/permission denied/);
    await expect(asUser("insert into cash_movements (box_id) values (gen_random_uuid())", USERS.jefe)).rejects.toThrow(/permission denied/);
    await expect(asUser("select * from inspections", USERS.jefe)).rejects.toThrow(/permission denied/);
  });

  it("los perfiles visibles se limitan al propio salvo para administradores", async () => {
    const own = await asUser("select id from profiles", USERS.trabajador);
    expect(own.rows).toHaveLength(1);
    const all = await asUser("select id from profiles", USERS.jefe);
    expect(all.rows.length).toBeGreaterThan(1);
  });

  it("no permite auto-modificar el rol ni dejar la planta sin jefe", async () => {
    await expectCode(rpc(db, "jefe", "users_update", { id: USERS.jefe, role_code: "trabajador" }), "OPERACION_NO_PERMITIDA");
    await expectCode(rpc(db, "gerente", "users_update", { id: USERS.trabajador, role_code: "jefe" }), "SIN_PERMISO");
  });

  it("un usuario desactivado pierde el acceso de inmediato", async () => {
    await rpc(db, "jefe", "users_update", { id: USERS.trabajador2, active: false });
    expect(await rpc(db, "trabajador2", "session_me")).toBeNull();
    await expectCode(rpc(db, "trabajador2", "inspection_catalog"), "NO_AUTENTICADO");
    await rpc(db, "jefe", "users_update", { id: USERS.trabajador2, active: true });
  });

  it("las tarifas no se editan: un cambio es una versión nueva", async () => {
    await expect(db.query("update tariffs set amount_cents = 1")).rejects.toThrow(/REGISTRO_INMUTABLE|no se modifican/);
    expect(await scalar(db, "select count(*)::int from audit_log where entity = 'tariffs'")).toBeGreaterThan(0);
  });
});
