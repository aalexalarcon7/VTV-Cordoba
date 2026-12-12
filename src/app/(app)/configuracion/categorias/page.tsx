import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Tags } from "lucide-react";
import { can, requireSession } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { formatInt, formatMoney } from "@/lib/format";
import { saveCategoryAction } from "../actions";
import { CATEGORY_FIELDS, type CatalogOverview } from "../catalog-types";
import { EntityDialog } from "../entity-dialog";

export const metadata: Metadata = { title: "Configuración · Categorías" };

export default async function CategoriesPage() {
  const session = await requireSession();
  const { categories } = await rpc<CatalogOverview>("catalog_admin_overview");
  const manage = can(session, "configuracion.gestionar");

  return (
    <Card>
      <CardHeader
        title="Categorías de vehículo"
        description="Definen la tarifa y la vigencia de la oblea. Una categoría con verificaciones no se borra: se desactiva."
        actions={
          manage && (
            <EntityDialog
              title="Nueva categoría"
              trigger={<><Plus className="size-4" aria-hidden /> Nueva categoría</>}
              triggerVariant="primary"
              triggerSize="sm"
              fields={CATEGORY_FIELDS}
              initial={{ active: true, sort: categories.length + 1 }}
              action={saveCategoryAction}
              success="Categoría creada"
            />
          )
        }
      />
      <DataTable
        caption="Categorías"
        rows={categories}
        rowKey={(r) => r.id}
        empty={<EmptyState icon={<Tags className="size-6" />} title="Todavía no hay categorías" description="Creá al menos una y cargale la tarifa para habilitar Nueva verificación." />}
        columns={[
          { key: "code", header: "Código", cell: (r) => <span className="font-mono text-[13px] text-ink-subtle">{r.code}</span> },
          { key: "name", header: "Nombre", cell: (r) => <span className="font-medium text-ink">{r.name}</span> },
          { key: "validity", header: "Vigencia", cell: (r) => (r.validity_months ? `${r.validity_months} meses` : <Badge tone="warn">Pendiente</Badge>) },
          {
            key: "tariff",
            header: "Tarifa vigente",
            align: "right",
            cell: (r) => (r.tariff_cents !== null ? <span className="num">{formatMoney(r.tariff_cents)}</span> : <Link href="/tarifas" className="text-sm font-medium text-warn hover:underline">Cargar tarifa</Link>),
          },
          { key: "count", header: "Verificaciones", align: "right", cell: (r) => <span className="num text-ink-subtle">{formatInt(r.inspections)}</span>, hideBelow: "md" },
          { key: "status", header: "Estado", cell: (r) => (r.active ? <Badge tone="ok">Activa</Badge> : <Badge tone="muted">Inactiva</Badge>), hideBelow: "sm" },
          {
            key: "actions",
            header: <span className="sr-only">Acciones</span>,
            align: "right",
            cell: (r) =>
              manage && (
                <EntityDialog
                  title={`Editar ${r.name}`}
                  description={r.inspections > 0 ? "Las verificaciones ya registradas conservan su importe y vigencia." : undefined}
                  trigger="Editar"
                  triggerVariant="ghost"
                  triggerSize="sm"
                  fields={CATEGORY_FIELDS}
                  initial={{ code: r.code, name: r.name, description: r.description ?? "", validity_months: r.validity_months ?? "", sort: r.sort, active: r.active }}
                  hidden={{ id: r.id }}
                  action={saveCategoryAction}
                  success="Categoría actualizada"
                />
              ),
          },
        ]}
      />
    </Card>
  );
}
