import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Asistencia" };

export default async function Page() {
  await requirePermission("asistencia.registrar_propia");
  return (
    <ModulePrototype
      title={"Asistencia"}
      description={"Registro de ingresos y egresos del personal."}
      modeled={["Registros de asistencia por empleado y fecha", "Permiso para registrar la propia asistencia o gestionar la de todos"]}
      planned={["Fichaje de entrada y salida", "Planilla mensual por empleado", "Ausencias y justificaciones"]}
    />
  );
}
