import type { Metadata } from "next";
import { CalendarCheck } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { expenseOptions } from "@/server/expense-options";
import { rpc } from "@/server/rpc";
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { formatDate, formatMoney } from "@/lib/format";
import { ReviewDialog } from "../caja/review-dialog";
import { cancelObligationAction } from "./actions";
import { EndSeriesButton, ObligationButton, PayButton } from "./obligation-forms";
import { ObligationTabs } from "./obligation-tabs";
import { frequencyLabel } from "./frequency";

export const metadata: Metadata = { title: "Pagos y vencimientos" };

type Pending = { id: string; name: string; category_id: string | null; category: string | null; amount_cents: number | null; due_on: string; days: number; notes: string | null; series_id: string | null };
type Series = { id: string; name: string; category_id: string; category: string; amount_cents: number | null; every_months: number; notes: string | null; next_due_on: string };
type Overview = { business_date: string; pending: Pending[]; series: Series[]; categories: { id: string; name: string }[] };

function dueLabel(days: number) {
  if (days === 0) return "Hoy";
  if (days === 1) return "Mañana";
  if (days === -1) return "Venció ayer";
  return days < 0 ? `Venció hace ${-days} días` : `En ${days} días`;
}

function Amount({ cents }: { cents: number | null }) {
  return cents === null ? <span className="whitespace-nowrap text-xs text-ink-subtle">A confirmar</span> : <span className="num font-medium">{formatMoney(cents)}</span>;
}

