import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDatabase } from "@/server/db/pglite-loader";
import { USERS, expectCode, rpc, scalar, type Json } from "./helpers";

let db: PGlite;
beforeAll(async () => {
  db = await createPgliteDatabase({ demoData: true });
});

const invite = { full_name: " Ana Prueba ", email: " Ana@Planta.TEST ", role_code: "trabajador" };

describe("alta de usuarios", () => {
  it("solo el jefe autoriza altas y enlaces", async () => {
    for (const user of ["gerente", "trabajador"] as const) {
      await expectCode(rpc(db, user, "user_invite_authorize", invite), "SIN_PERMISO");
      await expectCode(rpc(db, user, "user_access_link_authorize", { id: USERS.trabajador2 }), "SIN_PERMISO");
    }
    await expect(rpc(db, null, "user_invite_authorize", invite)).rejects.toThrow(/permission denied/);
    await expect(rpc(db, null, "user_access_link_authorize", { id: USERS.trabajador })).rejects.toThrow(/permission denied/);
  });

  it("normaliza los datos y rechaza correos repetidos, inválidos o roles inexistentes", async () => {
    expect(await rpc(db, "jefe", "user_invite_authorize", invite)).toEqual({ full_name: "Ana Prueba", email: "ana@planta.test", role_code: "trabajador" });
    await expectCode(rpc(db, "jefe", "user_invite_authorize", { ...invite, email: "JEFE@demo.local" }), "DUPLICADO");
    await expectCode(rpc(db, "jefe", "user_invite_authorize", { ...invite, email: "ana" }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "jefe", "user_invite_authorize", { ...invite, role_code: "dueño" }), "PARAMETRO_INVALIDO");
    await expectCode(rpc(db, "jefe", "user_invite_authorize", { ...invite, full_name: " " }), "PARAMETRO_REQUERIDO");
  });

  it("la cuenta nace sin acceso hasta que el jefe le asigna el rol", async () => {
    const id = await scalar<string>(db, "insert into auth.users (email, raw_user_meta_data) values ('ana@planta.test', '{\"full_name\":\"Ana Prueba\"}') returning id");
    const find = async () => (await rpc(db, "jefe", "users_list")).find((u: Json) => u.id === id);
    expect(await find()).toMatchObject({ full_name: "Ana Prueba", active: false, role_code: null, last_sign_in_at: null });
    await expectCode(rpc(db, "jefe", "user_access_link_authorize", { id }), "ESTADO_INVALIDO");

    await rpc(db, "jefe", "users_update", { id, role_code: "trabajador", active: true });
    expect(await find()).toMatchObject({ active: true, role_code: "trabajador" });
    expect(await rpc(db, "jefe", "user_access_link_authorize", { id })).toMatchObject({ email: "ana@planta.test" });
  });

  it("no permite enlaces propios y audita los que se generan", async () => {
    await expectCode(rpc(db, "jefe", "user_access_link_authorize", { id: USERS.jefe }), "OPERACION_NO_PERMITIDA");
    await rpc(db, "jefe", "user_access_link_authorize", { id: USERS.gerente });
    const actor = await scalar<string>(db, "select actor_id from audit_log where action = 'enlace_acceso' and entity_id = $1", [USERS.gerente]);
    expect(actor).toBe(USERS.jefe);
  });
});
