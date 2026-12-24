import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import certificate from "@/lib/documents/certificate-layout.json";
import { expectCode, ids, newInspection, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
let id: Awaited<ReturnType<typeof ids>>;

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
  id = await ids(db);
});

async function approved(plate: string, extra: Json = {}) {
  const base = newInspection(plate, id.auto) as Json;
  const created = await rpc(db, "trabajador", "inspection_create", { ...base, ...extra, vehicle: { ...base.vehicle, ...extra.vehicle }, owner: { ...base.owner, ...extra.owner } });
  await rpc(db, "trabajador", "inspection_record_result", { id: created.id, result: "aprobado", defects: [] });
  const fin = await rpc(db, "trabajador", "inspection_finalize", { id: created.id, idempotency_key: randomUUID(), lines: [{ method_id: id.cash, amount_cents: created.amount_cents }] });
  const doc = (kind: string) => fin.documents.find((d: Json) => d.kind === kind);
  return { id: created.id as string, oblea: doc("oblea"), form: doc("formulario") };
}

describe("certificado", () => {
  it("lleva los datos del papel y el número de la oblea vigente", async () => {
    const x = await approved("AE700AA", {
      vehicle: { brand: "Marca", fuel: "Nafta", body_type: "Sedán 5 puertas" },
      owner: { address: "Calle 1", city: "Ciudad", province: "Provincia", postal_code: "5000" },
      driver: { full_name: "Otra Persona", doc_number: "11.222.333" },
    });
    let doc = await rpc(db, "trabajador", "document_get", { id: x.form.id });
    expect(doc.data.vehicle).toMatchObject({ fuel: "Nafta", body_type: "Sedán 5 puertas", engine_brand: "Marca", body_brand: "Marca" });
    expect(doc.data.owner).toMatchObject({ province: "Provincia", postal_code: "5000" });
    expect(doc.data.driver).toEqual({ full_name: "Otra Persona", doc_number: "11222333" });
    expect(doc.data.documents.oblea).toBe(x.oblea.full_number);

    const r = await rpc(db, "gerente", "document_annul", { id: x.oblea.id, reason: "Se rompió al pegar", reissue: true });
    doc = await rpc(db, "trabajador", "document_get", { id: x.form.id });
    expect(doc.data.documents.oblea).toBe(r.new_document.full_number);
    // La próxima visita trae los datos ya cargados.
    const again = await rpc(db, "trabajador", "vehicle_lookup", { plate: "AE700AA" });
    expect(again.vehicle.fuel).toBe("Nafta");
    expect(again.owner.postal_code).toBe("5000");
  });

  it("sin otra persona, el usuario es el titular; a medias se rechaza", async () => {
    const x = await approved("AE700AB");
    const doc = await rpc(db, "trabajador", "document_get", { id: x.form.id });
    expect(doc.data.driver.full_name).toBe(doc.data.owner.full_name);
    await expectCode(rpc(db, "trabajador", "inspection_create", { ...newInspection("AE700AC", id.auto), driver: { full_name: "Sin documento" } }), "PARAMETRO_REQUERIDO");
  });

  it("frente y dorso se registran por separado; repetir un lado es reimpresión", async () => {
    const x = await approved("AE700AD");
    await rpc(db, "trabajador", "document_register_print", { id: x.form.id });
    const back = await rpc(db, "trabajador", "document_register_print", { id: x.form.id, side: "dorso" });
    expect(back).toMatchObject({ print_count: 1, back_print_count: 1, reprint: false });
    await expectCode(rpc(db, "trabajador", "document_register_print", { id: x.form.id, side: "dorso", reason: "Atasco" }), "SIN_PERMISO");
    await expectCode(rpc(db, "jefe", "document_register_print", { id: x.form.id, side: "tapa" }), "PARAMETRO_INVALIDO");
  });
});

describe("foto del vehículo", () => {
  it("la carga quien registró o un responsable, y queda la última", async () => {
    const x = await approved("AE700AE");
    const path = () => `${x.id}/${randomUUID()}.jpg`;
    await expectCode(rpc(db, "trabajador", "inspection_photo_get", { id: x.id }), "NO_ENCONTRADO");
    await expectCode(rpc(db, "trabajador2", "inspection_photo_authorize", { id: x.id }), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "inspection_photo_add", { id: x.id, path: `${randomUUID()}/${randomUUID()}.jpg`, size: 10 }), "PARAMETRO_INVALIDO");
    await rpc(db, "trabajador", "inspection_photo_add", { id: x.id, path: path(), size: 10 });
    const last = path();
    const photo = await rpc(db, "gerente", "inspection_photo_add", { id: x.id, path: last, size: 10 });
    expect((await rpc(db, "trabajador", "inspection_photo_get", { id: x.id })).path).toBe(last);
    expect((await rpc(db, "trabajador", "document_get", { id: x.form.id })).photo.id).toBe(photo.id);
    await rpc(db, "jefe", "inspection_annul", { id: x.id, reason: "Prueba de anulación" });
    await expectCode(rpc(db, "trabajador", "inspection_photo_authorize", { id: x.id }), "ESTADO_INVALIDO");
  });
});

describe("formatos y ajuste de impresora", () => {
  it("acepta dorso con foto y rechaza elementos o modos desconocidos", async () => {
    const page = { width_mm: 210, height_mm: 148, mode: "preprinted" };
    const create = (layout: Json) => rpc(db, "jefe", "document_template_create", { kind_code: "formulario", name: "Prueba", layout });
    await create({ page, elements: [], back: [{ type: "photo", x: 1, y: 1, w: 50, h: 30 }] });
    await expectCode(create({ page, elements: [], back: [{ type: "video", x: 1, y: 1, w: 50 }] }), "PARAMETRO_INVALIDO");
    await expectCode(create({ page: { ...page, mode: "otro" }, elements: [] }), "PARAMETRO_INVALIDO");
  });

  it("la demo usa el mismo certificado que ofrece la configuración", async () => {
    expect(await scalar(db, "select layout from document_templates where name = 'Certificado preimpreso'")).toEqual(certificate);
  });

  it("solo quien configura documentos cambia el ajuste", async () => {
    await expectCode(rpc(db, "gerente", "print_offset_save", { x: 1, y: 1 }), "SIN_PERMISO");
    await expectCode(rpc(db, "jefe", "print_offset_save", { x: 80, y: 0 }), "PARAMETRO_INVALIDO");
    await rpc(db, "jefe", "print_offset_save", { x: 1.5, y: -2 });
    expect((await rpc(db, "gerente", "document_config_get")).print_offset).toEqual({ x: 1.5, y: -2 });
  });
});
