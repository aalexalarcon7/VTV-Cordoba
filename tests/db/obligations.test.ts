import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, ids, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
let id: Awaited<ReturnType<typeof ids>>;
let today: string;
let category: string;
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  id = await ids(db);
  today = await scalar<string>(db, "select private.business_date()::text");
  category = await scalar<string>(db, "select id from expense_categories where active order by sort limit 1");
});

const save = (extra: Record<string, unknown> = {}) =>
  rpc(db, "gerente", "obligation_save", { name: "Prueba", category_id: category, amount_cents: 100000, due_on: today, ...extra });
const pending = async (key: string, value: string) => (await rpc(db, "gerente", "obligations_overview")).pending.filter((o: Json) => o[key] === value);
const boxBalance = (code: string) => scalar<string>(db, "select private.box_balance(id) from cash_boxes where code = $1", [code]).then(Number);

describe("pagos y vencimientos", () => {
  it("exige permisos y valida los datos", async () => {
    for (const fn of ["obligations_overview", "obligations_history", "obligation_save", "obligation_pay", "obligation_unpay", "obligation_cancel", "obligation_series_update", "obligation_series_end"]) {
      await expectCode(rpc(db, "trabajador", fn, {}), "SIN_PERMISO");
      await expect(rpc(db, null, fn, {})).rejects.toThrow(/permission denied/);
    }
    await expectCode(save({ amount_cents: 0 }), "PARAMETRO_INVALIDO");
    await expectCode(save({ name: " " }), "PARAMETRO_REQUERIDO");
    await expectCode(save({ category_id: id.auto }), "PARAMETRO_INVALIDO");
    await expectCode(save({ every_months: 5 }), "PARAMETRO_INVALIDO");
    await expectCode(save({ every_months: 1, due_on: shift(today, -40) }), "PARAMETRO_INVALIDO");
  });

  it("al pagar en efectivo registra el gasto y descuenta de la caja elegida", async () => {
    const o = await save({ name: "Luz", amount_cents: null });
    const before = await boxBalance("principal");
    const paid = await rpc(db, "gerente", "obligation_pay", { id: o.id, amount_cents: 45000, payment_method_id: id.cash });
    expect(paid.status).toBe("pagada");
    expect(await boxBalance("principal")).toBe(before - 45000);
    const expense = (await db.query<Json>("select * from expenses where id = $1", [paid.paid_expense_id])).rows[0]!;
    expect(expense).toMatchObject({ source: "obligacion", source_id: o.id, status: "vigente" });
    expect(expense.description).toMatch(/^Luz \(vto\. \d{2}\/\d{2}\/\d{4}\)$/);
    await expectCode(rpc(db, "gerente", "obligation_pay", { id: o.id, amount_cents: 45000, payment_method_id: id.cash }), "ESTADO_INVALIDO");
    await expectCode(rpc(db, "gerente", "expense_annul", { id: expense.id, reason: "No va" }), "OPERACION_NO_PERMITIDA");

    // Deshacer: vuelve la plata a la caja, el gasto queda anulado y el pago pendiente.
    await rpc(db, "gerente", "obligation_unpay", { id: o.id, reason: "Era de otro mes" });
    expect(await boxBalance("principal")).toBe(before);
    expect(await scalar(db, "select status from expenses where id = $1", [expense.id])).toBe("anulado");
    expect(await pending("id", o.id)).toHaveLength(1);
    await expectCode(rpc(db, "gerente", "obligation_unpay", { id: o.id, reason: "Otra vez" }), "ESTADO_INVALIDO");
  });

  it("si el pago no se puede registrar, no cambia nada", async () => {
    const o = await save();
    await expectCode(rpc(db, "gerente", "obligation_pay", { id: o.id, amount_cents: 100, payment_method_id: id.transfer, business_date: shift(today, 1) }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "gerente", "obligation_pay", { id: o.id, payment_method_id: id.transfer }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "gerente", "obligation_pay", { id: o.id, amount_cents: 100, payment_method_id: id.current }), "PARAMETRO_INVALIDO");
    expect(await pending("id", o.id)).toHaveLength(1);
    expect(Number(await scalar(db, "select count(*) from expenses where source_id = $1", [o.id]))).toBe(0);
    await rpc(db, "gerente", "obligation_pay", { id: o.id, amount_cents: 100, payment_method_id: id.transfer, business_date: shift(today, -1) });
    const row = (await rpc(db, "gerente", "obligations_history", { page_size: 100 })).rows.find((r: Json) => r.id === o.id);
    expect(row).toMatchObject({ status: "pagada", paid_on: shift(today, -1), amount_cents: 100, box: null });
  });

  it("los que se repiten generan cada vencimiento una sola vez, aunque no se pague", async () => {
    const o = await save({ name: "Alquiler", every_months: 1 });
    const first = await pending("series_id", o.series_id);
    expect(first[0].due_on).toBe(today);
    expect(first.length).toBeGreaterThanOrEqual(2); // 45 días de anticipación
    expect(await pending("series_id", o.series_id)).toHaveLength(first.length);

    // Mover una fecha no hace que se vuelva a crear.
    await rpc(db, "gerente", "obligation_save", { id: first[1].id, name: "Alquiler", category_id: category, amount_cents: 100000, due_on: shift(first[1].due_on, 2) });
    expect(await pending("series_id", o.series_id)).toHaveLength(first.length);

    // La anual muestra el primero aunque falte mucho, y nada más.
    const yearly = await save({ name: "Seguro", every_months: 12, due_on: shift(today, 200) });
    expect(await pending("series_id", yearly.series_id)).toHaveLength(1);
  });

  it("fin de mes no se corre al 28", async () => {
    const series = await scalar<string>(
      db,
      "insert into obligation_series (name, category_id, every_months, first_due_on) values ('Fin de mes', $1, 1, (date_trunc('month', $2::date) - interval '1 year')::date + 30) returning id",
      [category, `${Number(today.slice(0, 4))}-01-01`],
    );
    await rpc(db, "gerente", "obligations_overview");
    const days = await db.query<{ d: string; last: string }>(
      "select extract(day from due_on)::text d, extract(day from date_trunc('month', due_on) + interval '1 month - 1 day')::text last from payment_obligations where series_id = $1",
      [series],
    );
    expect(days.rows.length).toBeGreaterThan(11);
    for (const r of days.rows) expect(r.d).toBe(r.last);
  });

  it("cambiar o terminar la repetición respeta lo vencido", async () => {
    const o = await save({ name: "Internet", every_months: 1 });
    await db.query("update payment_obligations set due_on = due_on - 5 where id = $1", [o.id]);
    await rpc(db, "gerente", "obligation_series_update", { id: o.series_id, name: "Internet fibra", category_id: category, amount_cents: 250000 });
    const rows = await pending("series_id", o.series_id);
    expect(rows.map((r: Json) => Number(r.amount_cents))).toEqual([100000, ...rows.slice(1).map(() => 250000)]);
    expect(rows.length).toBeGreaterThan(1);

    await rpc(db, "gerente", "obligation_series_end", { id: o.series_id });
    expect((await pending("series_id", o.series_id)).map((r: Json) => r.id)).toEqual([o.id]);
    await expectCode(rpc(db, "gerente", "obligation_series_end", { id: o.series_id }), "ESTADO_INVALIDO");
  });

  it("cancelar pide motivo y saca el pago de pendientes", async () => {
    const o = await save();
    await expectCode(rpc(db, "gerente", "obligation_cancel", { id: o.id }), "PARAMETRO_REQUERIDO");
    await rpc(db, "gerente", "obligation_cancel", { id: o.id, reason: "Cargado dos veces" });
    expect(await pending("id", o.id)).toHaveLength(0);
    await expectCode(rpc(db, "gerente", "obligation_pay", { id: o.id, amount_cents: 100, payment_method_id: id.transfer }), "ESTADO_INVALIDO");
  });
});
