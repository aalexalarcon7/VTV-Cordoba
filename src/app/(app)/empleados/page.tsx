import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Empleados" };

export default async function Page() {
  await requirePermission("empleados.ver");
  return (
    <ModulePrototype
      title={"Empleados"}
      description={"Legajo del personal, vinculado o no a un usuario del sistema."}
      modeled={["Empleados con datos de legajo y vínculo opcional a usuario", "Permisos separados para ver y gestionar"]}
      planned={["Alta y edición de legajos", "Documentación del empleado (Storage)", "Historial de puestos"]}
    />
  );
}
