import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, rpc, scalar, USERS, type Json } from "./helpers";

let db: PGlite;
let today: string;
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const save = (extra: Record<string, unknown> = {}) => rpc(db, "gerente", "employee_save", { full_name: "Persona de Prueba", ...extra });
const find = async (id: string) => (await rpc(db, "gerente", "employees_list")).rows.find((r: Json) => r.id === id);

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  today = await scalar<string>(db, "select private.business_date()::text");
});

describe("empleados", () => {
  it("exige permisos y nunca muestra el sueldo", async () => {
    for (const fn of ["employees_list", "employee_save", "employee_end", "employee_rehire"]) {
      await expectCode(rpc(db, "trabajador", fn, {}), "SIN_PERMISO");
      await expect(rpc(db, null, fn, {})).rejects.toThrow(/permission denied/);
    }
    const list = JSON.stringify(await rpc(db, "gerente", "employees_list"));
    expect(list).not.toMatch(/salary/);
    expect(JSON.stringify(await save({ base_salary_cents: 999 }))).not.toMatch(/salary/);
    expect(await scalar(db, "select count(*)::int from employees where base_salary_cents = 999")).toBe(0);
  });

  it("normaliza los datos y evita repetir el DNI", async () => {
    const { id } = await save({ doc_number: "30.111.222", phone: "(351) 555-1234", position: "Inspector", hired_on: today });
    expect(await find(id)).toMatchObject({ doc_number: "30111222", phone: "3515551234", position: "Inspector", active: true });
    await expectCode(save({ doc_number: "30111222" }), "DUPLICADO");
    await expectCode(save({ doc_number: "123" }), "PARAMETRO_INVALIDO");
    await expectCode(save({ phone: "abc" }), "PARAMETRO_INVALIDO");
    await expectCode(save({ full_name: " " }), "PARAMETRO_REQUERIDO");
    // Editar sin cambiar el DNI no choca consigo mismo, y conserva el sueldo cargado.
    await db.query("update employees set base_salary_cents = 5000 where id = $1", [id]);
    await save({ id, full_name: "Nombre Nuevo", doc_number: "30111222" });
    expect(await find(id)).toMatchObject({ full_name: "Nombre Nuevo", position: null });
    expect(Number(await scalar(db, "select base_salary_cents from employees where id = $1", [id]))).toBe(5000);
  });

  it("un usuario se vincula a un solo empleado", async () => {
    await db.query("update employees set profile_id = null where profile_id = $1", [USERS.trabajador]);
    const free = async () => (await rpc(db, "gerente", "employees_list")).free_users.map((u: Json) => u.id);
    expect(await free()).toContain(USERS.trabajador);
    const { id } = await save({ profile_id: USERS.trabajador });
    expect((await find(id)).user_active).toBe(true);
    expect(await free()).not.toContain(USERS.trabajador);
    await expectCode(save({ profile_id: USERS.trabajador }), "DUPLICADO");
    await save({ id, profile_id: USERS.trabajador });
    await save({ id });
    expect((await find(id)).profile_id).toBeNull();
  });

  it("la baja conserva la ficha y permite reingresar", async () => {
    const hired = shift(today, -100);
    const { id } = await save({ doc_number: "28999888", hired_on: hired });
    await expectCode(rpc(db, "gerente", "employee_end", { id, ended_on: shift(today, 1) }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "gerente", "employee_end", { id, ended_on: shift(hired, -1) }), "PARAMETRO_INVALIDO");
    await rpc(db, "gerente", "employee_end", { id, ended_on: shift(today, -10), reason: "Renuncia" });
    expect(await find(id)).toMatchObject({ active: false, ended_on: shift(today, -10), end_reason: "Renuncia", doc_number: "28999888" });
    await expectCode(rpc(db, "gerente", "employee_end", { id, ended_on: today }), "ESTADO_INVALIDO");
    await expectCode(save({ id, doc_number: "28999888", hired_on: today }), "PARAMETRO_INVALIDO");

    await expectCode(rpc(db, "gerente", "employee_rehire", { id, hired_on: shift(today, -20) }), "PARAMETRO_INVALIDO");
    await rpc(db, "gerente", "employee_rehire", { id, hired_on: today });
    expect(await find(id)).toMatchObject({ active: true, hired_on: today, ended_on: null, end_reason: null });
    await expectCode(rpc(db, "gerente", "employee_rehire", { id, hired_on: today }), "ESTADO_INVALIDO");
    expect(await scalar(db, "select count(*)::int from audit_log where entity = 'employees' and entity_id = $1", [id])).toBe(3);
  });
});
