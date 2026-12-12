import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Pagos y vencimientos" };

export default async function Page() {
  await requirePermission("obligaciones.ver");
  return (
    <ModulePrototype
      title={"Pagos y vencimientos"}
      description={"Obligaciones de la planta: servicios, impuestos, alquiler, proveedores."}
      modeled={["Obligaciones con vencimiento, importe y estado", "Alertas de vencimientos próximos en el panel", "Vinculación con gastos al pagarse"]}
      planned={["Calendario y listado por vencimiento", "Marcar como pagada generando el gasto", "Obligaciones recurrentes", "Adjuntar comprobantes (Storage)"]}
    />
  );
}