export default async function ObligationsPage() {
  const session = await requirePermission("obligaciones.ver");
  const manage = can(session, "obligaciones.gestionar");
  const [data, options] = await Promise.all([rpc<Overview>("obligations_overview"), expenseOptions(session)]);
  const canPay = manage && options.methods.length > 0;
  const today = data.business_date;

  const groups = [
    { key: "overdue", title: "Vencidos", rows: data.pending.filter((o) => o.days < 0) },
    { key: "week", title: "Próximos 7 días", rows: data.pending.filter((o) => o.days >= 0 && o.days <= 7) },
    { key: "later", title: "Más adelante", rows: data.pending.filter((o) => o.days > 7) },
  ];
  const tile = (rows: Pending[]) => {
    const unknown = rows.filter((o) => o.amount_cents === null).length;
    return {
      value: unknown > 0 && unknown === rows.length ? "A confirmar" : formatMoney(rows.reduce((s, o) => s + Number(o.amount_cents ?? 0), 0)),
      detail: `${rows.length === 1 ? "1 pago" : `${rows.length} pagos`}${unknown ? ` · ${unknown} sin importe` : ""}`,
    };
  };

  return (
    <>
      <PageHeader
        title="Pagos y vencimientos"
        description="Lo que la planta tiene que pagar: alquiler, servicios, impuestos, proveedores."
        actions={manage && <ObligationButton categories={data.categories} today={today} />}
      />
      <ObligationTabs />

      <Card className="mb-5">
        <div className="grid grid-cols-1 divide-y divide-line-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <StatTile label="Vencido" tone={groups[0]!.rows.length > 0 ? "bad" : undefined} {...tile(groups[0]!.rows)} />
          <StatTile label="Próximos 7 días" {...tile(groups[1]!.rows)} />
          <StatTile label="Total pendiente" {...tile(data.pending)} />
        </div>
      </Card>

      <div className="flex min-w-0 flex-col gap-5">
        {data.pending.length === 0 && (
          <Card>
            <EmptyState icon={<CalendarCheck className="size-6" />} title="No hay pagos pendientes" description="Cargá los vencimientos con Nuevo pago. Los que se repiten se crean solos." />
          </Card>
        )}
        {groups
          .filter((g) => g.rows.length > 0)
          .map((g) => (
            <Card key={g.key}>
              <CardHeader title={g.title} />
              <DataTable
                caption={g.title}
                rows={g.rows}
                rowKey={(o) => o.id}
                columns={[
                  {
                    key: "due",
                    header: "Vence",
                    hideBelow: "sm",
                    className: "sm:w-40",
                    cell: (o) => (
                      <>
                        <span className="num block text-ink">{formatDate(o.due_on)}</span>
                        <span className={o.days < 0 ? "text-xs font-medium text-bad" : "text-xs text-ink-subtle"}>{dueLabel(o.days)}</span>
                      </>
                    ),
                  },
                  {
                    key: "name",
                    header: "Pago",
                    cell: (o) => (
                      <div className="py-1.5">
                        <span className="flex flex-wrap items-center gap-x-2 font-medium">
                          {o.name}
                          {o.series_id && <Badge>Se repite</Badge>}
                        </span>
                        <span className={o.days < 0 ? "block text-xs font-medium text-bad sm:hidden" : "block text-xs text-ink-soft sm:hidden"}>
                          {formatDate(o.due_on)} · {dueLabel(o.days)}
                        </span>
                        <span className="block text-xs text-ink-subtle">{[o.category, o.notes].filter(Boolean).join(" · ")}</span>
                      </div>
                    ),
                  },
                  { key: "amount", header: "Importe", align: "right", cell: (o) => <Amount cents={o.amount_cents} /> },
                  {
                    key: "actions",
                    header: <span className="sr-only">Acciones</span>,
                    align: "right",
                    cell: (o) =>
                      manage && (
                        <div className="flex items-center justify-end gap-1 max-sm:flex-col-reverse max-sm:items-end max-sm:py-2">
                          <ReviewDialog
                            trigger="Cancelar"
                            variant="ghost"
                            title={`Cancelar ${o.name}`}
                            description={`Vencimiento del ${formatDate(o.due_on)}. Sale de la lista sin registrar ningún gasto.`}
                            noteLabel="Motivo"
                            noteRequired
                            noteName="reason"
                            confirm="Cancelar este pago"
                            success="Pago cancelado"
                            action={cancelObligationAction}
                            values={{ id: o.id }}
                          />
                          <ObligationButton categories={data.categories} today={today} item={o} />
                          {canPay && <PayButton item={o} methods={options.methods} boxes={options.boxes} today={today} />}
                        </div>
                      ),
                  },
                ]}
              />
            </Card>
          ))}

        {data.series.length > 0 && (
          <Card>
            <CardHeader title="Pagos que se repiten" description="Cada vencimiento aparece solo en la lista, con anticipación" />
            <DataTable
              caption="Pagos que se repiten"
              rows={data.series}
              rowKey={(s) => s.id}
              columns={[
                {
                  key: "name",
                  header: "Pago",
                  cell: (s) => (
                    <div className="py-1.5">
                      <span className="block font-medium">{s.name}</span>
                      <span className="block text-xs text-ink-subtle">{s.category}</span>
                    </div>
                  ),
                },
                { key: "every", header: "Frecuencia", hideBelow: "sm", cell: (s) => <span className="text-ink-soft">{frequencyLabel(s.every_months)}</span> },
                { key: "next", header: "Próximo", hideBelow: "sm", cell: (s) => <span className="num text-ink-soft">{formatDate(s.next_due_on)}</span> },
                { key: "amount", header: "Importe", align: "right", cell: (s) => <Amount cents={s.amount_cents} /> },
                {
                  key: "actions",
                  header: <span className="sr-only">Acciones</span>,
                  align: "right",
                  cell: (s) =>
                    manage && (
                      <div className="flex items-center justify-end gap-1 max-sm:flex-col-reverse max-sm:items-end max-sm:py-2">
                        <EndSeriesButton id={s.id} name={s.name} />
                        <ObligationButton categories={data.categories} today={today} series={s} />
                      </div>
                    ),
                },
              ]}
            />
          </Card>
        )}
      </div>
    </>
  );
}
