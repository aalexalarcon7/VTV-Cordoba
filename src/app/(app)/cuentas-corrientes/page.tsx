import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Cuentas corrientes" };

export default async function Page() {
  await requirePermission("cuentas.ver");
  return (
    <ModulePrototype
      title={"Cuentas corrientes"}
      description={"Clientes con cuenta (flotas, empresas, concesionarias): saldo, límite y movimientos."}
      modeled={["Cuentas con límite de crédito y estado", "Libro de movimientos inmutable (debe/haber) vinculado a cada línea de cobro", "Control de límite al cobrar en cuenta corriente", "Reverso automático al anular o corregir el cobro"]}
      planned={["Listado con saldo y antigüedad de deuda", "Registrar pagos de la cuenta (con medio y comprobante)", "Estado de cuenta imprimible por período", "Alertas de límite y mora"]}
    />
  );
}
