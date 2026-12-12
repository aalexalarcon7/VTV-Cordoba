import type { Metadata } from "next";
import { Plus, Rows3 } from "lucide-react";
import { can, requireSession } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { saveLineAction } from "../actions";
import { LINE_FIELDS, type CatalogOverview } from "../catalog-types";
import { EntityDialog } from "../entity-dialog";

export const metadata: Metadata = { title: "Configuración · Líneas" };

export default async function LinesPage() {
  const session = await requireSession();
  const { lines } = await rpc<CatalogOverview>("catalog_admin_overview");
  const manage = can(session, "configuracion.gestionar");

  return (
    <Card>
      <CardHeader
        title="Líneas de inspección"
        description="Se asignan al ingresar cada vehículo. Si no hay líneas activas, el campo no se muestra."
        actions={
          manage && (
            <EntityDialog
              title="Nueva línea"
              trigger={<><Plus className="size-4" aria-hidden /> Nueva línea</>}
              triggerVariant="primary"
              triggerSize="sm"
              fields={LINE_FIELDS}
              initial={{ active: true, sort: lines.length + 1 }}
              action={saveLineAction}
              success="Línea creada"
            />
          )
        }
      />
      <DataTable
        caption="Líneas"
        rows={lines}
        rowKey={(r) => r.id}
        empty={<EmptyState icon={<Rows3 className="size-6" />} title="Todavía no hay líneas" />}
        columns={[
          { key: "code", header: "Código", cell: (r) => <span className="font-mono text-[13px] text-ink-subtle">{r.code}</span> },
          { key: "name", header: "Nombre", cell: (r) => <span className="font-medium text-ink">{r.name}</span> },
          { key: "sort", header: "Orden", align: "right", cell: (r) => <span className="num text-ink-subtle">{r.sort}</span>, hideBelow: "sm" },
          { key: "status", header: "Estado", cell: (r) => (r.active ? <Badge tone="ok">Activa</Badge> : <Badge tone="muted">Inactiva</Badge>) },
          {
            key: "actions",
            header: <span className="sr-only">Acciones</span>,
            align: "right",
            cell: (r) =>
              manage && (
                <EntityDialog
                  title={`Editar ${r.name}`}
                  trigger="Editar"
                  triggerVariant="ghost"
                  triggerSize="sm"
                  fields={LINE_FIELDS}
                  initial={{ code: r.code, name: r.name, sort: r.sort, active: r.active }}
                  hidden={{ id: r.id }}
                  action={saveLineAction}
                  success="Línea actualizada"
                />
              ),
          },
        ]}
      />
    </Card>
  );
}
