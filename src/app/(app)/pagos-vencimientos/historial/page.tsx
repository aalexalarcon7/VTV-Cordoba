import type { Metadata } from "next";
import { History } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/display";
import { DataTable, Pagination } from "@/components/ui/data-table";
import { formatDate, formatMoney } from "@/lib/format";
import { ReviewDialog } from "../../caja/review-dialog";
import { unpayObligationAction } from "../actions";
import { ObligationTabs } from "../obligation-tabs";

export const metadata: Metadata = { title: "Historial de pagos" };

type Row = {
  id: string;
  name: string;
  category: string | null;
  due_on: string;
  status: "pagada" | "cancelada";
  cancel_reason: string | null;
  paid_on: string | null;
  amount_cents: number | null;
  method: string | null;
  box: string | null;
  expense_number: number | null;
  paid_by: string | null;
};

export default async function ObligationHistoryPage({ searchParams }: PageProps<"/pagos-vencimientos/historial">) {
  const session = await requirePermission("obligaciones.ver");
  const sp = await searchParams;
  const page = Math.max(1, Math.trunc(Number(typeof sp.page === "string" ? sp.page : 1)) || 1);
  const data = await rpc<{ rows: Row[]; total: number; page: number; page_size: number }>("obligations_history", { page, page_size: 25 });
  const canUndo = can(session, "obligaciones.gestionar") && can(session, "gastos.anular");

  return (
    <>
      <PageHeader title="Historial de pagos" description="Pagos registrados y cancelados, del más nuevo al más viejo." />
      <ObligationTabs />
      <Card>
        <DataTable
          caption="Historial de pagos"
          rows={data.rows}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<History className="size-6" />} title="Todavía no hay pagos en el historial" />}
          columns={[
            {
              key: "name",
              header: "Pago",
              cell: (r) => (
                <div className="py-1.5">
                  <span className="block font-medium">{r.name}</span>
                  <span className="block text-xs text-ink-subtle">Venció el {formatDate(r.due_on)}</span>
                </div>
              ),
            },
            {
              key: "status",
              header: "Estado",
              cell: (r) =>
                r.status === "pagada" ? (
                  <>
                    <Badge tone="ok">Pagado</Badge>
                    <span className="mt-0.5 block text-xs text-ink-subtle">{formatDate(r.paid_on)}</span>
                  </>
                ) : (
                  <Badge tone="muted">Cancelado</Badge>
                ),
            },
            {
              key: "detail",
              header: "Detalle",
              hideBelow: "md",
              cell: (r) => (
                <span className="text-[13px] text-ink-soft">
                  {r.status === "pagada" ? `${r.method}${r.box ? ` · ${r.box}` : ""} · Gasto N° ${r.expense_number} · ${r.paid_by}` : r.cancel_reason}
                </span>
              ),
            },
            { key: "amount", header: "Importe", align: "right", cell: (r) => <span className="num font-medium">{formatMoney(r.amount_cents)}</span> },
            {
              key: "actions",
              header: <span className="sr-only">Acciones</span>,
              align: "right",
              cell: (r) =>
                canUndo &&
                r.status === "pagada" && (
                  <ReviewDialog
                    trigger="Deshacer"
                    variant="ghost"
                    title={`Deshacer el pago de ${r.name}`}
                    description="Se anula el gasto, el efectivo vuelve a la caja y el pago queda pendiente otra vez."
                    noteLabel="Motivo"
                    noteRequired
                    noteName="reason"
                    confirm="Deshacer pago"
                    success="El pago volvió a pendientes"
                    action={unpayObligationAction}
                    values={{ id: r.id }}
                  />
                ),
            },
          ]}
        />
        {data.total > 0 && <Pagination basePath="/pagos-vencimientos/historial" params={{}} page={data.page} pageSize={data.page_size} total={data.total} />}
      </Card>
    </>
  );
}
