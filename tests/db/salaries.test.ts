import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, ids, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
let id: Awaited<ReturnType<typeof ids>>;
let today: string;
let month: string;
let previous: string;
let category: string;

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  id = await ids(db);
  today = await scalar<string>(db, "select private.business_date()::text");
  month = `${today.slice(0, 7)}-01`;
  previous = await scalar<string>(db, "select ($1::date - interval '1 month')::date::text", [month]);
  category = await scalar<string>(db, "select id from expense_categories where code = 'sueldos'");
});

const employee = async (name: string) => (await rpc(db, "jefe", "employee_save", { full_name: name, hired_on: "2025-01-01" })).id as string;
const rate = (employee_id: string, pay_period: string, amount_cents: number, m = month) => rpc(db, "jefe", "salary_rate_save", { employee_id, pay_period, amount_cents, month: m });
const pay = (employee_id: string, extra: Record<string, unknown> = {}) =>
  rpc(db, "jefe", "salary_pay", { employee_id, concept: "sueldo", amount_cents: 100000, month, category_id: category, payment_method_id: id.transfer, ...extra });
const row = async (employee_id: string, m = month) => (await rpc(db, "jefe", "salaries_overview", { month: m })).employees.find((e: Json) => e.id === employee_id);
const boxBalance = () => scalar<string>(db, "select private.box_balance(id) from cash_boxes where code = 'principal'").then(Number);

describe("sueldos", () => {
  it("solo los ve y gestiona el jefe", async () => {
    for (const fn of ["salaries_overview", "salary_rate_save", "salary_pay", "salary_annul"]) {
      await expectCode(rpc(db, "gerente", fn, {}), "SIN_PERMISO");
      await expectCode(rpc(db, "trabajador", fn, {}), "SIN_PERMISO");
      await expect(rpc(db, null, fn, {})).rejects.toThrow(/permission denied/);
    }
  });

  it("calcula lo que falta según la forma de pago y descuenta adelantos", async () => {
    const e = await employee("Mensual Prueba");
    expect(await row(e)).toMatchObject({ pay_period: null, expected_cents: null, remaining_cents: null });
    await rate(e, "mensual", 1000000);
    await pay(e, { concept: "adelanto", amount_cents: 300000 });
    await pay(e, { concept: "bono", amount_cents: 50000 });
    expect(await row(e)).toMatchObject({ expected_cents: 1000000, advance_cents: 300000, extra_cents: 50000, remaining_cents: 700000 });
    await pay(e, { amount_cents: 700000 });
    expect((await row(e)).remaining_cents).toBe(0);

    await rate(e, "quincenal", 400000);
    expect((await row(e)).expected_cents).toBe(800000);
    await rate(e, "jornal", 50000);
    await pay(e, { days: 4.5, amount_cents: 225000 });
    expect(await row(e)).toMatchObject({ expected_cents: null, remaining_cents: null, days: 4.5 });
  });

  it("un aumento no cambia los meses anteriores", async () => {
    const e = await employee("Aumento Prueba");
    await rate(e, "mensual", 1000000, previous);
    expect((await row(e)).rate_cents).toBe(1000000);
    await rate(e, "mensual", 1500000);
    expect((await row(e, previous)).rate_cents).toBe(1000000);
    expect((await row(e)).rate_cents).toBe(1500000);
  });

  it("el gasto sale de la caja y no revela a quién corresponde", async () => {
    const e = await employee("Nombre Reservado");
    const before = await boxBalance();
    const p = await pay(e, { payment_method_id: id.cash, notes: "Dato privado" });
    expect(await boxBalance()).toBe(before - 100000);
    const forManager = JSON.stringify([
      await rpc(db, "gerente", "expenses_list", { page_size: 100 }),
      await rpc(db, "gerente", "cash_overview"),
      await rpc(db, "gerente", "employees_list").then((l: Json) => l.positions),
    ]);
    expect(forManager).toContain("Pago al personal");
    expect(forManager).not.toMatch(/Nombre Reservado|Dato privado/);

    await expectCode(rpc(db, "jefe", "expense_annul", { id: p.expense_id, reason: "Desde gastos" }), "OPERACION_NO_PERMITIDA");
    await expectCode(rpc(db, "jefe", "salary_annul", { id: p.id }), "PARAMETRO_REQUERIDO");
    await rpc(db, "jefe", "salary_annul", { id: p.id, reason: "Era para otra persona" });
    expect(await boxBalance()).toBe(before);
    expect((await row(e)).salary_cents).toBe(0);
    expect(await scalar(db, "select annul_reason from expenses where id = $1", [p.expense_id])).not.toContain("otra persona");
    await expectCode(rpc(db, "jefe", "salary_annul", { id: p.id, reason: "Otra vez" }), "ESTADO_INVALIDO");
  });

  it("valida los datos y no deja nada a medias", async () => {
    const e = await employee("Validaciones Prueba");
    const count = () => scalar<number>(db, "select count(*)::int from expenses");
    const before = await count();
    await expectCode(pay(e, { concept: "regalo" }), "PARAMETRO_INVALIDO");
    await expectCode(pay(e, { amount_cents: 0 }), "PARAMETRO_INVALIDO");
    await expectCode(pay(e, { month: "2999-01-01" }), "PARAMETRO_INVALIDO");
    await expectCode(pay(e, { month: "2026-99-01" }), "PARAMETRO_INVALIDO");
    await expectCode(pay(e, { paid_on: "2999-01-01" }), "PARAMETRO_INVALIDO");
    await expectCode(pay(e, { days: 40 }), "PARAMETRO_INVALIDO");
    await expectCode(rate(e, "semanal", 1000), "PARAMETRO_INVALIDO");
    await expectCode(rate(e, "mensual", 0), "PARAMETRO_INVALIDO");
    expect(await count()).toBe(before);
  });

  it("quien se fue aparece solo en los meses que trabajó o cobró", async () => {
    const e = await employee("Baja Prueba");
    const last = await scalar<string>(db, "select ($1::date - 1)::text", [month]);
    await rpc(db, "jefe", "employee_end", { id: e, ended_on: last });
    expect(await row(e)).toBeUndefined();
    expect(await row(e, previous)).toMatchObject({ ended_on: last });
    await pay(e, { concept: "otro" });
    expect(await row(e)).toMatchObject({ extra_cents: 100000 });
  });
});
