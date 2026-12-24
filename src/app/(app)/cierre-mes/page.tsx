import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, CircleCheck, Lock, TriangleAlert } from "lucide-react";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { formatDate, formatInt, formatMoney } from "@/lib/format";
import { ReviewDialog } from "../caja/review-dialog";
import { profit, type PeriodTotals } from "../reportes/report";
import { reopenMonthAction } from "./actions";
import { CloseMonthButton } from "./close-month-button";

export const metadata: Metadata = { title: "Cierre de mes" };

type Status = "abierto" | "cerrado" | "reabierto";
type Check = { key: string; count: number; amount_cents: number | null; blocking: boolean; dates: string[] | null };
type Month = { month: string; status: Status; closed_at: string | null; closed_by: string | null; summary: PeriodTotals | null };
type Overview = {
  current_month: string;
  months: Month[];
  selected:
    | (Omit<Month, "summary"> & { ends_on: string; summary: PeriodTotals; checks: Check[]; reopened_at: string | null; reopened_by: string | null; reopen_reason: string | null })
    | null;
};

const STATUS = { abierto: { label: "Sin cerrar", tone: "neutral" }, cerrado: { label: "Cerrado", tone: "ok" }, reabierto: { label: "Reabierto", tone: "warn" } } as const;
const signedMoney = (cents: number) => (cents < 0 ? `−${formatMoney(-cents)}` : formatMoney(cents));
const monthName = (month: string) => new Date(`${month}T00:00:00Z`).toLocaleDateString("es-AR", { timeZone: "UTC", month: "long", year: "numeric" });
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Cada aviso dice qué quedó, qué conviene hacer y dónde. */
function describe(c: Check, from: string, to: string, closed: boolean): { title: string; help: string; href: string } {
  const n = (one: string, many: string) => (c.count === 1 ? `1 ${one}` : `${formatInt(c.count)} ${many}`);
  const money = c.amount_cents === null ? "" : ` · ${signedMoney(Number(c.amount_cents))}`;
  const history = `/verificaciones/historial?from=${from}&to=${to}&status=`;
  switch (c.key) {
    case "cajas_abiertas":
      return { title: n("caja sin cerrar", "cajas sin cerrar"), help: "Hay que cerrarlas para poder cerrar el mes.", href: "/caja" };
    case "cobros_pendientes":
      return { title: `${n("verificación sin cobrar", "verificaciones sin cobrar")}${money}`, help: "Si se cobran después, el ingreso cuenta en el mes en que se cobran.", href: `${history}pendiente_cobro` };
    case "en_inspeccion":
      return { title: n("verificación sin resultado", "verificaciones sin resultado"), help: "Quedaron en inspección. Cargá el resultado o anulalas.", href: `${history}en_inspeccion` };
    case "pagos_vencidos":
      return { title: `${n("pago vencido sin registrar", "pagos vencidos sin registrar")}${money}`, help: closed ? "Si lo pagás ahora, el gasto cuenta en el mes en curso." : "Si ya se pagó, registralo antes de cerrar para que el gasto quede en este mes.", href: "/pagos-vencimientos" };
    case "acreditaciones":
      return { title: `${n("cobro sin acreditar", "cobros sin acreditar")}${money}`, help: "Ya cuentan como ingreso. Se pueden acreditar después del cierre.", href: `/caja/acreditaciones?from=${from}&to=${to}` };
    case "entregas":
      return { title: `${n("entrega de efectivo sin confirmar", "entregas de efectivo sin confirmar")}${money}`, help: "Se pueden confirmar después del cierre.", href: "/caja/entregas" };
    case "caja_chica":
      return { title: `${n("gasto de caja chica sin aprobar", "gastos de caja chica sin aprobar")}${money}`, help: closed ? "Se pueden aprobar igual. Para anular alguno hay que reabrir el mes." : "Ya cuentan como gasto. Revisalos antes: después del cierre no se pueden anular.", href: "/caja/chica" };
    case "diferencias":
      return { title: `${n("caja con diferencia", "cajas con diferencia")}${money}`, help: "Lo contado no coincidió con lo esperado.", href: "/caja" };
    default:
      return { title: n("aviso", "avisos"), help: "", href: "/" };
  }
}

