import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, PageHeader } from "@/components/ui/display";
import type { Catalog } from "../types";
import { NewInspectionForm } from "./new-inspection-form";

export const metadata: Metadata = { title: "Nueva verificación" };

export default async function NewInspectionPage() {
  const session = await requirePermission("verificaciones.crear");
  const catalog = await rpc<Catalog>("inspection_catalog");
  const withoutTariff = catalog.categories.filter((c) => c.tariff_cents === null).length;

  return (
    <>
      <PageHeader title="Nueva verificación" description="Ingreso e identificación del vehículo. El resultado y el cobro se cargan a continuación." />
      {catalog.categories.length === 0 ? (
        <Alert tone="warn" title="No hay categorías configuradas">
          Un responsable debe cargar las categorías y sus tarifas antes de registrar verificaciones.
        </Alert>
      ) : (
        <>
          {withoutTariff > 0 && (
            <div className="mb-4">
              <Alert tone="warn">{withoutTariff} categoría(s) sin tarifa vigente: no se pueden usar hasta configurarla.</Alert>
            </div>
          )}
          <NewInspectionForm catalog={catalog} currentUserId={session.id} />
        </>
      )}
    </>
  );
}
