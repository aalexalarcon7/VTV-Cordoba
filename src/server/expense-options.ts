import "server-only";
import { can, type SessionUser } from "./auth/session";
import { rpc } from "./rpc";

export type ExpenseMethod = { id: string; name: string; physical: boolean };
export type ExpenseBox = { code: string; name: string };

/** Medios de pago y cajas con los que se puede registrar un gasto. */
export async function expenseOptions(session: SessionUser): Promise<{ methods: ExpenseMethod[]; boxes: ExpenseBox[] }> {
  if (!can(session, "gastos.registrar")) return { methods: [], boxes: [] };
  const [catalog, cash] = await Promise.all([
    rpc<{ payment_methods: { id: string; name: string; kind: string; affects_physical_cash: boolean }[] }>("inspection_catalog"),
    can(session, "caja.ver") ? rpc<{ boxes: (ExpenseBox & { kind: string })[] }>("cash_overview") : null,
  ]);
  return {
    methods: catalog.payment_methods.filter((m) => m.kind !== "cuenta_corriente").map((m) => ({ id: m.id, name: m.name, physical: m.affects_physical_cash })),
    boxes: (cash?.boxes ?? []).sort((a, b) => Number(b.kind === "principal") - Number(a.kind === "principal")).map(({ code, name }) => ({ code, name })),
  };
}
