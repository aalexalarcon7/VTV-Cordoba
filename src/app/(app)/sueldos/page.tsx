import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { expenseOptions } from "@/server/expense-options";
import { rpc } from "@/server/rpc";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { cn, formatDate, formatMoney } from "@/lib/format";
import { ReviewDialog } from "../caja/review-dialog";
import { annulSalaryAction } from "./actions";
import { PaySalaryButton, RateButton, type PayOptions } from "./salary-forms";
import { CONCEPTS, PAY_PERIODS, monthName, shiftMonth, type Concept, type SalaryEmployee } from "./salary";

export const metadata: Metadata = { title: "Sueldos" };

type Payment = {
  id: string;
  full_name: string;
  concept: Concept;
  amount_cents: number;
  days: number | null;
  paid_on: string;
  method: string | null;
  box: string | null;
  expense_number: number | null;
  notes: string | null;
  status: "vigente" | "anulado";
  annul_reason: string | null;
};
type Overview = { month: string; current_month: string; employees: SalaryEmployee[]; payments: Payment[]; categories: { id: string; name: string }[]; default_category: string | null };

const jornales = (n: number) => `${Number(n).toLocaleString("es-AR")} ${Number(n) === 1 ? "jornal" : "jornales"}`;

function Remaining({ e }: { e: SalaryEmployee }) {
  if (e.pay_period === null) return <span className="text-xs text-ink-subtle">Sin sueldo cargado</span>;
  if (e.remaining_cents === null) return <span className="text-ink-faint">—</span>;
  const cents = Number(e.remaining_cents);
  if (cents === 0) return <Badge tone="ok">Pagado</Badge>;
  if (cents < 0) return <span className="whitespace-nowrap text-xs font-medium text-warn">{formatMoney(-cents)} de más</span>;
  return <span className="num font-medium">{formatMoney(cents)}</span>;
}

