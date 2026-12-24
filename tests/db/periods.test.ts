import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, ids, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
let id: Awaited<ReturnType<typeof ids>>;
let month: string; // primer día del mes anterior
let day: string; // una fecha con actividad dentro de ese mes
let category: string;
const overview = (m?: string) => rpc(db, "jefe", "period_overview", { month: m });
const check = async (key: string) => (await overview(month)).selected.checks.find((c: Json) => c.key === key);
const expense = (extra: Record<string, unknown> = {}) =>
  rpc(db, "jefe", "expense_create", { category_id: category, payment_method_id: id.transfer, amount_cents: 5000, description: "Prueba", business_date: day, ...extra });

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  id = await ids(db);
  month = await scalar<string>(db, "select (date_trunc('month', private.business_date()) - interval '1 month')::date::text");
  day = await scalar<string>(db, "select (date_trunc('month', private.business_date())::date - 1)::text");
  category = await scalar<string>(db, "select id from expense_categories where affects_profit and active order by sort limit 1");
});

describe("cierre de mes", () => {
  it("solo lo usa el jefe", async () => {
    for (const fn of ["period_overview", "period_close_month", "period_reopen_month"]) {
      await expectCode(rpc(db, "gerente", fn, {}), "SIN_PERMISO");
      await expectCode(rpc(db, "trabajador", fn, {}), "SIN_PERMISO");
      await expect(rpc(db, null, fn, {})).rejects.toThrow(/permission denied/);
    }
  });

  it("propone el mes más antiguo sin cerrar y nunca el mes en curso", async () => {
    const o = await overview();
    const oldest = o.months.at(-1).month;
    expect(o.selected.month).toBe(oldest);
    expect(o.months.map((m: Json) => m.month)).not.toContain(o.current_month);
    expect((await overview(o.current_month)).selected.month).toBe(oldest);
    await expectCode(rpc(db, "jefe", "period_close_month", { month: o.current_month }), "PARAMETRO_INVALIDO");
    await expectCode(overview("2026-99-01"), "PARAMETRO_INVALIDO");
  });

  it("los totales coinciden con Reportes", async () => {
    const o = await overview(month);
    const report = await rpc(db, "jefe", "report_summary", { from: month, to: o.selected.ends_on });
    expect(o.selected.summary).toEqual(report.current);
  });

  it("avisa lo pendiente del mes y solo una caja abierta impide cerrar", async () => {
    await rpc(db, "jefe", "obligation_save", { name: "Impuesto", category_id: category, amount_cents: 7000, due_on: day });
    expect(await check("pagos_vencidos")).toMatchObject({ count: 1, amount_cents: 7000, blocking: false });

    await db.query("update inspections set status = 'pendiente_cobro' where id = (select id from inspections where business_date = $1 and status = 'finalizada' limit 1)", [day]);
    expect(await check("cobros_pendientes")).toMatchObject({ count: 1, blocking: false });

    await db.query("update cash_sessions set status = 'abierta', closed_at = null, counted_cents = null where business_date = $1", [day]);
    expect(await check("cajas_abiertas")).toMatchObject({ count: 1, blocking: true, dates: [day] });
    await expectCode(rpc(db, "jefe", "period_close_month", { month }), "CAJA_ABIERTA");

    const expected = Number(await scalar(db, "select private.session_expected(id) from cash_sessions where business_date = $1", [day]));
    await rpc(db, "jefe", "cash_session_close", { date: day, counted_cents: expected + 300 });
    expect(await check("cajas_abiertas")).toBeUndefined();
    expect(await check("diferencias")).toMatchObject({ count: 1, amount_cents: 300 });
  });

  it("cerrar congela los totales y bloquea las fechas del mes", async () => {
    const manual = await expense();
    const before = (await overview(month)).selected.summary;
    await rpc(db, "jefe", "period_close_month", { month });
    const closed = (await overview(month)).selected;
    expect(closed).toMatchObject({ status: "cerrado", summary: before });
    expect(closed.closed_by).toBeTruthy();
    expect((await overview(month)).months.find((m: Json) => m.month === month)).toMatchObject({ status: "cerrado", summary: before });

    await expectCode(expense(), "PERIODO_CERRADO");
    await expectCode(rpc(db, "jefe", "expense_annul", { id: manual.id, reason: "Era de otro mes" }), "PERIODO_CERRADO");
    await expectCode(rpc(db, "jefe", "period_close_month", { month }), "PERIODO_CERRADO");
    expect((await expense({ business_date: undefined })).status).toBe("vigente");
  });

  it("reabrir pide motivo, permite corregir y al volver a cerrar actualiza los totales", async () => {
    await expectCode(rpc(db, "jefe", "period_reopen_month", { month }), "PARAMETRO_REQUERIDO");
    await expectCode(rpc(db, "jefe", "period_reopen_month", { month, reason: "eh" }), "PARAMETRO_INVALIDO");
    const old = (await overview(month)).selected.summary;
    await rpc(db, "jefe", "period_reopen_month", { month, reason: "Faltó una factura" });
    expect((await overview(month)).selected).toMatchObject({ status: "reabierto", reopen_reason: "Faltó una factura" });
    await expectCode(rpc(db, "jefe", "period_reopen_month", { month, reason: "Otra vez" }), "ESTADO_INVALIDO");

    await expense();
    await rpc(db, "jefe", "period_close_month", { month });
    const again = (await overview(month)).selected;
    expect(again.status).toBe("cerrado");
    expect(Number(again.summary.expenses_cents)).toBe(Number(old.expenses_cents) + 5000);
  });
});
