import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, CircleAlert, Info } from "lucide-react";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Card, CardHeader, PageHeader, Plate, ResultBadge, StatTile, StatusBadge, EmptyState } from "@/components/ui/display";
import { StackedBar } from "@/components/charts/stacked-bar";
import { DataTable } from "@/components/ui/data-table";
import { cn, formatDate, formatInt, formatMoney, formatTime } from "@/lib/format";
import { DashboardChart } from "./dashboard-chart";

export const metadata: Metadata = { title: "Panel" };

type Summary = {
  from: string;
  to: string;
  business_date: string;
  inspections: { total: number; finalizadas: number; aprobado: number; condicional: number; rechazado: number; reinspecciones: number; anuladas: number };
  open_now: number;
  by_category: { name: string; count: number }[];
  series: { date: string; count: number; income_cents: number | null }[];
  finance: null | {
    income_cents: number;
    income_by_method: { method: string; kind: string; amount_cents: number }[];
    expenses_cents: number;
    cash_today_cents: number | null;
    pending_settlement_cents: number;
    receivables_cents: number;
  };
  alerts: { level: "info" | "warning" | "danger"; code: string; message: string; href: string }[];
};

type Row = { id: string; number: number; plate: string; vehicle: string; category: string; status: string; result: string | null; created_at: string; methods: string | null };

const PERIODS = [
  { key: "hoy", label: "Hoy" },
  { key: "7d", label: "7 días" },
  { key: "30d", label: "30 días" },
  { key: "mes", label: "Mes en curso" },
] as const;

