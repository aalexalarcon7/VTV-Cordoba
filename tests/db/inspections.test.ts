import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, ids, newInspection, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
let id: Awaited<ReturnType<typeof ids>>;

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  id = await ids(db);
});

async function toPendingPayment(plate: string, result = "aprobado", extra: Record<string, unknown> = {}) {
  const created = await rpc(db, "trabajador", "inspection_create", newInspection(plate, id.auto));
  await rpc(db, "trabajador", "inspection_record_result", {
    id: created.id,
    result,
    defects: result === "aprobado" ? [] : [{ catalog_id: id.defect }],
    ...extra,
  });
  return created as { id: string; number: number; amount_cents: number };
}

const cashToday = () =>
  scalar<number>(
    db,
    `select coalesce(private.session_expected(s.id), 0)::int from cash_sessions s
     join cash_boxes b on b.id = s.box_id and b.code = 'principal' where s.business_date = private.business_date()`,
  );
const nextNumber = (kind: string) =>
  scalar<number>(db, `select s.next_number::int from document_series s join document_kinds k on k.id = s.kind_id where k.code = $1 and s.active`, [kind]);

describe("flujo de verificación", () => {
  it("registra, cobra en forma mixta y emite documentos en una sola operación", async () => {
    const insp = await toPendingPayment("AB100CD");
    const cashBefore = await cashToday();
    const obleaBefore = await nextNumber("oblea");

    const res = await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id,
      idempotency_key: randomUUID(),
      lines: [
        { method_id: id.cash, amount_cents: 1_000_000 },
        { method_id: id.card, plan_id: id.debit, amount_cents: insp.amount_cents - 1_000_000 },
      ],
    });

    expect(res.documents.map((d: Json) => d.kind).sort()).toEqual(["formulario", "oblea"]);
    expect(await cashToday()).toBe(cashBefore + 1_000_000);
    expect(await nextNumber("oblea")).toBe(obleaBefore + 1);
    const detail = await rpc(db, "trabajador", "inspection_get", { id: insp.id });
    expect(detail.inspection.status).toBe("finalizada");
    expect(detail.payment_lines).toHaveLength(2);
    expect(detail.inspection.valid_until).not.toBeNull();
  });

  it("no deja nada registrado si el cobro no coincide con el importe (atomicidad)", async () => {
    const insp = await toPendingPayment("AB101CD");
    const cashBefore = await cashToday();
    const obleaBefore = await nextNumber("oblea");

    await expectCode(
      rpc(db, "trabajador", "inspection_finalize", {
        id: insp.id,
        idempotency_key: randomUUID(),
        lines: [{ method_id: id.cash, amount_cents: insp.amount_cents - 1 }],
      }),
      "IMPORTE_NO_COINCIDE",
    );
    expect(await scalar(db, "select count(*)::int from payments where inspection_id = $1", [insp.id])).toBe(0);
    expect(await cashToday()).toBe(cashBefore);
    expect(await nextNumber("oblea")).toBe(obleaBefore);
    expect(await scalar(db, "select status from inspections where id = $1", [insp.id])).toBe("pendiente_cobro");
  });

  it("es idempotente ante un reintento con la misma clave", async () => {
    const insp = await toPendingPayment("AB102CD");
    const key = randomUUID();
    const params = { id: insp.id, idempotency_key: key, lines: [{ method_id: id.cash, amount_cents: insp.amount_cents }] };
    const first = await rpc(db, "trabajador", "inspection_finalize", params);
    const second = await rpc(db, "trabajador", "inspection_finalize", params);
    expect(second.replayed).toBe(true);
    expect(second.payment_id).toBe(first.payment_id);
    expect(await scalar(db, "select count(*)::int from payments where inspection_id = $1", [insp.id])).toBe(1);
  });

  it("impide dos verificaciones abiertas para el mismo dominio", async () => {
    await rpc(db, "trabajador", "inspection_create", newInspection("AB103CD", id.auto));
    await expectCode(rpc(db, "trabajador2", "inspection_create", newInspection("ab-103 cd", id.auto)), "VERIFICACION_ABIERTA");
  });

  it("exige defectos u observaciones para un resultado no aprobado", async () => {
    const created = await rpc(db, "trabajador", "inspection_create", newInspection("AB104CD", id.auto));
    await expectCode(
      rpc(db, "trabajador", "inspection_record_result", { id: created.id, result: "rechazado" }),
      "PARAMETRO_REQUERIDO",
    );
  });

  it("valida el límite de crédito de la cuenta corriente", async () => {
    const insp = await toPendingPayment("AB105CD");
    await db.query("update customer_accounts set credit_limit_cents = 1 where id = $1", [id.account]);
    await expectCode(
      rpc(db, "trabajador", "inspection_finalize", {
        id: insp.id,
        idempotency_key: randomUUID(),
        lines: [{ method_id: id.current, customer_account_id: id.account, amount_cents: insp.amount_cents }],
      }),
      "LIMITE_CREDITO",
    );
  });
});

