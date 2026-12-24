import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, ids, newInspection, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
let id: Awaited<ReturnType<typeof ids>>;
let today: string;

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  id = await ids(db);
  today = await scalar<string>(db, "select private.business_date()::text");
});

const move = (kind: string, amount_cents: number, extra: Record<string, unknown> = {}) =>
  rpc(db, "gerente", "cash_movement_create", { kind, amount_cents, description: "Prueba", ...extra });

describe("entregas de efectivo", () => {
  it("solo el jefe confirma; una observada sigue abierta hasta confirmarse", async () => {
    const before = await rpc(db, "gerente", "cash_handovers_list");
    const mov = await move("entrega_jefe", 100000);
    const h = await scalar<string>(db, "select id from cash_handovers where movement_id = $1", [mov.id]);
    await expectCode(rpc(db, "gerente", "cash_handover_confirm", { id: h }), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "cash_handovers_list"), "SIN_PERMISO");
    await expectCode(rpc(db, "jefe", "cash_handover_confirm", { id: h, status: "observada" }), "PARAMETRO_REQUERIDO");
    await expectCode(rpc(db, "jefe", "cash_handover_confirm", { id: h, status: "otra" }), "PARAMETRO_INVALIDO");

    await rpc(db, "jefe", "cash_handover_confirm", { id: h, status: "observada", notes: "Faltan $ 100" });
    const list = await rpc(db, "gerente", "cash_handovers_list");
    expect(list.open_cents).toBe(before.open_cents + 100000);
    expect(list.open.find((x: Json) => x.id === h)).toMatchObject({ status: "observada", notes: "Faltan $ 100", confirmed_at: null });

    await rpc(db, "jefe", "cash_handover_confirm", { id: h });
    const after = await rpc(db, "jefe", "cash_handovers_list");
    expect(after.open_cents).toBe(before.open_cents);
    expect(after.confirmed[0]).toMatchObject({ id: h, status: "confirmada", notes: "Faltan $ 100" });
    await expectCode(rpc(db, "jefe", "cash_handover_confirm", { id: h }), "ESTADO_INVALIDO");
  });
});

describe("resumen semanal", () => {
  it("cada día cierra con su saldo esperado y los reversos se compensan", async () => {
    await expectCode(rpc(db, "trabajador", "cash_week_summary"), "SIN_PERMISO");
    const day = async () => {
      const w = await rpc(db, "gerente", "cash_week_summary", { date: today });
      return w.boxes.find((b: Json) => b.code === "principal").days.find((d: Json) => d.date === today);
    };
    const before = await day();
    const cat = await scalar<string>(db, "select id from expense_categories where active limit 1");
    const exp = await rpc(db, "gerente", "expense_create", { category_id: cat, payment_method_id: id.cash, amount_cents: 30000, description: "Prueba" });
    expect((await day()).gastos_cents).toBe(before.gastos_cents - 30000);
    await rpc(db, "gerente", "expense_annul", { id: exp.id, reason: "Era de prueba" });
    const after = await day();
    expect(after.gastos_cents).toBe(before.gastos_cents);
    const expected = await scalar<number>(
      db,
      "select private.session_expected(s.id)::int from cash_sessions s join cash_boxes b on b.id = s.box_id where b.code = 'principal' and s.business_date = $1",
      [today],
    );
    expect(after.expected_cents).toBe(expected);
    expect(after.opening_cents + after.cobros_cents + after.gastos_cents + after.depositos_cents + after.entregas_cents + after.otros_cents).toBe(expected);
  });

  it("va de lunes a domingo", async () => {
    const w = await rpc(db, "jefe", "cash_week_summary", { date: "2026-12-20" });
    expect([w.from, w.to]).toEqual(["2026-12-14", "2026-12-20"]);
  });
});

