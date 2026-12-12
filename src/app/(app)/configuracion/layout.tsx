import { requirePermission } from "@/server/auth/session";
import { PageHeader } from "@/components/ui/display";
import { ConfigTabs } from "./config-tabs";

export default async function ConfigLayout({ children }: LayoutProps<"/configuracion">) {
  await requirePermission("configuracion.ver");
  return (
    <>
      <PageHeader title="Configuración" description="Reglas y catálogos de la planta. Ningún plazo, costo ni condición está fijado en el código." />
      <ConfigTabs />
      {children}
    </>
  );
}
