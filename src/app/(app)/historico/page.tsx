import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Histórico" };

export default async function Page() {
  await requirePermission("historico.ver");
  return (
    <ModulePrototype
      title={"Histórico"}
      description={"Consulta de períodos cerrados y datos importados."}
      modeled={["Cierres de período con totales congelados", "Auditoría completa de operaciones"]}
      planned={["Navegación por meses cerrados", "Importación de datos históricos (sin datos de VTV Control)", "Consulta de auditoría con filtros"]}
    />
  );
}