function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const METHOD_COLORS: Record<string, string> = {
  efectivo: "var(--color-chart-1)",
  transferencia: "var(--color-chart-2)",
  tarjeta: "var(--color-chart-3)",
  cuenta_corriente: "var(--color-chart-4)",
};

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const session = await requirePermission("dashboard.ver");
  const sp = await searchParams;
  const period = PERIODS.find((p) => p.key === sp.periodo)?.key ?? "hoy";
  const today = session.business_date;
  const from = period === "hoy" ? today : period === "7d" ? shift(today, -6) : period === "30d" ? shift(today, -29) : `${today.slice(0, 8)}01`;

  const [summary, chart, recent] = await Promise.all([
    rpc<Summary>("dashboard_summary", { from, to: today }),
    period === "hoy" ? rpc<Summary>("dashboard_summary", { from: shift(today, -13), to: today }) : null,
    rpc<{ rows: Row[] }>("inspections_list", { scope: "dia", page_size: 6 }).catch(() => ({ rows: [] as Row[] })),
  ]);
  const series = (chart ?? summary).series;
  const ins = summary.inspections;
  const f = summary.finance;
  const finalized = Math.max(1, ins.finalizadas);

  return (
    <>
      <PageHeader
        title="Panel"
        description={period === "hoy" ? `Jornada del ${formatDate(today, "long")}` : `Del ${formatDate(from)} al ${formatDate(today)}`}
        actions={
          <nav aria-label="Período" className="inline-flex rounded-md border border-line bg-surface p-0.5">
            {PERIODS.map((p) => (
              <Link
                key={p.key}
                href={p.key === "hoy" ? "/" : `/?periodo=${p.key}`}
                aria-current={period === p.key ? "page" : undefined}
                className={cn(
                  "flex h-7 items-center rounded-[5px] px-3 text-xs font-medium transition-colors duration-100",
                  period === p.key ? "bg-ink-2 text-white" : "text-ink-muted hover:bg-line-soft hover:text-ink",
                )}
              >
                {p.label}
              </Link>
            ))}
          </nav>
        }
      />

      {summary.alerts.length > 0 && (
        <ul className="mb-5 grid gap-2 md:grid-cols-2" aria-label="Alertas operativas">
          {summary.alerts.map((a) => {
            const Icon = a.level === "danger" ? CircleAlert : a.level === "warning" ? AlertTriangle : Info;
            return (
              <li key={a.code}>
                <Link
                  href={a.href}
                  className="group flex items-center gap-3 rounded-md border border-line bg-surface px-3.5 py-2.5 text-sm hover:border-line-strong"
                >
                  <Icon className={cn("size-4 shrink-0", a.level === "danger" ? "text-bad" : a.level === "warning" ? "text-warn" : "text-info")} aria-hidden />
                  <span className="min-w-0 flex-1 text-ink-soft">{a.message}</span>
                  <ArrowUpRight className="size-4 shrink-0 text-ink-faint group-hover:text-ink" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <Card className="mb-5">
        <div className="grid grid-cols-2 divide-line-soft sm:grid-cols-3 lg:grid-cols-6 lg:divide-x [&>*]:border-line-soft max-lg:[&>*]:border-b">
          <StatTile label="Verificaciones" value={formatInt(ins.total)} detail={ins.reinspecciones ? `${formatInt(ins.reinspecciones)} reinspecciones` : "Sin reinspecciones"} />
          <StatTile label="Aprobadas" tone="ok" value={formatInt(ins.aprobado)} detail={`${Math.round((ins.aprobado / finalized) * 100)}% de finalizadas`} />
          <StatTile label="Condicionales" tone="warn" value={formatInt(ins.condicional)} detail={`${Math.round((ins.condicional / finalized) * 100)}% de finalizadas`} />
          <StatTile label="Rechazadas" tone="bad" value={formatInt(ins.rechazado)} detail={`${Math.round((ins.rechazado / finalized) * 100)}% de finalizadas`} />
          <StatTile label="En curso ahora" value={formatInt(summary.open_now)} detail={<Link className="text-brand hover:underline" href="/pendientes">Ver pendientes</Link>} />
          {f ? (
            <StatTile label="Ingresos del período" value={formatMoney(f.income_cents)} detail={`Gastos ${formatMoney(f.expenses_cents)}`} />
          ) : (
            <StatTile label="Anuladas" value={formatInt(ins.anuladas)} detail="En el período" />
          )}
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Actividad diaria" description={period === "hoy" ? "Últimos 14 días" : "Período seleccionado"} />
          <div className="p-4 pt-4">
            <DashboardChart series={series} finance={Boolean(f)} />
          </div>
        </Card>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Resultados" description={`${formatInt(ins.finalizadas)} verificaciones finalizadas`} />
            <div className="p-4">
              {ins.finalizadas > 0 ? (
                <StackedBar
                  ariaLabel="Distribución de resultados"
                  valueFormat="int"
                  segments={[
                    { key: "a", label: "Aprobado", value: ins.aprobado, color: "var(--color-ok)" },
                    { key: "c", label: "Condicional", value: ins.condicional, color: "var(--color-warn-mark)" },
                    { key: "r", label: "Rechazado", value: ins.rechazado, color: "var(--color-bad)" },
                  ]}
                />
              ) : (
                <p className="text-sm text-ink-subtle">Todavía no hay verificaciones finalizadas en el período.</p>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Por categoría" />
            <ul className="flex flex-col gap-2.5 p-4">
              {summary.by_category.length === 0 && <li className="text-sm text-ink-subtle">Sin datos en el período.</li>}
              {summary.by_category.map((c) => {
                const max = summary.by_category[0]?.count || 1;
                return (
                  <li key={c.name} className="grid grid-cols-[minmax(0,10rem)_1fr_2.5rem] items-center gap-3 text-[13px]">
                    <span className="truncate text-ink-soft">{c.name}</span>
                    <span className="h-2 rounded-r-[3px] bg-line-soft">
                      <span className="block h-full rounded-r-[3px] bg-chart-1" style={{ width: `${(c.count / max) * 100}%` }} />
                    </span>
                    <span className="num text-right font-medium text-ink">{formatInt(c.count)}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      {f && (
        <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader title="Ingresos por medio de pago" description="Cobros vigentes del período (incluye recargos)" />
            <div className="p-4">
              {f.income_cents > 0 ? (
                <StackedBar
                  ariaLabel="Ingresos por medio de pago"
                  valueFormat="money"
                  segments={f.income_by_method.map((m, i) => ({
                    key: m.method,
                    label: m.method,
                    value: m.amount_cents,
                    color: METHOD_COLORS[m.kind] ?? `var(--color-chart-${(i % 4) + 1})`,
                  }))}
                />
              ) : (
                <p className="text-sm text-ink-subtle">Sin cobros en el período.</p>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Posición" description="Saldos al momento" />
            <div className="grid grid-cols-1 divide-y divide-line-soft">
              <StatTile label="Efectivo en caja principal" value={formatMoney(f.cash_today_cents)} detail={f.cash_today_cents === null ? "La caja de hoy todavía no registra movimientos" : "Apertura + movimientos del día"} />
              <StatTile label="Pendiente de acreditación" value={formatMoney(f.pending_settlement_cents)} detail="Transferencias y tarjetas" />
              <StatTile label="Cuentas corrientes a cobrar" value={formatMoney(f.receivables_cents)} />
            </div>
          </Card>
        </div>
      )}

      <Card className="mt-5">
        <CardHeader
          title="Últimos ingresos de hoy"
          actions={
            <Link href="/verificaciones" className="text-xs font-medium text-brand hover:underline">
              Ver autos del día
            </Link>
          }
        />
        <DataTable
          caption="Últimas verificaciones del día"
          rows={recent.rows}
          rowKey={(r) => r.id}
          dense
          empty={<EmptyState title="Sin verificaciones hoy" description="Las verificaciones registradas en la jornada aparecen acá." />}
          columns={[
            { key: "plate", header: "Dominio", cell: (r) => <Link href={`/verificaciones/${r.id}`} className="hover:opacity-80"><Plate plate={r.plate} size="sm" /></Link> },
            { key: "vehicle", header: "Vehículo", cell: (r) => <span className="text-ink-soft">{r.vehicle || "—"}</span>, hideBelow: "md" },
            { key: "category", header: "Categoría", cell: (r) => r.category, hideBelow: "lg" },
            { key: "status", header: "Estado", cell: (r) => <StatusBadge status={r.status} /> },
            { key: "result", header: "Resultado", cell: (r) => <ResultBadge result={r.result} />, hideBelow: "sm" },
            { key: "time", header: "Hora", align: "right", cell: (r) => <span className="num text-ink-subtle">{formatTime(r.created_at)}</span> },
          ]}
        />
      </Card>
    </>
  );
}