describe("acreditaciones", () => {
  async function transfer(plate: string) {
    const insp = await rpc(db, "trabajador", "inspection_create", newInspection(plate, id.auto));
    await rpc(db, "trabajador", "inspection_record_result", { id: insp.id, result: "aprobado", defects: [] });
    const fin = await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id, idempotency_key: randomUUID(), lines: [{ method_id: id.transfer, amount_cents: insp.amount_cents, reference: "Op" }],
    });
    return scalar<string>(db, "select id from payment_lines where payment_id = $1", [fin.payment_id]);
  }

  it("acredita varias a la vez, todas o ninguna", async () => {
    const [a, b] = [await transfer("AC100AA"), await transfer("AC100AB")];
    await expectCode(rpc(db, "trabajador", "settlements_update", { line_ids: [a], settlement_status: "acreditado" }), "SIN_PERMISO");
    const before = (await rpc(db, "gerente", "settlements_list")).summary;
    await expectCode(rpc(db, "gerente", "settlements_update", { line_ids: [a, randomUUID()], settlement_status: "acreditado" }), "NO_ENCONTRADO");
    expect((await rpc(db, "gerente", "settlements_list")).summary).toEqual(before);
    const bank = await scalar<string>(db, "select id from bank_accounts limit 1");
    const res = await rpc(db, "gerente", "settlements_update", { line_ids: [a, b], settlement_status: "acreditado", bank_account_id: bank });
    expect(res.count).toBe(2);
    const after = (await rpc(db, "gerente", "settlements_list")).summary;
    expect(after.pending_cents).toBe(before.pending_cents - res.sum_cents);
    await expectCode(rpc(db, "gerente", "settlements_update", { line_ids: [a], settlement_status: "acreditado" }), "ESTADO_INVALIDO");
  });

  it("valida fechas y exige motivo para rechazar o volver atrás", async () => {
    const a = await transfer("AC100AC");
    const upd = (p: Record<string, unknown>) => rpc(db, "gerente", "settlements_update", { line_ids: [a], ...p });
    await expectCode(upd({ settlement_status: "acreditado", settled_on: "2100-01-01" }), "PARAMETRO_INVALIDO");
    await expectCode(upd({ settlement_status: "acreditado", settled_on: "2020-01-01" }), "PARAMETRO_INVALIDO");
    await expectCode(upd({ settlement_status: "rechazado" }), "PARAMETRO_REQUERIDO");
    await expectCode(rpc(db, "gerente", "settlements_update", { line_ids: [], settlement_status: "acreditado" }), "PARAMETRO_INVALIDO");
    await upd({ settlement_status: "rechazado", reason: "No llegó al banco" });
    expect((await rpc(db, "gerente", "settlements_list", { status: "rechazado" })).rows.map((r: Json) => r.id)).toContain(a);
    await upd({ settlement_status: "pendiente", reason: "Se vuelve a revisar" });
    expect(await scalar(db, "select settled_by from payment_lines where id = $1", [a])).toBeNull();
  });

  it("marca como atrasada la que superó la fecha esperada", async () => {
    const a = await transfer("AC100AD");
    await db.query("update payment_lines set expected_settlement_on = business_date - 1 where id = $1", [a]);
    const l = await rpc(db, "gerente", "settlements_list", { from: today, page_size: 100 });
    expect(l.rows.find((r: Json) => r.id === a).late).toBe(true);
    expect(l.summary.late_count).toBe(1);
  });
});

describe("rendiciones de caja chica", () => {
  const chica = async () => (await rpc(db, "gerente", "petty_cash_overview")).boxes[0];
  const report = () => rpc(db, "gerente", "petty_cash_report_create", { box_code: "caja_chica" });
  async function spend(cents: number) {
    const cat = await scalar<string>(db, "select id from expense_categories where active limit 1");
    return rpc(db, "gerente", "expense_create", { category_id: cat, payment_method_id: id.cash, amount_cents: cents, description: "Librería", box_code: "caja_chica" });
  }

  it("agrupa los gastos, los protege y los libera si se observa", async () => {
    // Deja la caja chica sin pendientes de la demo.
    if ((await chica()).pending.length) await report();
    await expectCode(report(), "SIN_GASTOS");

    await move("transferencia_entre_cajas", 50000, { target_box_code: "caja_chica" });
    const balance = (await chica()).balance_cents;
    const [a, b] = [await spend(10000), await spend(5000)];
    expect(await chica()).toMatchObject({ balance_cents: balance - 15000, pending_cents: 15000 });

    await expectCode(rpc(db, "trabajador", "petty_cash_report_create", { box_code: "caja_chica" }), "SIN_PERMISO");
    await expectCode(rpc(db, "gerente", "petty_cash_report_create", { box_code: "principal" }), "NO_ENCONTRADO");
    const r1 = await report();
    expect([r1.total_cents, r1.count, (await chica()).pending]).toEqual([15000, 2, []]);
    await expectCode(rpc(db, "gerente", "expense_annul", { id: b.id, reason: "Duplicado" }), "GASTO_RENDIDO");

    await expectCode(rpc(db, "gerente", "petty_cash_report_review", { id: r1.id, status: "aprobada" }), "SIN_PERMISO");
    await expectCode(rpc(db, "jefe", "petty_cash_report_review", { id: r1.id, status: "observada" }), "PARAMETRO_REQUERIDO");
    await rpc(db, "jefe", "petty_cash_report_review", { id: r1.id, status: "observada", notes: "Falta un ticket" });
    await rpc(db, "gerente", "expense_annul", { id: b.id, reason: "Duplicado" });

    const r2 = await report();
    expect(r2.total_cents).toBe(10000);
    await rpc(db, "jefe", "petty_cash_report_review", { id: r2.id, status: "aprobada" });
    await expectCode(rpc(db, "jefe", "petty_cash_report_review", { id: r2.id, status: "observada", notes: "Tarde" }), "ESTADO_INVALIDO");
    await expectCode(rpc(db, "gerente", "expense_annul", { id: a.id, reason: "Ya aprobado" }), "GASTO_RENDIDO");

    const reports = (await rpc(db, "jefe", "petty_cash_overview")).reports;
    expect(reports.find((r: Json) => r.id === r1.id).details).toHaveLength(2);
    expect(reports.find((r: Json) => r.id === r2.id)).toMatchObject({ status: "aprobada", total_cents: 10000 });
  });
});