export default async function MonthClosingPage({ searchParams }: PageProps<"/cierre-mes">) {
  await requirePermission("periodos.cerrar");
  const sp = await searchParams;
  const month = typeof sp.mes === "string" && /^\d{4}-\d{2}-01$/.test(sp.mes) && !Number.isNaN(Date.parse(sp.mes)) ? sp.mes : undefined;
  const { months, selected, current_month } = await rpc<Overview>("period_overview", { month });

  if (!selected) {
    return (
      <>
        <PageHeader title="Cierre de mes" />
        <Card>
          <EmptyState icon={<Lock className="size-6" />} title="Todavía no hay meses para cerrar" description={`${capitalize(monthName(current_month))} se va a poder cerrar cuando termine.`} />
        </Card>
      </>
    );
  }

  const { summary: s, checks, status, ends_on } = selected;
  const name = monthName(selected.month);
  const closed = status === "cerrado";
  const blocked = checks.some((c) => c.blocking);
  const result = profit(s);
  const outside = Number(s.expenses_cents ?? 0) - Number(s.expenses_profit_cents ?? 0);

  return (
    <>
      <PageHeader
        title="Cierre de mes"
        description="Guarda los totales y evita que se modifiquen cobros y gastos de meses ya revisados."
        actions={
          closed ? (
            <ReviewDialog
              trigger="Reabrir mes"
              size="md"
              title={`Reabrir ${name}`}
              description="Se van a poder cargar y anular movimientos de ese mes. Cuando termines, volvé a cerrarlo."
              noteLabel="Motivo"
              noteRequired
              noteName="reason"
              confirm="Reabrir mes"
              success="Mes reabierto"
              action={reopenMonthAction}
              values={{ month: selected.month }}
            />
          ) : (
            <CloseMonthButton month={selected.month} name={name} warnings={checks.length} blocked={blocked} />
          )
        }
      />

      <div className="flex min-w-0 flex-col gap-5">
        <Card>
          <CardHeader
            title={
              <span className="flex flex-wrap items-center gap-2">
                {capitalize(name)}
                <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
              </span>
            }
            description={closed ? `Lo cerró ${selected.closed_by ?? "—"} el ${formatDate(selected.closed_at)}` : "Totales hasta ahora"}
            actions={
              <Link href={`/reportes?from=${selected.month}&to=${ends_on}`} className="text-[13px] font-medium text-brand hover:underline">
                Ver reporte
              </Link>
            }
          />
          <div className="grid grid-cols-1 divide-y divide-line-soft sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-y-0">
            <StatTile label="Ingresos" value={formatMoney(s.income_cents)} />
            <StatTile label="Gastos" value={formatMoney(s.expenses_profit_cents)} detail={outside > 0 ? `Más ${formatMoney(outside)} que no afectan el resultado` : undefined} />
            <StatTile label="Resultado" tone={result < 0 ? "bad" : "ok"} value={signedMoney(result)} />
            <StatTile label="Verificaciones" value={formatInt(s.inspections.total)} detail={`${formatInt(s.inspections.aprobado)} aprobadas`} />
          </div>
        </Card>

        {status === "reabierto" && (
          <Alert tone="warn" title="Este mes está reabierto">
            {selected.reopened_by} lo reabrió el {formatDate(selected.reopened_at)}: {selected.reopen_reason}
          </Alert>
        )}

        <Card>
          <CardHeader title={closed ? "Quedó pendiente de ese mes" : "Antes de cerrar"} />
          {checks.length === 0 ? (
            <p className="flex items-center gap-2.5 px-4 py-4 text-sm text-ink-soft">
              <CircleCheck className="size-4 shrink-0 text-ok" aria-hidden />
              {closed ? "No quedó nada pendiente." : "Está todo en orden para cerrar."}
            </p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {checks.map((c) => {
                const d = describe(c, selected.month, ends_on, closed);
                const Icon = c.blocking ? CircleAlert : TriangleAlert;
                return (
                  <li key={c.key} className="flex items-start gap-3 px-4 py-3 text-sm">
                    <Icon className={c.blocking ? "mt-0.5 size-4 shrink-0 text-bad" : "mt-0.5 size-4 shrink-0 text-warn"} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{d.title}</p>
                      <p className="text-[13px] text-ink-muted">{d.help}</p>
                      {c.dates && (
                        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
                          {c.dates.map((date) => (
                            <Link key={date} href={`/caja?fecha=${date}`} className="num font-medium text-brand hover:underline">
                              {formatDate(date)}
                            </Link>
                          ))}
                        </p>
                      )}
                    </div>
                    {!c.dates && (
                      <Link href={d.href} className="shrink-0 text-[13px] font-medium text-brand hover:underline">
                        Revisar<span className="sr-only"> {d.title}</span>
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Meses" />
          <DataTable
            caption="Meses"
            rows={months}
            rowKey={(m) => m.month}
            columns={[
              {
                key: "month",
                header: "Mes",
                cell: (m) => (
                  <Link href={`/cierre-mes?mes=${m.month}`} aria-current={m.month === selected.month ? "true" : undefined} className="font-medium text-brand hover:underline">
                    {capitalize(monthName(m.month))}
                  </Link>
                ),
              },
              { key: "status", header: "Estado", cell: (m) => <Badge tone={STATUS[m.status].tone}>{STATUS[m.status].label}</Badge> },
              { key: "closed", header: "Cierre", hideBelow: "md", cell: (m) => <span className="text-ink-soft">{m.status === "cerrado" ? `${formatDate(m.closed_at)} · ${m.closed_by ?? "—"}` : "—"}</span> },
              { key: "result", header: "Resultado", align: "right", cell: (m) => (m.summary ? <span className="num font-medium">{signedMoney(profit(m.summary))}</span> : <span className="text-ink-faint">—</span>) },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
