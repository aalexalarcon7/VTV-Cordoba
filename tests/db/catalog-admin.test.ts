import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, rpc, scalar, USERS, type Json } from "./helpers";

// Base SIN datos de demostración: reproduce un proyecto Supabase recién creado,
// donde la planta carga sus catálogos desde la app.
let db: PGlite;

beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: false });
  for (const [key, role] of [["jefe", "jefe"], ["gerente", "gerente"], ["trabajador", "trabajador"]] as const) {
    await db.query(`insert into auth.users (id, email, raw_app_meta_data) values ($1, $2, $3)`, [
      USERS[key],
      `${key}@prueba.test`,
      JSON.stringify({ role }),
    ]);
  }
});

const layout = {
  page: { width_mm: 100, height_mm: 60 },
  elements: [
    { type: "number", x: 5, y: 5, w: 90, size: 12 },
    { type: "field", x: 5, y: 20, w: 90, path: "vehicle.plate", format: "plate" },
  ],
};

describe("administración de catálogos", () => {
  it("solo el jefe administra; gerente consulta y trabajador no accede", async () => {
    await expectCode(rpc(db, "gerente", "category_save", { code: "AUTO", name: "Auto" }), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "line_save", { code: "L1", name: "Línea 1" }), "SIN_PERMISO");
    await expectCode(rpc(db, "gerente", "document_series_create", { kind_code: "oblea", code: "A", range_start: 1 }), "SIN_PERMISO");
    await expectCode(rpc(db, "trabajador", "catalog_admin_overview"), "SIN_PERMISO");
    const overview = await rpc(db, "gerente", "catalog_admin_overview");
    expect(overview.categories).toEqual([]);
    await expect(rpc(db, null, "catalog_admin_overview")).rejects.toThrow(/permission denied/);
  });

  it("valida códigos, duplicados y vigencia", async () => {
    const cat = await rpc(db, "jefe", "category_save", { code: "auto particular", name: "Automóvil particular", validity_months: 12 });
    expect(cat.code).toBe("AUTO_PARTICULAR");
    await expectCode(rpc(db, "jefe", "category_save", { code: "AUTO_PARTICULAR", name: "Otro" }), "DUPLICADO");
    await expectCode(rpc(db, "jefe", "category_save", { code: "MOTO", name: "Moto", validity_months: 0 }), "PARAMETRO_INVALIDO");
    const edited = await rpc(db, "jefe", "category_save", { id: cat.id, code: "AUTO_PARTICULAR", name: "Auto particular", validity_months: 24 });
    expect(edited.validity_months).toBe(24);
    expect(await scalar(db, "select count(*)::int from audit_log where entity = 'vehicle_categories'")).toBe(2);
  });

  it("no permite lotes superpuestos con el mismo prefijo y mantiene un solo lote activo", async () => {
    const a = await rpc(db, "jefe", "document_series_create", { kind_code: "oblea", code: "2026-A", prefix: "OB-", pad_length: 6, range_start: 1, range_end: 500 });
    expect(a.active).toBe(true);
    await expectCode(
      rpc(db, "jefe", "document_series_create", { kind_code: "oblea", code: "2026-B", prefix: "OB-", range_start: 400, range_end: 900 }),
      "PARAMETRO_INVALIDO",
    );
    const b = await rpc(db, "jefe", "document_series_create", { kind_code: "oblea", code: "2026-B", prefix: "OB-", pad_length: 6, range_start: 501, range_end: 1000, activate: false });
    expect(b.active).toBe(false);
    await rpc(db, "jefe", "document_series_set_active", { id: b.id });
    expect(await scalar(db, "select count(*)::int from document_series where active and kind_id = (select id from document_kinds where code = 'oblea')")).toBe(1);
    await expectCode(
      rpc(db, "jefe", "document_series_create", { kind_code: "oblea", code: "X", prefix: "OB-", pad_length: 3, range_start: 2000, range_end: 2100 }),
      "PARAMETRO_INVALIDO",
    );
    await rpc(db, "jefe", "document_series_set_active", { id: a.id });
  });

  it("una regla exige lote activo y protege el lote mientras exista", async () => {
    await expectCode(rpc(db, "jefe", "document_rule_set", { kind_code: "formulario", result: "condicional" }), "CONFIGURACION_PENDIENTE");
    await rpc(db, "jefe", "document_rule_set", { kind_code: "oblea", result: "aprobado" });
    const active = await scalar<string>(db, "select id from document_series where active and kind_id = (select id from document_kinds where code = 'oblea')");
    await expectCode(rpc(db, "jefe", "document_series_set_active", { id: active, active: false }), "OPERACION_NO_PERMITIDA");
  });

  it("los formatos se versionan y solo uno queda activo", async () => {
    await expectCode(rpc(db, "jefe", "document_template_create", { kind_code: "oblea", name: "Mal", layout: { page: {} } }), "PARAMETRO_INVALIDO");
    const v1 = await rpc(db, "jefe", "document_template_create", { kind_code: "oblea", name: "Oblea v1", layout, activate: true });
    const v2 = await rpc(db, "jefe", "document_template_create", { kind_code: "oblea", name: "Oblea v2", layout });
    expect([v1.version, v1.status, v2.version, v2.status]).toEqual([1, "activa", 2, "borrador"]);
    await rpc(db, "jefe", "document_template_activate", { id: v2.id });
    const cfg = await rpc(db, "gerente", "document_config_get");
    const oblea = cfg.kinds.find((k: Json) => k.code === "oblea");
    expect(oblea.templates.map((t: Json) => [t.version, t.status])).toEqual([[2, "activa"], [1, "archivada"]]);
    expect(oblea.rules).toEqual(["aprobado"]);
  });

  it("con lo cargado desde la app ya se puede operar de punta a punta", async () => {
    const cat = await rpc(db, "jefe", "category_save", { code: "MOTO", name: "Motocicleta", validity_months: 12 });
    await rpc(db, "jefe", "line_save", { code: "l1", name: "Línea 1" });
    const defect = await rpc(db, "jefe", "defect_save", { code: "luz-01", description: "Luz de freno inoperante", group_name: "Luces" });
    expect(defect.code).toBe("LUZ-01");
    const today = await scalar<string>(db, "select private.business_date()::text");
    await rpc(db, "jefe", "tariff_create", { category_id: cat.id, concept: "inspeccion", amount_cents: 2500000, valid_from: today });

    const catalog = await rpc(db, "trabajador", "inspection_catalog");
    expect(catalog.lines.map((l: Json) => l.code)).toEqual(["L1"]);
    const insp = await rpc(db, "trabajador", "inspection_create", {
      plate: "AA000AA",
      category_id: cat.id,
      line_id: catalog.lines[0].id,
      vehicle: { brand: "Marca", model: "Modelo" },
      owner: { doc_number: "20111222", full_name: "Titular" },
    });
    await rpc(db, "trabajador", "inspection_record_result", { id: insp.id, result: "aprobado", defects: [] });
    const cash = await scalar<string>(db, "select id from payment_methods where code = 'efectivo'");
    const fin = await rpc(db, "trabajador", "inspection_finalize", {
      id: insp.id,
      idempotency_key: randomUUID(),
      lines: [{ method_id: cash, amount_cents: 2500000 }],
    });
    expect(fin.documents.map((d: Json) => d.full_number)).toEqual(["OB-000001"]);
  });
});
