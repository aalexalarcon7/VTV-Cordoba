import type { Metadata } from "next";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Card, PageHeader } from "@/components/ui/display";
import { FilterBar, FilterField, Pagination, filterControl } from "@/components/ui/data-table";
import { formatDate, formatInt, normalizePlate } from "@/lib/format";
import { INSPECTION_RESULT, INSPECTION_STATUS } from "@/lib/domain/labels";
import { InspectionsTable, type InspectionRow } from "./inspections-table";

export const metadata: Metadata = { title: "Autos del día" };

type ListResult = { rows: InspectionRow[]; total: number; page: number; page_size: number };

export default async function TodayPage({ searchParams }: PageProps<"/verificaciones">) {
  const session = await requirePermission("verificaciones.ver_dia");
  const sp = await searchParams;
  const params = {
    q: typeof sp.q === "string" ? normalizePlate(sp.q) || undefined : undefined,
    status: typeof sp.status === "string" && sp.status in INSPECTION_STATUS ? sp.status : undefined,
    result: typeof sp.result === "string" && sp.result in INSPECTION_RESULT ? sp.result : undefined,
    page: typeof sp.page === "string" ? sp.page : undefined,
  };
  const data = await rpc<ListResult>("inspections_list", { scope: "dia", ...params, page: Number(params.page ?? 1), page_size: 50 });

  return (
    <>
      <PageHeader title="Autos del día" description={`${formatDate(session.business_date, "long")} · ${formatInt(data.total)} registros en la planta`} />
      <Card>
        <FilterBar action="/verificaciones" resetHref="/verificaciones">
          <FilterField label="Dominio">
            <input name="q" defaultValue={params.q} className={`${filterControl} w-36 font-mono uppercase`} autoComplete="off" />
          </FilterField>
          <FilterField label="Estado">
            <select name="status" defaultValue={params.status ?? ""} className={filterControl}>
              <option value="">Todos</option>
              {Object.entries(INSPECTION_STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Resultado">
            <select name="result" defaultValue={params.result ?? ""} className={filterControl}>
              <option value="">Todos</option>
              {Object.entries(INSPECTION_RESULT).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </FilterField>
        </FilterBar>
        <InspectionsTable
          rows={data.rows}
          emptyTitle={params.q || params.status || params.result ? "Sin resultados para el filtro" : "Todavía no hay verificaciones hoy"}
          canCreate={can(session, "verificaciones.crear")}
        />
        {data.total > data.page_size && <Pagination basePath="/verificaciones" params={params} page={data.page} pageSize={data.page_size} total={data.total} />}
      </Card>
    </>
  );
}
