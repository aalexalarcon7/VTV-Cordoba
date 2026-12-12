import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Sueldos" };

export default async function Page() {
  await requirePermission("sueldos.ver");
  return (
    <ModulePrototype
      title={"Sueldos"}
      description={"Liquidación y pagos al personal. Acceso exclusivo del jefe."}
      modeled={["Pagos de sueldo vinculados a gastos (sin duplicar el registro contable)", "Permisos exclusivos del rol Jefe"]}
      planned={["Liquidación por período", "Adelantos y descuentos", "Recibos imprimibles"]}
    />
  );
}