export default async function SalariesPage({ searchParams }: PageProps<"/sueldos">) {
  const session = await requirePermission("sueldos.ver");
  const sp = await searchParams;
  const requested = typeof sp.mes === "string" && /^\d{4}-\d{2}-01$/.test(sp.mes) && !Number.isNaN(Date.parse(sp.mes)) && sp.mes <= session.business_date ? sp.mes : undefined;
  const [data, expense] = await Promise.all([rpc<Overview>("salaries_overview", { month: requested }), expenseOptions(session)]);
  const { month, employees, payments } = data;
  const manage = can(session, "sueldos.gestionar");
  const options: PayOptions = { ...expense, categories: data.categories, defaultCategory: data.default_category };
  const canPay = manage && expense.methods.length > 0;
  const sum = (f: (e: SalaryEmployee) => number) => employees.reduce((s, e) => s + f(e), 0);
  const advances = sum((e) => Number(e.advance_cents));
  const missing = employees.filter((e) => Number(e.remaining_cents ?? 0) > 0).length;

  return (
    <>
      <PageHeader
        title="Sueldos"
        description={`Pagos de ${monthName(month)}`}
        actions={
          <>
            <ButtonLink href={`/sueldos?mes=${shiftMonth(month, -1)}`} icon={<ChevronLeft className="size-4" />}>
              Mes anterior
            </ButtonLink>
            {month < data.current_month && (
              <ButtonLink href={`/sueldos?mes=${shiftMonth(month, 1)}`} icon={<ChevronRight className="size-4" />}>
                Mes siguiente
              </ButtonLink>
            )}
          </>
        }
      />
      <div className="flex min-w-0 flex-col gap-5">
        <Card>
          <div className="grid grid-cols-1 divide-y divide-line-soft sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <StatTile label="Falta pagar" value={formatMoney(sum((e) => Math.max(0, Number(e.remaining_cents ?? 0))))} detail={missing === 1 ? "1 persona" : `${missing} personas`} />
            <StatTile label="Sueldos pagados" value={formatMoney(sum((e) => Number(e.salary_cents)) + advances)} detail={advances > 0 ? `Incluye ${formatMoney(advances)} de adelantos` : undefined} />
            <StatTile label="Aguinaldo, bonos y otros" value={formatMoney(sum((e) => Number(e.extra_cents)))} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Personal" />
          <DataTable
            caption="Sueldos por empleado"
            rows={employees}
            rowKey={(e) => e.id}
            empty={
              <EmptyState
                icon={<Users className="size-6" />}
                title="No hay empleados en este mes"
                action={
                  <Link href="/empleados" className="text-sm font-medium text-brand hover:underline">
                    Ir a Empleados
                  </Link>
                }
              />
            }
            columns={[
              {
                key: "name",
                header: "Empleado",
                cell: (e) => (
                  <div className="py-1.5">
                    <span className="block font-medium">{e.full_name}</span>
                    <span className="block text-xs text-ink-subtle">{e.rate_cents !== null && e.pay_period ? `${formatMoney(e.rate_cents)} ${PAY_PERIODS[e.pay_period].per}` : (e.position ?? "")}</span>
                    {e.hired_on && <span className="block text-xs text-warn">Ingresó el {formatDate(e.hired_on)}</span>}
                    {e.ended_on && <span className="block text-xs text-warn">Trabajó hasta el {formatDate(e.ended_on)}</span>}
                  </div>
                ),
              },
              {
                key: "paid",
                header: "Pagado",
                align: "right",
                hideBelow: "sm",
                cell: (e) => {
                  const paid = Number(e.salary_cents) + Number(e.advance_cents);
                  const detail = [
                    Number(e.advance_cents) > 0 && `${formatMoney(e.advance_cents)} de adelanto`,
                    Number(e.days) > 0 && jornales(e.days),
                    Number(e.extra_cents) > 0 && `más ${formatMoney(e.extra_cents)} aparte`,
                  ].filter(Boolean);
                  return (
                    <>
                      {paid > 0 ? <span className="num block">{formatMoney(paid)}</span> : <span className="text-ink-faint">—</span>}
                      {detail.length > 0 && <span className="block text-xs text-ink-subtle">{detail.join(" · ")}</span>}
                    </>
                  );
                },
              },
              { key: "remaining", header: "Falta", align: "right", cell: (e) => <Remaining e={e} /> },
              {
                key: "actions",
                header: <span className="sr-only">Acciones</span>,
                align: "right",
                cell: (e) =>
                  manage && (
                    <div className="flex items-center justify-end gap-1 max-sm:flex-col-reverse max-sm:items-end max-sm:py-2">
                      <RateButton employee={e} month={month} />
                      {canPay && <PaySalaryButton employee={e} month={month} today={session.business_date} options={options} />}
                    </div>
                  ),
              },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title="Pagos del mes" description="En Gastos y Caja figuran como «Pago al personal», sin el nombre" />
          <DataTable
            caption="Pagos del mes"
            rows={payments}
            rowKey={(p) => p.id}
            empty={<EmptyState icon={<Banknote className="size-6" />} title="Todavía no hay pagos de este mes" />}
            columns={[
              {
                key: "name",
                header: "Pago",
                cell: (p) => (
                  <div className={cn("py-1.5", p.status !== "vigente" && "text-ink-subtle")}>
                    <span className="block font-medium">{p.full_name}</span>
                    <span className="block text-xs text-ink-subtle">{[CONCEPTS[p.concept], p.days && jornales(p.days), formatDate(p.paid_on)].filter(Boolean).join(" · ")}</span>
                    {(p.annul_reason ?? p.notes) && <span className="block text-xs text-ink-subtle">{p.annul_reason ?? p.notes}</span>}
                  </div>
                ),
              },
              { key: "method", header: "Medio", hideBelow: "md", cell: (p) => <span className="text-ink-soft">{[p.method, p.box, p.expense_number && `Gasto N° ${p.expense_number}`].filter(Boolean).join(" · ")}</span> },
              { key: "amount", header: "Importe", align: "right", cell: (p) => <span className={cn("num font-medium", p.status !== "vigente" && "text-ink-subtle line-through")}>{formatMoney(p.amount_cents)}</span> },
              {
                key: "actions",
                header: <span className="sr-only">Acciones</span>,
                align: "right",
                cell: (p) =>
                  p.status !== "vigente" ? (
                    <Badge tone="muted">Anulado</Badge>
                  ) : (
                    manage &&
                    can(session, "gastos.anular") && (
                      <ReviewDialog
                        trigger="Anular"
                        variant="ghost"
                        title={`Anular el pago a ${p.full_name}`}
                        description={`${CONCEPTS[p.concept]} de ${formatMoney(p.amount_cents)}. Se anula el gasto y, si fue en efectivo, vuelve a la caja.`}
                        noteLabel="Motivo"
                        noteRequired
                        noteName="reason"
                        confirm="Anular pago"
                        success="Pago anulado"
                        action={annulSalaryAction}
                        values={{ id: p.id }}
                      />
                    )
                  ),
              },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
