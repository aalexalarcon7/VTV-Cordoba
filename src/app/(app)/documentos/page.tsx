import type { Metadata } from "next";
import Link from "next/link";
import { Stamp } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader, Plate } from "@/components/ui/display";
import { DataTable, FilterBar, FilterField, Pagination, filterControl } from "@/components/ui/data-table";
import { formatDateTime, formatInt } from "@/lib/format";
import { DocumentRowActions } from "./row-actions";

export const metadata: Metadata = { title: "Obleas y formularios" };

type Overview = {
  rows: { id: string; kind: string; kind_code: string; full_number: string; plate: string | null; inspection_id: string | null; status: string; print_count: number; mode: string | null; issued_at: string; issued_by: string | null; annul_reason: string | null }[];
  total: number;
  page: number;
  page_size: number;
  series: { id: string; kind: string; code: string; prefix: string; range_start: number; range_end: number | null; next_number: number; pad_length: number; active: boolean; remaining: number | null; issued: number; annulled: number }[];
  templates: { id: string; kind: string; name: string; version: number; status: string }[];
};

export default async function DocumentsPage({ searchParams }: PageProps<"/documentos">) {
  const session = await requirePermission("documentos.ver");
  const sp = await searchParams;
  const q = typeof sp.q === "string" && sp.q ? sp.q : undefined;
  const status = sp.status === "emitido" || sp.status === "anulado" ? sp.status : undefined;
  const page = Number(typeof sp.page === "string" ? sp.page : 1) || 1;
  const data = await rpc<Overview>("documents_overview", { q, status, page, page_size: 25 });
  const canAnnul = can(session, "documentos.anular");

  return (
    <>
      <PageHeader title="Obleas y formularios" description="Numeración, stock por serie y trazabilidad de cada documento emitido." />

      <Alert tone="info" title="Formatos provisorios">
        Los formatos son configurables (versionados, medidas en milímetros) y se reemplazan sin cambiar código desde Configuración → Documentación.
      </Alert>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Series de numeración" description="Una serie activa por tipo. Al agotarse se carga un nuevo lote." />
          <ul className="divide-y divide-line-soft">
            {data.series.map((s) => {
              const total = s.range_end ? s.range_end - s.range_start + 1 : null;
              const used = s.next_number - s.range_start;
              return (
                <li key={s.id} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink">{s.kind}</span>
                    <span className="font-mono text-xs text-ink-subtle">{s.code}</span>
                    {s.active ? <Badge tone="ok">Activa</Badge> : <Badge>Cerrada</Badge>}
                    <span className="num ml-auto text-xs text-ink-subtle">
                      Próximo <span className="font-mono text-ink">{s.prefix}{String(s.next_number).padStart(s.pad_length, "0")}</span>
                    </span>
                  </div>
                  {total && (
                    <div className="flex items-center gap-3">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line-soft">
                        <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(used / total) * 100}%` }} />
                      </span>
                      <span className="num w-44 text-right text-xs text-ink-subtle">
                        {formatInt(s.remaining)} disponibles de {formatInt(total)}
                      </span>
                    </div>
                  )}
                  <p className="num text-xs text-ink-subtle">
                    {formatInt(s.issued)} emitidos · {formatInt(s.annulled)} anulados
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Formatos" description="Plantillas versionadas; solo una activa por tipo." />
          <ul className="divide-y divide-line-soft">
            {data.templates.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-ink">{t.name}</span>
                  <span className="block text-xs text-ink-subtle">
                    {t.kind} · versión {t.version}
                  </span>
                </span>
                <Badge tone={t.status === "activa" ? "ok" : "neutral"}>{t.status === "activa" ? "Activa" : t.status}</Badge>
              </li>
            ))}
          </ul>
          <p className="border-t border-line-soft px-4 py-3 text-xs text-ink-subtle">
            Lotes, formatos y reglas de emisión se administran en{" "}
            <Link href="/configuracion/documentos" className="font-medium text-brand hover:underline">
              Configuración → Documentación
            </Link>
            .
          </p>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Documentos emitidos" />
        <FilterBar action="/documentos" resetHref="/documentos">
          <FilterField label="Número o dominio">
            <input name="q" defaultValue={q} className={`${filterControl} w-44`} autoComplete="off" />
          </FilterField>
          <FilterField label="Estado">
            <select name="status" defaultValue={status ?? ""} className={filterControl}>
              <option value="">Todos</option>
              <option value="emitido">Emitidos</option>
              <option value="anulado">Anulados</option>
            </select>
          </FilterField>
        </FilterBar>
        <DataTable
          caption="Documentos emitidos"
          rows={data.rows}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<Stamp className="size-6" />} title="Sin documentos" />}
          columns={[
            { key: "number", header: "Número", cell: (r) => <span className="font-mono text-[13px] text-ink">{r.full_number}</span> },
            { key: "kind", header: "Tipo", cell: (r) => r.kind },
            { key: "plate", header: "Dominio", cell: (r) => (r.inspection_id ? <Link href={`/verificaciones/${r.inspection_id}`} className="hover:opacity-80"><Plate plate={r.plate} size="sm" /></Link> : "—"), hideBelow: "sm" },
            {
              key: "status",
              header: "Estado",
              cell: (r) => (r.status === "anulado" ? <Badge tone="muted">Anulado</Badge> : r.print_count === 0 ? <Badge tone="warn">{r.mode === "punch" ? "Sin perforar" : "Sin imprimir"}</Badge> : r.mode === "punch" ? <Badge tone="ok">Lista</Badge> : <Badge tone="ok">Impreso{r.print_count > 1 ? ` ×${r.print_count}` : ""}</Badge>),
            },
            { key: "issued", header: "Emisión", cell: (r) => <span className="num text-ink-subtle">{formatDateTime(r.issued_at)}</span>, hideBelow: "md" },
            { key: "by", header: "Usuario", cell: (r) => <span className="text-ink-soft">{r.issued_by ?? "—"}</span>, hideBelow: "lg" },
            { key: "actions", header: <span className="sr-only">Acciones</span>, align: "right", cell: (r) => <DocumentRowActions id={r.id} fullNumber={r.full_number} active={r.status === "emitido"} canAnnul={canAnnul} /> },
          ]}
        />
        <Pagination basePath="/documentos" params={{ q, status }} page={data.page} pageSize={data.page_size} total={data.total} />
      </Card>
    </>
  );
}
