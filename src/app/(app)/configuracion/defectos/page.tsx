import type { Metadata } from "next";
import { ClipboardList, Plus } from "lucide-react";
import { can, requireSession } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/display";
import { DataTable, FilterBar, FilterField, filterControl } from "@/components/ui/data-table";
import { formatInt } from "@/lib/format";
import { saveDefectAction } from "../actions";
import { DEFECT_FIELDS, type CatalogOverview } from "../catalog-types";
import { EntityDialog } from "../entity-dialog";

export const metadata: Metadata = { title: "Configuración · Defectos" };

export default async function DefectsPage({ searchParams }: PageProps<"/configuracion/defectos">) {
  const session = await requireSession();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const group = typeof sp.grupo === "string" ? sp.grupo : "";
  const { defects } = await rpc<CatalogOverview>("catalog_admin_overview");
  const manage = can(session, "configuracion.gestionar");
  const groups = [...new Set(defects.map((d) => d.group_name).filter((g): g is string => Boolean(g)))].sort();
  const needle = q.toLowerCase();
  const rows = defects.filter(
    (d) => (!group || d.group_name === group) && (!needle || d.code.toLowerCase().includes(needle) || d.description.toLowerCase().includes(needle)),
  );

  return (
    <Card>
      <CardHeader
        title="Catálogo de defectos"
        description={`${formatInt(defects.length)} defectos. Los ya registrados en verificaciones conservan su descripción aunque se edite el catálogo.`}
        actions={
          manage && (
            <EntityDialog
              title="Nuevo defecto"
              trigger={<><Plus className="size-4" aria-hidden /> Nuevo defecto</>}
              triggerVariant="primary"
              triggerSize="sm"
              fields={DEFECT_FIELDS}
              initial={{ active: true, group_name: group }}
              action={saveDefectAction}
              success="Defecto creado"
            />
          )
        }
      />
      {defects.length > 0 && (
        <FilterBar action="/configuracion/defectos" resetHref="/configuracion/defectos">
          <FilterField label="Buscar">
            <input name="q" defaultValue={q} className={`${filterControl} w-52`} autoComplete="off" placeholder="Código o descripción" />
          </FilterField>
          {groups.length > 0 && (
            <FilterField label="Grupo">
              <select name="grupo" defaultValue={group} className={filterControl}>
                <option value="">Todos</option>
                {groups.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </FilterField>
          )}
        </FilterBar>
      )}
      <DataTable
        caption="Defectos"
        rows={rows}
        rowKey={(r) => r.id}
        empty={<EmptyState icon={<ClipboardList className="size-6" />} title={defects.length ? "Sin resultados para el filtro" : "Todavía no hay defectos cargados"} description={defects.length ? undefined : "Mientras tanto, al cargar un resultado se pueden escribir defectos libres."} />}
        columns={[
          { key: "code", header: "Código", cell: (r) => <span className="font-mono text-[13px] text-ink-subtle">{r.code}</span> },
          { key: "desc", header: "Descripción", cell: (r) => <span className="text-ink">{r.description}</span> },
          { key: "group", header: "Grupo", cell: (r) => <span className="text-ink-soft">{r.group_name ?? "—"}</span>, hideBelow: "sm" },
          { key: "status", header: "Estado", cell: (r) => (r.active ? <Badge tone="ok">Activo</Badge> : <Badge tone="muted">Inactivo</Badge>), hideBelow: "md" },
          {
            key: "actions",
            header: <span className="sr-only">Acciones</span>,
            align: "right",
            cell: (r) =>
              manage && (
                <EntityDialog
                  title={`Editar ${r.code}`}
                  trigger="Editar"
                  triggerVariant="ghost"
                  triggerSize="sm"
                  fields={DEFECT_FIELDS}
                  initial={{ code: r.code, description: r.description, group_name: r.group_name ?? "", active: r.active }}
                  hidden={{ id: r.id }}
                  action={saveDefectAction}
                  success="Defecto actualizado"
                />
              ),
          },
        ]}
      />
    </Card>
  );
}
