import Link from "next/link";
import { Car } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState, Plate, ResultBadge, StatusBadge } from "@/components/ui/display";
import { ButtonLink } from "@/components/ui/button";
import { formatDate, formatMoney, formatTime } from "@/lib/format";

export type InspectionRow = {
  id: string;
  number: number;
  kind: string;
  plate: string;
  vehicle: string;
  owner: string;
  category: string;
  status: string;
  result: string | null;
  amount_cents: number;
  business_date: string;
  created_at: string;
  created_by_name: string | null;
  methods?: string | null;
};

export function InspectionsTable({ rows, showDate, emptyTitle, emptyDescription, canCreate }: { rows: InspectionRow[]; showDate?: boolean; emptyTitle: string; emptyDescription?: string; canCreate?: boolean }) {
  return (
    <DataTable
      caption="Verificaciones"
      rows={rows}
      rowKey={(r) => r.id}
      empty={
        <EmptyState
          icon={<Car className="size-6" />}
          title={emptyTitle}
          description={emptyDescription}
          action={canCreate ? <ButtonLink href="/verificaciones/nueva" variant="primary">Nueva verificación</ButtonLink> : undefined}
        />
      }
      columns={[
        {
          key: "plate",
          header: "Dominio",
          cell: (r) => (
            <Link href={`/verificaciones/${r.id}`} className="inline-flex items-center gap-2.5 rounded hover:opacity-80" aria-label={`Abrir verificación ${r.number}`}>
              <Plate plate={r.plate} size="sm" />
            </Link>
          ),
        },
        { key: "number", header: "N°", cell: (r) => <span className="num text-ink-subtle">{r.number}{r.kind === "reinspeccion" && <span title="Reinspección" className="ml-1 text-brand">R</span>}</span>, hideBelow: "sm" },
        {
          key: "vehicle",
          header: "Vehículo · titular",
          cell: (r) => (
            <div className="min-w-0 max-w-[260px]">
              <p className="truncate text-ink">{r.vehicle || "—"}</p>
              <p className="truncate text-xs text-ink-subtle">{r.owner}</p>
            </div>
          ),
          hideBelow: "md",
        },
        { key: "category", header: "Categoría", cell: (r) => <span className="whitespace-nowrap text-ink-soft">{r.category}</span>, hideBelow: "lg" },
        { key: "status", header: "Estado", cell: (r) => <StatusBadge status={r.status} /> },
        { key: "result", header: "Resultado", cell: (r) => <ResultBadge result={r.result} />, hideBelow: "sm" },
        { key: "methods", header: "Cobro", cell: (r) => <span className="block max-w-[180px] truncate text-ink-soft" title={r.methods ?? undefined}>{r.methods ?? "—"}</span>, hideBelow: "lg" },
        { key: "amount", header: "Importe", align: "right", cell: (r) => <span className="num">{formatMoney(r.amount_cents)}</span>, hideBelow: "md" },
        {
          key: "when",
          header: showDate ? "Fecha" : "Hora",
          align: "right",
          cell: (r) => <span className="num text-ink-subtle">{showDate ? formatDate(r.business_date) : formatTime(r.created_at)}</span>,
        },
      ]}
    />
  );
}
