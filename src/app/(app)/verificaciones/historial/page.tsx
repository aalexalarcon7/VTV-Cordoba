import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Card, PageHeader } from "@/components/ui/display";
import { FilterBar, FilterField, Pagination, filterControl } from "@/components/ui/data-table";
import { formatInt, normalizePlate } from "@/lib/format";
import { INSPECTION_RESULT, INSPECTION_STATUS } from "@/lib/domain/labels";
import type { Catalog } from "../types";
import { InspectionsTable, type InspectionRow } from "../inspections-table";

export const metadata: Metadata = { title: "Historial de verificaciones" };

type ListResult = { rows: InspectionRow[]; total: number; page: number; page_size: number; from: string; to: string };
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export default async function HistoryPage({ searchParams }: PageProps<"/verificaciones/historial">) {
  const session = await requirePermission("verificaciones.ver_todas");
  const sp = await searchParams;
  const params = {
    q: str(sp.q) ? normalizePlate(sp.q as string) : undefined,
    from: isDate(sp.from) ? sp.from : undefined,
    to: isDate(sp.to) ? sp.to : undefined,
    status: str(sp.status) && (sp.status as string) in INSPECTION_STATUS ? (sp.status as string) : undefined,
    result: str(sp.result) && (sp.result as string) in INSPECTION_RESULT ? (sp.result as string) : undefined,
    category_id: str(sp.category_id),
    page: str(sp.page),
  };
  // Con dominio y sin fechas se busca en el último año.
  const from = params.from ?? (params.q ? new Date(Date.parse(session.business_date) - 365 * 864e5).toISOString().slice(0, 10) : undefined);
  const [data, catalog] = await Promise.all([
    rpc<ListResult>("inspections_list", { scope: "todas", ...params, from, page: Number(params.page ?? 1), page_size: 25 }),
    rpc<Catalog>("inspection_catalog"),
  ]);

  return (
    <>
      <PageHeader title="Historial" description={`${formatInt(data.total)} verificaciones en el rango seleccionado`} />
      <Card>
        <FilterBar action="/verificaciones/historial" resetHref="/verificaciones/historial">
          <FilterField label="Dominio">
            <input name="q" defaultValue={params.q} className={`${filterControl} w-32 font-mono uppercase`} autoComplete="off" />
          </FilterField>
          <FilterField label="Desde">
            <input type="date" name="from" defaultValue={data.from} className={filterControl} />
          </FilterField>
          <FilterField label="Hasta">
            <input type="date" name="to" defaultValue={data.to} className={filterControl} />
          </FilterField>
          <FilterField label="Categoría">
            <select name="category_id" defaultValue={params.category_id ?? ""} className={filterControl}>
              <option value="">Todas</option>
              {catalog.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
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
        <InspectionsTable rows={data.rows} showDate emptyTitle="Sin verificaciones para el filtro" emptyDescription="Probá ampliar el rango de fechas." />
        <Pagination basePath="/verificaciones/historial" params={{ ...params, from: data.from, to: data.to }} page={data.page} pageSize={data.page_size} total={data.total} />
      </Card>
    </>
  );
}