describe("anulación y correcciones", () => {
  it("anular una verificación finalizada revierte caja y documentos", async () => {
    const insp = await toPendingPayment("AC200DE");
    const cashBefore = await cashToday();
    await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id,
      idempotency_key: randomUUID(),
      lines: [{ method_id: id.cash, amount_cents: insp.amount_cents }],
    });
    expect(await cashToday()).toBe(cashBefore + insp.amount_cents);

    await expectCode(rpc(db, "trabajador", "inspection_annul", { id: insp.id, reason: "Error de carga" }), "SIN_PERMISO");
    await rpc(db, "gerente", "inspection_annul", { id: insp.id, reason: "Error de carga del dominio" });

    expect(await cashToday()).toBe(cashBefore);
    expect(await scalar(db, "select count(*)::int from issued_documents where inspection_id = $1 and status = 'emitido'", [insp.id])).toBe(0);
    expect(await scalar(db, "select status from payments where inspection_id = $1", [insp.id])).toBe("anulado");
  });

  it("corregir efectivo → transferencia saca el importe de la caja sin borrar historial", async () => {
    const insp = await toPendingPayment("AC201DE");
    await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id,
      idempotency_key: randomUUID(),
      lines: [{ method_id: id.cash, amount_cents: insp.amount_cents }],
    });
    const cashBefore = await cashToday();
    const lineId = await scalar<string>(
      db,
      "select l.id from payment_lines l join payments p on p.id = l.payment_id where p.inspection_id = $1",
      [insp.id],
    );
    await expectCode(
      rpc(db, "trabajador", "payment_correct_method", { line_id: lineId, method_id: id.transfer, reason: "x" }),
      "SIN_PERMISO",
    );
    await rpc(db, "gerente", "payment_correct_method", { line_id: lineId, method_id: id.transfer, reason: "Era transferencia" });

    expect(await cashToday()).toBe(cashBefore - insp.amount_cents);
    expect(await scalar(db, "select status from payment_lines where id = $1", [lineId])).toBe("reemplazada");
    expect(await scalar(db, "select count(*)::int from cash_movements where payment_line_id = $1", [lineId])).toBe(2);
  });

  it("los movimientos de caja son inmutables", async () => {
    await expect(db.query("update cash_movements set amount_cents = 1")).rejects.toThrow();
  });

  it("un mes cerrado bloquea escrituras monetarias", async () => {
    await db.query(
      `insert into period_closures (period_kind, starts_on, ends_on, summary)
       values ('mes', date_trunc('month', private.business_date())::date,
               (date_trunc('month', private.business_date()) + interval '1 month - 1 day')::date, '{}')`,
    );
    const insp = await toPendingPayment("AC202DE");
    await expectCode(
      rpc(db, "trabajador", "inspection_finalize", {
        id: insp.id,
        idempotency_key: randomUUID(),
        lines: [{ method_id: id.cash, amount_cents: insp.amount_cents }],
      }),
      "PERIODO_CERRADO",
    );
    await db.query("delete from period_closures");
  });
});

describe("reinspecciones", () => {
  it("una reinspección de un condicional se vincula al origen y respeta la regla de cobro", async () => {
    const insp = await toPendingPayment("AD300FG", "condicional");
    await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id,
      idempotency_key: randomUUID(),
      lines: [{ method_id: id.cash, amount_cents: insp.amount_cents }],
    });
    const lookup = await rpc(db, "trabajador", "vehicle_lookup", { plate: "AD300FG" });
    expect(lookup.reinspection.parent_id).toBe(insp.id);

    const re = await rpc(db, "trabajador", "inspection_create", {
      ...newInspection("AD300FG", id.auto),
      kind: "reinspeccion",
      parent_inspection_id: insp.id,
    });
    expect(re.amount_cents).toBe(0); // demo: el condicional no cobra
    const defectIds = lookup.reinspection.pending_defects.map((d: Json) => d.id);
    // La reinspección expone los defectos del origen (aunque el usuario no pueda abrir la verificación original).
    const reDetail = await rpc(db, "trabajador", "inspection_get", { id: re.id });
    expect(reDetail.parent_defects.map((d: Json) => d.id).sort()).toEqual([...defectIds].sort());
    await rpc(db, "trabajador", "inspection_record_result", { id: re.id, result: "aprobado", resolved_defect_ids: defectIds });
    const fin = await rpc(db, "trabajador", "inspection_finalize", { id: re.id, idempotency_key: randomUUID(), lines: [] });
    expect(fin.payment_id).toBeNull();
    expect(await scalar(db, "select count(*)::int from inspection_defects where inspection_id = $1 and resolved_by_inspection_id is null", [insp.id])).toBe(0);

    await expectCode(
      rpc(db, "trabajador", "inspection_create", { ...newInspection("AD300FG", id.auto), kind: "reinspeccion", parent_inspection_id: insp.id }),
      "REINSPECCION_INVALIDA",
    );
  });
});

describe("documentos", () => {
  it("la reimpresión requiere permiso y queda registrada", async () => {
    const insp = await toPendingPayment("AE400HJ");
    const fin = await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id,
      idempotency_key: randomUUID(),
      lines: [{ method_id: id.cash, amount_cents: insp.amount_cents }],
    });
    const docId = fin.documents[0].id;
    await rpc(db, "trabajador", "document_register_print", { id: docId });
    await expectCode(rpc(db, "trabajador", "document_register_print", { id: docId, reason: "Atasco" }), "SIN_PERMISO");
    const r = await rpc(db, "jefe", "document_register_print", { id: docId, reason: "Atasco de impresora" });
    expect(r.reprint).toBe(true);
  });

  it("la numeración no se duplica", async () => {
    expect(await scalar(db, "select count(*)::int from (select series_id, number from issued_documents group by 1, 2 having count(*) > 1) d")).toBe(0);
  });
});
