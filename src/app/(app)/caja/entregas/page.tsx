import type { Metadata } from "next";
import { HandCoins } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/display";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { handoverAction } from "../actions";
import { CashTabs } from "../cash-tabs";
import { ReviewDialog } from "../review-dialog";

export const metadata: Metadata = { title: "Entregas de efectivo" };

type Handover = {
  id: string;
  status: "pendiente" | "observada" | "confirmada";
  amount_cents: number;
  business_date: string;
  description: string | null;
  box: string;
  notes: string | null;
  confirmed_at: string | null;
  delivered_by: string | null;
  received_by: string | null;
};
type Data = { open: Handover[]; open_cents: number; confirmed: Handover[] };

const base: Column<Handover>[] = [
  { key: "date", header: "Fecha", cell: (r) => <span className="num text-ink-soft">{formatDate(r.business_date)}</span> },
  {
    key: "detail",
    header: "Entrega",
    cell: (r) => (
      <div className="min-w-0 max-w-[260px] py-1.5">
        <p className="truncate">{r.description ?? r.box}</p>
        <p className="truncate text-xs text-ink-subtle">Entregó {r.delivered_by ?? "—"}</p>
        {r.notes && <p className="text-xs text-ink-muted text-pretty">{r.notes}</p>}
      </div>
    ),
  },
  { key: "amount", header: "Importe", align: "right", cell: (r) => <span className="num font-medium">{formatMoney(r.amount_cents)}</span> },
];

export default async function HandoversPage() {
  const session = await requirePermission("caja.ver");
  const data = await rpc<Data>("cash_handovers_list");
  const confirm = can(session, "caja.entregas_confirmar");

  return (
    <>
      <PageHeader title="Entregas de efectivo" description="Dinero que salió de la caja para el jefe. Cada entrega se cierra cuando quien la recibe la confirma." />
      <CashTabs />
      {!confirm && data.open.length > 0 && (
        <div className="mb-4">
          <Alert tone="info">Las entregas las confirma el jefe.</Alert>
        </div>
      )}
      <Card className="mb-5">
        <CardHeader title="Sin confirmar" description={data.open.length ? `${data.open.length} por ${formatMoney(data.open_cents)}` : undefined} />
        <DataTable
          caption="Entregas sin confirmar"
          rows={data.open}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<HandCoins className="size-6" />} title="No hay entregas sin confirmar" description="Se registran en Jornada, con Registrar movimiento." />}
          columns={[
            ...base,
            { key: "status", header: "Estado", cell: (r) => (r.status === "observada" ? <Badge tone="bad">Observada</Badge> : <Badge tone="warn">Pendiente</Badge>), hideBelow: "sm" },
            {
              key: "actions",
              header: <span className="sr-only">Acciones</span>,
              align: "right",
              cell: (r) =>
                confirm && (
                  <div className="flex justify-end gap-1.5 py-1.5">
                    <ReviewDialog
                      trigger="Observar"
                      variant="ghost"
                      title="Observar entrega"
                      description={`${formatMoney(r.amount_cents)} · entregó ${r.delivered_by ?? "—"}. Queda abierta hasta que la confirmes.`}
                      noteLabel="Qué no coincide"
                      noteRequired
                      confirm="Observar"
                      success="Entrega observada"
                      action={handoverAction}
                      values={{ id: r.id, status: "observada" }}
                    />
                    <ReviewDialog
                      trigger="Confirmar"
                      title="Confirmar recepción"
                      description={`Confirmás que recibiste ${formatMoney(r.amount_cents)} de ${r.delivered_by ?? "—"}. No se puede deshacer.`}
                      noteLabel="Nota"
                      confirm="Confirmar recepción"
                      success="Entrega confirmada"
                      action={handoverAction}
                      values={{ id: r.id, status: "confirmada" }}
                    />
                  </div>
                ),
            },
          ]}
        />
      </Card>
      <Card>
        <CardHeader title="Confirmadas" description="Últimas 50" />
        <DataTable
          caption="Entregas confirmadas"
          rows={data.confirmed}
          rowKey={(r) => r.id}
          empty={<EmptyState title="Todavía no hay entregas confirmadas" />}
          columns={[
            ...base,
            {
              key: "received",
              header: "Recibió",
              cell: (r) => (
                <div>
                  <p>{r.received_by ?? "—"}</p>
                  <p className="num text-xs text-ink-subtle">{formatDateTime(r.confirmed_at)}</p>
                </div>
              ),
              hideBelow: "sm",
            },
          ]}
        />
      </Card>
    </>
  );
}
