import type { Metadata } from "next";
import { Receipt } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { formatDate, formatDateTime, formatInt, formatMoney } from "@/lib/format";
import { pettyReportAction, pettyReviewAction } from "../actions";
import { CashTabs } from "../cash-tabs";
import { ReviewDialog } from "../review-dialog";

export const metadata: Metadata = { title: "Caja chica" };

type Expense = { id: string; number: number; business_date: string; category: string; description: string; amount_cents: number; created_by: string | null };
type Report = {
  id: string;
  number: number;
  box: string;
  status: "presentada" | "aprobada" | "observada";
  total_cents: number;
  balance_cents: number;
  details: Expense[];
  notes: string | null;
  created_at: string;
  created_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
};
type Data = { boxes: { code: string; name: string; balance_cents: number; pending_cents: number; pending: Expense[] }[]; reports: Report[] };

const STATUS = {
  presentada: { tone: "warn", label: "A revisar" },
  aprobada: { tone: "ok", label: "Aprobada" },
  observada: { tone: "bad", label: "Observada" },
} as const;

function ExpenseTable({ rows, caption }: { rows: Expense[]; caption: string }) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.id}
      dense
      columns={[
        { key: "date", header: "Fecha", cell: (r) => <span className="num text-ink-soft">{formatDate(r.business_date)}</span> },
        { key: "desc", header: "Gasto", cell: (r) => <span className="block max-w-[280px] truncate">{r.description}</span> },
        { key: "cat", header: "Categoría", cell: (r) => <span className="text-ink-subtle">{r.category}</span>, hideBelow: "md" },
        { key: "amount", header: "Importe", align: "right", cell: (r) => <span className="num font-medium">{formatMoney(r.amount_cents)}</span> },
      ]}
    />
  );
}

export default async function PettyCashPage() {
  const session = await requirePermission("caja.ver");
  const data = await rpc<Data>("petty_cash_overview");
  const operate = can(session, "caja.operar");
  const review = can(session, "caja.entregas_confirmar");
  const toReview = data.reports.filter((r) => r.status === "presentada");

  return (
    <>
      <PageHeader title="Caja chica" description="Los gastos pagados con caja chica se agrupan en una rendición para que el jefe la apruebe." />
      <CashTabs />
      <div className="flex flex-col gap-5">
        {data.boxes.map((b) => (
          <Card key={b.code}>
            <CardHeader
              title={b.name}
              actions={
                operate &&
                b.pending.length > 0 && (
                  <ReviewDialog
                    trigger="Presentar rendición"
                    variant="primary"
                    title="Presentar rendición"
                    description={`${b.pending.length} ${b.pending.length === 1 ? "gasto" : "gastos"} por ${formatMoney(b.pending_cents)}. No se van a poder anular mientras esté presentada o aprobada.`}
                    noteLabel="Nota"
                    confirm="Presentar"
                    success="Rendición presentada"
                    action={pettyReportAction}
                    values={{ box_code: b.code }}
                  />
                )
              }
            />
            <div className="grid grid-cols-1 divide-line-soft border-b border-line-soft sm:grid-cols-3 sm:divide-x">
              <StatTile label="Efectivo en caja chica" tone={b.balance_cents < 0 ? "bad" : undefined} value={formatMoney(b.balance_cents)} detail="Según la última jornada" />
              <StatTile label="Gastos sin rendir" value={formatMoney(b.pending_cents)} detail={`${formatInt(b.pending.length)} ${b.pending.length === 1 ? "gasto" : "gastos"}`} />
              <StatTile label="Rendiciones a revisar" value={formatInt(toReview.length)} detail={toReview.length ? formatMoney(toReview.reduce((s, r) => s + r.total_cents, 0)) : "—"} />
            </div>
            {b.pending.length === 0 ? (
              <EmptyState icon={<Receipt className="size-6" />} title="No hay gastos sin rendir" description="Aparecen acá al registrar un gasto en efectivo que sale de la caja chica. El fondo se repone en Jornada, con un envío a otra caja." />
            ) : (
              <ExpenseTable rows={b.pending} caption={`Gastos sin rendir de ${b.name}`} />
            )}
          </Card>
        ))}

        <Card>
          <CardHeader title="Rendiciones" description="Últimas 50" />
          {data.reports.length === 0 ? (
            <EmptyState title="Todavía no hay rendiciones" />
          ) : (
            <ul className="divide-y divide-line-soft">
              {data.reports.map((r) => (
                <li key={r.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="min-w-0 flex-1 basis-56 text-sm">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        Rendición N° {r.number} <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                      </p>
                      <p className="text-xs text-ink-subtle">
                        {r.created_by ?? "—"} · {formatDateTime(r.created_at)}
                        {r.reviewed_at && ` · revisó ${r.reviewed_by ?? "—"} el ${formatDate(r.reviewed_at)}`}
                      </p>
                      {r.notes && <p className="mt-0.5 text-xs text-ink-muted">{r.notes}</p>}
                      {r.review_notes && <p className="mt-0.5 text-xs font-medium text-ink-soft">Revisión: {r.review_notes}</p>}
                    </div>
                    <span className="num font-semibold">{formatMoney(r.total_cents)}</span>
                    {review && r.status === "presentada" && (
                      <div className="flex gap-1.5">
                        <ReviewDialog
                          trigger="Observar"
                          variant="ghost"
                          title={`Observar rendición N° ${r.number}`}
                          description="Los gastos quedan libres para corregirlos y volver a rendirlos."
                          noteLabel="Qué hay que corregir"
                          noteRequired
                          confirm="Observar"
                          success="Rendición observada"
                          action={pettyReviewAction}
                          values={{ id: r.id, status: "observada" }}
                        />
                        <ReviewDialog
                          trigger="Aprobar"
                          title={`Aprobar rendición N° ${r.number}`}
                          description={`${r.details.length} ${r.details.length === 1 ? "gasto" : "gastos"} por ${formatMoney(r.total_cents)}. No se puede deshacer.`}
                          noteLabel="Nota"
                          confirm="Aprobar"
                          success="Rendición aprobada"
                          action={pettyReviewAction}
                          values={{ id: r.id, status: "aprobada" }}
                        />
                      </div>
                    )}
                  </div>
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-brand">
                      Ver {r.details.length} {r.details.length === 1 ? "gasto" : "gastos"}
                    </summary>
                    <div className="mt-2 rounded-md border border-line-soft">
                      <ExpenseTable rows={r.details} caption={`Gastos de la rendición ${r.number}`} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
