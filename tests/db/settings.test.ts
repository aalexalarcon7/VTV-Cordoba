import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { expectCode, ids, newInspection, rpc } from "./helpers";

let db: PGlite;
beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
});
const save = (key: string, value: unknown, user: "jefe" | "gerente" = "jefe") => rpc(db, user, "settings_update", { key, value });

describe("parámetros de la planta", () => {
  it("datos de la planta: normaliza el CUIT y sigue pendiente hasta completarse", async () => {
    // CUIT de ejemplo con dígito verificador correcto.
    const full = { nombre: " Planta de prueba ", direccion: "Calle 1", cuit: "20123456786", telefono: "", otro: "x" };
    const partial = await save("planta.datos", { ...full, cuit: "" });
    expect([partial.is_pending, partial.value.cuit]).toEqual([true, null]);
    const done = await save("planta.datos", full);
    expect(done.is_pending).toBe(false);
    expect(done.value).toEqual({ nombre: "Planta de prueba", direccion: "Calle 1", cuit: "20-12345678-6", telefono: null });
    for (const cuit of ["20123456785", "123", "2012345678a"]) await expectCode(save("planta.datos", { ...full, cuit }), "VALOR_INVALIDO");
  });

  it("reinspección: valida el plazo y el cobro, y la regla se aplica", async () => {
    for (const value of [{ plazo_dias: 0, cobra: true }, { plazo_dias: 10.5, cobra: true }, { plazo_dias: "10", cobra: true }, { plazo_dias: 10, cobra: "si" }, 5])
      await expectCode(save("reinspeccion.condicional", value), "VALOR_INVALIDO");
    expect((await save("reinspeccion.condicional", { plazo_dias: 15, cobra: null })).is_pending).toBe(true);
    expect((await save("reinspeccion.condicional", { plazo_dias: 15, cobra: false })).is_pending).toBe(false);

    const id = await ids(db);
    const insp = await rpc(db, "trabajador", "inspection_create", newInspection("AE900AA", id.auto));
    await rpc(db, "trabajador", "inspection_record_result", { id: insp.id, result: "condicional", defects: [{ defect_id: id.defect, severity: "moderado" }] });
    const { inspection } = await rpc(db, "trabajador", "inspection_get", { id: insp.id });
    const days = (Date.parse(inspection.reinspection_deadline) - Date.parse(inspection.business_date)) / 86_400_000;
    expect(days).toBe(15);
  });

  it("números: rango, y solo el plazo de pago puede quedar sin definir", async () => {
    expect(await save("cuentas.plazo_pago_dias", null)).toMatchObject({ value: null, is_pending: true });
    expect(await save("obligaciones.anticipacion_dias", 30)).toMatchObject({ value: 30, is_pending: false });
    await expectCode(save("obligaciones.anticipacion_dias", null), "PARAMETRO_REQUERIDO");
    await expectCode(save("documentos.alerta_stock_minimo", -1), "VALOR_INVALIDO");
  });

  it("solo el jefe, y no toca los parámetros del sistema", async () => {
    await expectCode(save("obligaciones.anticipacion_dias", 30, "gerente"), "SIN_PERMISO");
    await expectCode(save("planta.zona_horaria", "UTC"), "NO_EDITABLE");
    await expectCode(save("no.existe", 1), "NO_ENCONTRADO");
  });
});
