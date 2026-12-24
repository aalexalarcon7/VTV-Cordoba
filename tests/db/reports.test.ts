import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
let today: string;
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const sum = (rows: Json[], key: string) => rows.reduce((s, r) => s + Number(r[key]), 0);

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  today = await scalar<string>(db, "select private.business_date()::text");
});

describe("reportes", () => {
  it("exige permiso y valida el rango", async () => {
    await expectCode(rpc(db, "trabajador", "report_summary"), "SIN_PERMISO");
    await expect(rpc(db, null, "report_summary")).rejects.toThrow(/permission denied/);
    await expectCode(rpc(db, "gerente", "report_summary", { from: "2026-02-10", to: "2026-02-01" }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "gerente", "report_summary", { from: shift(today, 1) }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "gerente", "report_summary", { from: shift(today, -400) }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "gerente", "report_summary", { from: "2026-02-31" }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "gerente", "report_summary", { compare: "otro" }), "PARAMETRO_INVALIDO");
  });

  it("elige el período de comparación", async () => {
    const prev = async (from: string, to: string, mode = "anterior") => {
      const r = await db.query<{ f: string; t: string }>("select prev_from::text f, prev_to::text t from private.report_previous_range($1, $2, $3)", [from, to, mode]);
      return [r.rows[0]!.f, r.rows[0]!.t];
    };
    expect(await prev("2026-03-01", "2026-03-31")).toEqual(["2026-02-01", "2026-02-28"]);
    expect(await prev("2026-04-01", "2026-06-30")).toEqual(["2026-01-01", "2026-03-31"]);
    expect(await prev("2026-01-01", "2026-12-31")).toEqual(["2025-01-01", "2025-12-31"]);
    expect(await prev("2026-05-01", "2026-05-10")).toEqual(["2026-04-01", "2026-04-10"]);
    expect(await prev("2026-03-01", "2026-03-30")).toEqual(["2026-02-01", "2026-02-28"]);
    expect(await prev("2026-05-05", "2026-05-11")).toEqual(["2026-04-28", "2026-05-04"]);
    expect(await prev("2026-05-05", "2026-05-11", "anio")).toEqual(["2025-05-05", "2025-05-11"]);
    expect(await prev("2029-02-01", "2029-02-28", "anio")).toEqual(["2028-02-01", "2028-02-29"]);
  });

  it("los desgloses suman lo mismo que los totales y que el panel", async () => {
    for (const [from, bucket] of [[shift(today, -29), "day"], [shift(today, -60), "week"], [shift(today, -300), "month"]] as const) {
      const r = await rpc(db, "gerente", "report_summary", { from, to: today });
      const panel = await rpc(db, "gerente", "dashboard_summary", { from, to: today });
      expect(r.bucket).toBe(bucket);
      expect(r.current.inspections.total).toBeGreaterThan(0);
      expect(r.current.inspections.total).toBe(panel.inspections.total);
      expect(Number(r.current.income_cents)).toBe(Number(panel.finance.income_cents));
      expect(Number(r.current.expenses_cents)).toBe(Number(panel.finance.expenses_cents));
      for (const rows of [r.by_category, r.by_line, r.series]) expect(sum(rows, "count")).toBe(r.current.inspections.total);
      for (const rows of [r.by_category, r.by_line]) {
        expect(sum(rows, "prev_count")).toBe(r.previous.inspections.total);
        expect(sum(rows, "aprobado")).toBe(r.current.inspections.aprobado);
      }
      expect(sum(r.by_category, "income_cents") + Number(r.other_income_cents)).toBe(Number(r.current.income_cents));
      expect(sum(r.income_by_method, "amount_cents")).toBe(Number(r.current.income_cents));
      expect(sum(r.series, "income_cents")).toBe(Number(r.current.income_cents));
      expect(sum(r.expenses_by_category, "amount_cents")).toBe(Number(r.current.expenses_cents));
      expect(sum(r.series, "expenses_cents")).toBe(Number(r.current.expenses_profit_cents));
      expect(r.series[0].from).toBe(from);
      expect(r.series.at(-1).to).toBe(today);
    }
  });

  it("separa los gastos que no afectan el resultado y descarta los anulados", async () => {
    const cat = await scalar<string>(db, "insert into expense_categories (code, name, affects_profit) values ('retiro_prueba', 'Retiro de prueba', false) returning id");
    const transfer = await scalar<string>(db, "select id from payment_methods where code = 'transferencia'");
    const before = await rpc(db, "jefe", "report_summary", { from: today, to: today });
    const add = () => rpc(db, "jefe", "expense_create", { category_id: cat, amount_cents: 70000, description: "Prueba", payment_method_id: transfer, business_date: today });
    const annulled = await add();
    await rpc(db, "jefe", "expense_annul", { id: annulled.id, reason: "Carga duplicada" });
    await add();
    const after = await rpc(db, "jefe", "report_summary", { from: today, to: today });
    expect(Number(after.current.expenses_cents) - Number(before.current.expenses_cents)).toBe(70000);
    expect(after.current.expenses_profit_cents).toBe(before.current.expenses_profit_cents);
  });

  it("sin permiso financiero no devuelve importes", async () => {
    await db.query("delete from role_permissions where role_code = 'gerente' and permission_code = 'dashboard.finanzas'");
    const r = await rpc(db, "gerente", "report_summary");
    expect(r).toMatchObject({ finance: false, income_by_method: null, expenses_by_category: null, other_income_cents: null });
    expect(Object.keys(r.current)).toEqual(["inspections"]);
    expect(JSON.stringify(r)).not.toMatch(/_cents":\s*\d/);
  });
});
