import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, ids, newInspection, rpc, scalar, USERS, type Json } from "./helpers";

let db: PGlite;
let id: Awaited<ReturnType<typeof ids>>;
let account: string;

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  id = await ids(db);
});

beforeEach(async () => {
  account = (await rpc(db, "gerente", "customer_account_save", { name: `Flota ${randomUUID().slice(0, 8)}` })).id;
  await rpc(db, "jefe", "settings_update", { key: "cuentas.plazo_pago_dias", value: 30 });
});

/** Cargo directo en el libro con antigüedad controlada. */
const charge = (cents: number, daysAgo: number) =>
  db.query(
    `insert into account_entries (account_id, business_date, kind, amount_cents, created_by)
     values ($1, private.business_date() - $2::int, 'cargo', $3, $4)`,
    [account, daysAgo, cents, USERS.jefe],
  );
const pay = (cents: number, extra: Record<string, unknown> = {}) =>
  rpc(db, "gerente", "account_payment_create", { account_id: account, method_id: id.cash, amount_cents: cents, idempotency_key: randomUUID(), ...extra });
const status = async () => (await rpc(db, "gerente", "customer_accounts_list")).find((a: Json) => a.id === account);
const statement = (extra: Record<string, unknown> = {}) => rpc(db, "gerente", "customer_account_statement", { id: account, ...extra });
const cashToday = () =>
  scalar<number>(
    db,
    `select private.session_expected(s.id)::int from cash_sessions s join cash_boxes b on b.id = s.box_id and b.code = 'principal'
     where s.business_date = private.business_date()`,
  );
const income = async () => (await rpc(db, "jefe", "dashboard_summary")).finance.income_cents as number;

describe("pagos de cuenta corriente", () => {
  it("exige permiso", async () => {
    await expectCode(rpc(db, "trabajador", "account_payment_create", { account_id: account }), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "account_payment_annul", { id: randomUUID(), reason: "motivo" }), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "customer_account_statement", { id: account }), "SIN_PERMISO");
    await expect(rpc(db, null, "customer_account_statement", { id: account })).rejects.toThrow(/permission denied/);
  });

  it("en efectivo baja la deuda y entra a la caja; anularlo revierte ambas cosas", async () => {
    await charge(100000, 5);
    const cash = await cashToday();
    const res = await pay(40000);
    expect(res.balance_cents).toBe(60000);
    expect((await status()).balance_cents).toBe(60000);
    expect(await cashToday()).toBe(cash + 40000);

    await expectCode(rpc(db, "gerente", "account_payment_annul", { id: res.payment_id, reason: "no" }), "PARAMETRO_INVALIDO");
    await rpc(db, "gerente", "account_payment_annul", { id: res.payment_id, reason: "Cargado por error" });
    expect((await status()).balance_cents).toBe(100000);
    expect(await cashToday()).toBe(cash);
    await expectCode(rpc(db, "gerente", "account_payment_annul", { id: res.payment_id, reason: "Cargado por error" }), "ESTADO_INVALIDO");
    expect((await statement()).entries.map((e: Json) => [e.kind, e.balance_cents, e.reversed])).toEqual([
      ["cargo", 100000, false],
      ["pago", 60000, true],
      ["reverso", 100000, false],
    ]);
  });

  it("por transferencia no toca la caja y queda pendiente de acreditar", async () => {
    await charge(100000, 1);
    const cash = await cashToday();
    const res = await pay(100000, { method_id: id.transfer, reference: "Op. 1" });
    expect(await cashToday()).toBe(cash);
    expect(await scalar(db, "select settlement_status from payment_lines where payment_id = $1", [res.payment_id])).toBe("pendiente");
  });

  it("reintentar con la misma clave no duplica", async () => {
    await charge(100000, 1);
    const key = randomUUID();
    const a = await pay(100000, { idempotency_key: key });
    const b = await pay(100000, { idempotency_key: key });
    expect([b.payment_id, b.replayed, b.balance_cents]).toEqual([a.payment_id, true, 0]);
  });

  it("pagar de más exige confirmación y deja saldo a favor", async () => {
    await charge(50000, 1);
    await expectCode(pay(60000), "SUPERA_SALDO");
    expect((await pay(60000, { allow_credit: true })).balance_cents).toBe(-10000);
    await expectCode(pay(0), "PARAMETRO_INVALIDO");
  });

  it("no se puede pagar ni corregir con cuenta corriente", async () => {
    await charge(50000, 1);
    await expectCode(pay(50000, { method_id: id.current, customer_account_id: account }), "PARAMETRO_INVALIDO");
    const ok = await pay(50000);
    const line = await scalar<string>(db, "select id from payment_lines where payment_id = $1", [ok.payment_id]);
    await expectCode(
      rpc(db, "jefe", "payment_correct_method", { line_id: line, method_id: id.current, customer_account_id: account, reason: "prueba" }),
      "PARAMETRO_INVALIDO",
    );
    expect((await status()).balance_cents).toBe(0);
  });

  it("el servicio cuenta como ingreso una sola vez: al cobrarlo, no al pagar la cuenta", async () => {
    const before = await income();
    const insp = await rpc(db, "trabajador", "inspection_create", newInspection("AC900AA", id.auto));
    await rpc(db, "trabajador", "inspection_record_result", { id: insp.id, result: "aprobado", defects: [] });
    await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id, idempotency_key: randomUUID(), lines: [{ method_id: id.current, customer_account_id: account, amount_cents: insp.amount_cents }],
    });
    expect(await income()).toBe(before + insp.amount_cents);
    await pay(insp.amount_cents);
    expect(await income()).toBe(before + insp.amount_cents);
    const st = await statement();
    expect([st.entries[0].plate, st.entries[0].inspection_number, st.closing_cents]).toEqual(["AC900AA", insp.number, 0]);
  });

  it("el recargo de financiación es ingreso pero no cancela deuda", async () => {
    await db.query("update financing_plans set surcharge_bps = 1000 where id = $1", [id.debit]);
    await charge(100000, 1);
    const before = await income();
    const res = await pay(50000, { method_id: id.card, plan_id: id.debit });
    expect(res.balance_cents).toBe(50000);
    expect(await income()).toBe(before + 5000);
    expect(await scalar(db, "select total_cents::int from payments where id = $1", [res.payment_id])).toBe(55000);
    await db.query("update financing_plans set surcharge_bps = null where id = $1", [id.debit]);
  });
});

