import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Reportes" };

export default async function Page() {
  await requirePermission("reportes.ver");
  return (
    <ModulePrototype
      title={"Reportes"}
      description={"Indicadores operativos y financieros por período."}
      modeled={["Resumen de período calculado en la base (ingresos, gastos, resultado)", "Cierre mensual que bloquea escrituras del período", "Índices por fecha para consultas por rango"]}
      planned={["Resumen semanal y mensual de caja", "Balance real y proyecciones", "Exportación a planilla", "Comparativas entre períodos"]}
    />
  );
}
