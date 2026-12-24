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

const vehicle = { brand: "Marca", model: "Modelo", year: 2018 };
const create = async (plate: string, doc: string) =>
  (await rpc(db, "trabajador", "inspection_create", { ...newInspection(plate, id.auto), owner: { doc_number: doc, full_name: "Nombre Mal" } })) as { id: string; amount_cents: number };

async function finalize(insp: { id: string; amount_cents: number }) {
  await rpc(db, "trabajador", "inspection_record_result", { id: insp.id, result: "aprobado", defects: [] });
  const fin = await rpc(db, "trabajador", "inspection_finalize", { id: insp.id, idempotency_key: randomUUID(), lines: [{ method_id: id.cash, amount_cents: insp.amount_cents }] });
  return fin.documents.find((d: Json) => d.kind === "formulario").id as string;
}

describe("corrección de datos", () => {
  it("abierta: corrige quien la registró y queda qué cambió", async () => {
    const insp = await create("AE800AA", "50100001");
    const fix = { id: insp.id, vehicle: { ...vehicle, chassis_number: "abc123" }, owner: { doc_number: "50100001", full_name: "Nombre Bien" } };
    await expectCode(rpc(db, "trabajador2", "inspection_correct", fix), "SIN_PERMISO");
    await rpc(db, "trabajador", "inspection_correct", fix);
    const d = await rpc(db, "trabajador", "inspection_get", { id: insp.id });
    expect(d.owner.full_name).toBe("Nombre Bien");
    expect(d.vehicle).toMatchObject({ plate: "AE800AA", chassis_number: "ABC123" });
    const event = d.events.find((e: Json) => e.event === "correccion");
    expect(event.data.changes).toEqual([
      { field: "owner.full_name", from: "Nombre Mal", to: "Nombre Bien" },
      { field: "vehicle.chassis_number", from: null, to: "ABC123" },
    ]);
    await expectCode(rpc(db, "trabajador", "inspection_correct", fix), "SIN_CAMBIOS");
    expect((await rpc(db, "trabajador", "vehicle_lookup", { plate: "AE800AA" })).owner.full_name).toBe("Nombre Bien");
  });

  it("finalizada: responsable con motivo; el certificado sin imprimir toma el dato", async () => {
    const insp = await create("AE800AB", "50100002");
    const doc = await finalize(insp);
    const fix = { id: insp.id, vehicle, owner: { doc_number: "50100003", full_name: "Nombre Bien" } };
    await expectCode(rpc(db, "trabajador", "inspection_correct", { ...fix, reason: "Error de tipeo" }), "SIN_PERMISO");
    await expectCode(rpc(db, "gerente", "inspection_correct", fix), "PARAMETRO_REQUERIDO");
    expect((await rpc(db, "gerente", "inspection_correct", { ...fix, reason: "Error de tipeo" })).outdated).toBe(0);
    const d = await rpc(db, "gerente", "document_get", { id: doc });
    expect(d.data.owner).toMatchObject({ full_name: "Nombre Bien", doc_number: "50100003" });
    expect(d.outdated).toBe(false);
    // El documento equivocado conserva su propia ficha.
    expect(await scalar(db, "select full_name from persons where doc_number = '50100002'")).toBe("Nombre Mal");
  });

  it("impreso: queda desactualizado y el reemplazo sale corregido", async () => {
    const insp = await create("AE800AC", "50100004");
    const doc = await finalize(insp);
    await rpc(db, "trabajador", "document_register_print", { id: doc });
    const owner = { doc_number: "50100004", full_name: "Nombre Mal" };
    // Un teléfono no sale en el papel: no lo desactualiza.
    expect((await rpc(db, "gerente", "inspection_correct", { id: insp.id, vehicle, owner: { ...owner, phone: "3510000000" }, reason: "Faltaba el teléfono" })).outdated).toBe(0);
    expect((await rpc(db, "gerente", "inspection_correct", { id: insp.id, vehicle, owner: { ...owner, full_name: "Nombre Bien" }, reason: "Error de tipeo" })).outdated).toBe(1);
    const before = await rpc(db, "gerente", "document_get", { id: doc });
    expect([before.outdated, before.data.owner.full_name]).toEqual([true, "Nombre Mal"]);
    const r = await rpc(db, "gerente", "document_annul", { id: doc, reason: "Datos corregidos", reissue: true });
    const after = await rpc(db, "gerente", "document_get", { id: r.new_document.id });
    expect([after.outdated, after.data.owner.full_name]).toEqual([false, "Nombre Bien"]);
  });

  it("corregir una vieja no pisa datos más nuevos, y una anulada no se corrige", async () => {
    const old = await create("AE800AD", "50100005");
    await finalize(old);
    const last = (await rpc(db, "trabajador", "inspection_create", { ...newInspection("AE800AD", id.auto), vehicle: { ...vehicle, fuel: "GNC" }, owner: { doc_number: "50100005", full_name: "Nombre Nuevo" } })) as { id: string };
    await rpc(db, "gerente", "inspection_correct", { id: old.id, vehicle: { ...vehicle, fuel: "Nafta" }, owner: { doc_number: "50100005", full_name: "Nombre Viejo" }, reason: "Error de tipeo" });
    const now = await rpc(db, "trabajador", "vehicle_lookup", { plate: "AE800AD" });
    expect([now.vehicle.fuel, now.owner.full_name]).toEqual(["GNC", "Nombre Nuevo"]);
    await rpc(db, "jefe", "inspection_annul", { id: last.id, reason: "Prueba de anulación" });
    await expectCode(rpc(db, "jefe", "inspection_correct", { id: last.id, vehicle, owner: { doc_number: "50100005", full_name: "Otro" }, reason: "Error de tipeo" }), "ESTADO_INVALIDO");
  });
});