describe("mora y estado de cuenta", () => {
  it("los pagos cancelan primero los cargos más antiguos", async () => {
    await charge(100000, 60);
    await charge(50000, 40);
    await charge(30000, 5);
    let s = await status();
    expect([s.balance_cents, s.overdue_cents, s.overdue_days]).toEqual([180000, 150000, 30]);
    await pay(100000);
    s = await status();
    expect([s.overdue_cents, s.overdue_days]).toEqual([50000, 10]);
    await pay(60000);
    s = await status();
    expect([s.balance_cents, s.overdue_cents, s.overdue_days]).toEqual([20000, 0, null]);
  });

  it("vence recién al superar el plazo", async () => {
    await charge(10000, 30);
    expect((await status()).overdue_cents).toBe(0);
    await charge(10000, 31);
    expect((await status()).overdue_cents).toBe(10000);
  });

  it("sin plazo definido (o con un valor inválido) no calcula mora ni alerta", async () => {
    await charge(10000, 90);
    const alerts = async () => (await rpc(db, "jefe", "dashboard_summary")).alerts.map((a: Json) => a.code);
    expect(await alerts()).toContain("cuentas_mora");
    for (const value of [null, "treinta", -5]) {
      // Directo en la tabla: la RPC ya no acepta valores inválidos.
      await db.query("update app_settings set value = $1::jsonb where key = 'cuentas.plazo_pago_dias'", [JSON.stringify(value)]);
      const s = await status();
      expect(s.overdue_cents).toBeNull();
      expect(s.oldest_unpaid_on).not.toBeNull();
      expect(await alerts()).not.toContain("cuentas_mora");
    }
  });

  it("el período arranca con el saldo anterior", async () => {
    await charge(70000, 20);
    await charge(30000, 2);
    const from = await scalar<string>(db, "select (private.business_date() - 10)::text");
    const st = await statement({ from });
    expect([st.opening_cents, st.charges_cents, st.credits_cents, st.closing_cents]).toEqual([70000, 30000, 0, 100000]);
    expect(st.entries).toHaveLength(1);
    await expectCode(statement({ from: "2020-01-01" }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "jefe", "customer_account_statement", { id: randomUUID() }), "NO_ENCONTRADO");
  });
});
