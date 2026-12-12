import type { Metadata } from "next";
import Link from "next/link";
import { Repeat } from "lucide-react";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, EmptyState, PageHeader, Plate, ResultBadge } from "@/components/ui/display";
import { DataTable, Pagination } from "@/components/ui/data-table";
import { cn, formatDate, formatInt } from "@/lib/format";

export const metadata: Metadata = { title: "Reinspecciones" };

type Row = {
  id: string;
  number: number;
  plate: string;
  owner: string;
  phone: string | null;
  result: string;
  business_date: string;
  deadline: string | null;
  days_left: number | null;
  defects: number;
  child: { id: string; number: number; status: string; result: string | null } | null;
};

const FILTERS = [
  { key: "pendientes", label: "Pendientes" },
  { key: "vencidas", label: "Plazo vencido" },
  { key: "realizadas", label: "Realizadas" },
] as const;

export default async function ReinspectionsPage({ searchParams }: PageProps<"/reinspecciones">) {
  await requirePermission("reinspecciones.gestionar");
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.filtro)?.key ?? "pendientes";
  const page = Number(typeof sp.page === "string" ? sp.page : 1) || 1;
  const data = await rpc<{ rows: Row[]; total: number; page: number; page_size: number }>("reinspections_list", { filter, page, page_size: 25 });

  return (
    <>
      <PageHeader
        title="Reinspecciones"
        description="Seguimiento de verificaciones condicionales y rechazadas. Para registrar una reinspección ingresá el dominio en Nueva verificación."
      />
      <Card>
        <div className="flex items-center gap-1 border-b border-line-soft px-3 py-2" role="tablist" aria-label="Filtro">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              href={f.key === "pendientes" ? "/reinspecciones" : `/reinspecciones?filtro=${f.key}`}
              className={cn(
                "flex h-8 items-center rounded-md px-3 text-[13px] font-medium",
                filter === f.key ? "bg-brand-soft text-brand-deep" : "text-ink-muted hover:bg-line-soft hover:text-ink",
              )}
            >
              {f.label}
              {filter === f.key && <span className="num ml-2 text-xs text-brand">{formatInt(data.total)}</span>}
            </Link>
          ))}
        </div>
        <DataTable
          caption="Reinspecciones"
          rows={data.rows}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<Repeat className="size-6" />} title="No hay registros en esta vista" />}
          columns={[
            { key: "plate", header: "Dominio", cell: (r) => <Link href={`/verificaciones/${r.id}`} className="hover:opacity-80"><Plate plate={r.plate} size="sm" /></Link> },
            { key: "result", header: "Origen", cell: (r) => <ResultBadge result={r.result} /> },
            { key: "date", header: "Fecha", cell: (r) => <span className="num text-ink-soft">{formatDate(r.business_date)}</span>, hideBelow: "sm" },
            {
              key: "owner",
              header: "Titular",
              cell: (r) => (
                <div className="min-w-0 max-w-[220px]">
                  <p className="truncate">{r.owner}</p>
                  {r.phone && <p className="num text-xs text-ink-subtle">{r.phone}</p>}
                </div>
              ),
              hideBelow: "md",
            },
            { key: "defects", header: "Defectos", align: "right", cell: (r) => <span className="num">{r.defects}</span>, hideBelow: "lg" },
            {
              key: "deadline",
              header: "Plazo",
              cell: (r) =>
                r.child ? (
                  <Link href={`/verificaciones/${r.child.id}`} className="text-sm text-brand hover:underline">
                    N° {r.child.number}
                  </Link>
                ) : r.deadline === null ? (
                  <span className="text-xs text-ink-subtle">Sin plazo definido</span>
                ) : (
                  <span className="flex items-center gap-2">
                    <span className="num text-ink-soft">{formatDate(r.deadline)}</span>
                    {r.days_left !== null && (
                      <Badge tone={r.days_left < 0 ? "bad" : r.days_left <= 5 ? "warn" : "neutral"}>
                        {r.days_left < 0 ? `Venció hace ${-r.days_left} d` : r.days_left === 0 ? "Vence hoy" : `${r.days_left} d`}
                      </Badge>
                    )}
                  </span>
                ),
            },
          ]}
        />
        {data.total > data.page_size && (
          <Pagination basePath="/reinspecciones" params={{ filtro: filter === "pendientes" ? undefined : filter }} page={data.page} pageSize={data.page_size} total={data.total} />
        )}
      </Card>
    </>
  );
}
