import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requirePermission } from "@/server/auth/session";
import { AppError, rpc } from "@/server/rpc";
import { Alert, Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable, FilterBar, FilterField, filterControl, type Column } from "@/components/ui/data-table";
import { MetricChart, type Metric } from "@/components/charts/metric-chart";
import { StackedBar } from "@/components/charts/stacked-bar";
import { cn, formatDate, formatInt, formatMoney } from "@/lib/format";
import { presets, profit, reportParams, reportQuery, variation, type Report, type ResultCounts } from "./report";

export const metadata: Metadata = { title: "Reportes" };

const METHOD_COLORS: Record<string, string> = {
  efectivo: "var(--color-chart-1)",
  transferencia: "var(--color-chart-2)",
  tarjeta: "var(--color-chart-3)",
  cuenta_corriente: "var(--color-chart-4)",
};
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const BUCKET = { day: "Por día", week: "Por semana", month: "Por mes" } as const;
const signedMoney = (cents: number) => (cents < 0 ? `−${formatMoney(-cents)}` : formatMoney(cents));
const share = (n: number, total: number) => (total > 0 ? `${Math.round((n / total) * 100)}%` : "—");

/** Variación en tono neutro: que un gasto suba o baje no es bueno ni malo por sí solo. */
function Change({ now, before }: { now: number; before: number }) {
  const v = variation(now, before);
  if (v === null) return <span className="text-ink-faint">—</span>;
  const rounded = Math.round(v * 10) / 10;
  return (
    <span className="num whitespace-nowrap">
      {rounded > 0 ? "+" : rounded < 0 ? "−" : ""}
      {Math.abs(rounded).toLocaleString("es-AR")}%
    </span>
  );
}

function DownloadLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} download className="inline-flex h-9 items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-canvas">
      <Download className="size-4" aria-hidden />
      {children}
    </a>
  );
}

export default async function ReportsPage({ searchParams }: PageProps<"/reportes">) {
  const session = await requirePermission("reportes.ver");
  const sp = await searchParams;
  const params = reportParams((k) => sp[k]);
  let report: Report | null = null;
  let error: string | null = null;
  try {
    report = await rpc<Report>("report_summary", params);
  } catch (e) {
    if (!(e instanceof AppError) || e.code !== "PARAMETRO_INVALIDO") throw e;
    error = e.message;
  }
  const from = report?.from ?? params.from;
  const to = report?.to ?? params.to;

  return (
    <>
      <PageHeader
        title="Reportes"
        description={report ? `Del ${formatDate(report.from)} al ${formatDate(report.to)}, comparado con ${formatDate(report.prev_from)} al ${formatDate(report.prev_to)}` : undefined}
        actions={
          report && (
            <>
              <DownloadLink href={`/reportes/exportar?${reportQuery(report)}`}>Resumen CSV</DownloadLink>
              <DownloadLink href={`/reportes/exportar?${reportQuery(report, { tipo: "diario" })}`}>Detalle diario CSV</DownloadLink>
            </>
          )
        }
      />

      <Card className="mb-5">
        <FilterBar action="/reportes" resetHref="/reportes">
          <FilterField label="Desde">
            <input key={from} type="date" name="from" defaultValue={from} max={session.business_date} className={filterControl} />
          </FilterField>
          <FilterField label="Hasta">
            <input key={to} type="date" name="to" defaultValue={to} max={session.business_date} className={filterControl} />
          </FilterField>
          <FilterField label="Comparar con">
            <select key={params.compare} name="compare" defaultValue={params.compare} className={filterControl}>
              <option value="anterior">Período anterior</option>
              <option value="anio">Mismo período del año pasado</option>
            </select>
          </FilterField>
        </FilterBar>
        <nav aria-label="Períodos frecuentes" className="flex flex-wrap gap-1.5 px-4 py-2.5">
          {presets(session.business_date).map((p) => {
            const current = p.from === from && p.to === to;
            return (
              <Link
                key={p.label}
                href={`/reportes?${reportQuery({ ...p, compare: p.compare ?? params.compare })}`}
                aria-current={current ? "page" : undefined}
                className={cn("flex h-8 items-center rounded-md px-3 text-xs font-medium", current ? "bg-ink-2 text-white" : "text-ink-muted hover:bg-line-soft hover:text-ink")}
              >
                {p.label}
              </Link>
            );
          })}
        </nav>
      </Card>

      {error && <Alert tone="bad">{error}</Alert>}
      {report && <ReportBody r={report} />}
    </>
  );
}

function ReportBody({ r }: { r: Report }) {
  const [c, p] = [r.current, r.previous];
  const ins = c.inspections;
  const finished = ins.aprobado + ins.condicional + ins.rechazado;
  const result = profit(c);
  const outside = Number(c.expenses_cents ?? 0) - Number(c.expenses_profit_cents ?? 0);
  const versus = (now: number, before: number, format: (n: number) => string) =>
    variation(now, before) === null ? (
      `Antes ${format(before)}`
    ) : (
      <>
        <Change now={now} before={before} /> · antes {format(before)}
      </>
    );

  if (ins.total === 0 && !c.income_cents && !c.expenses_cents) {
    return (
      <Card>
        <EmptyState title="Sin movimientos en el período" description="Elegí otras fechas para ver verificaciones, ingresos y gastos." />
      </Card>
    );
  }

  const points = (value: (s: Report["series"][number]) => number) =>
    r.series.map((s) => ({
      key: s.from,
      label: s.from === s.to ? formatDate(s.from, "long") : `${formatDate(s.from)} al ${formatDate(s.to)}`,
      shortLabel: r.bucket === "month" ? MONTHS[Number(s.from.slice(5, 7)) - 1]! : r.bucket === "week" ? `${s.from.slice(8)}/${s.from.slice(5, 7)}` : s.from.slice(8),
      value: value(s),
    }));
  const metrics: Metric[] = [{ key: "count", label: "Verificaciones", unit: "count", ariaLabel: "Verificaciones del período", data: points((s) => s.count) }];
  if (r.finance) {
    metrics.unshift({ key: "income", label: "Ingresos", unit: "money", ariaLabel: "Ingresos del período", data: points((s) => Number(s.income_cents)) });
    metrics.push({ key: "expenses", label: "Gastos", unit: "money", ariaLabel: "Gastos del período", data: points((s) => Number(s.expenses_cents)) });
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Card>
        <div className={cn("grid grid-cols-1 divide-y divide-line-soft sm:grid-cols-2", r.finance && "xl:grid-cols-4 xl:divide-x xl:divide-y-0")}>
          {r.finance && (
            <>
              <StatTile label="Ingresos" value={formatMoney(c.income_cents)} detail={versus(c.income_cents!, p.income_cents!, formatMoney)} />
              <StatTile label="Gastos" value={formatMoney(c.expenses_profit_cents)} detail={versus(c.expenses_profit_cents!, p.expenses_profit_cents!, formatMoney)} />
              <StatTile label="Resultado" tone={result < 0 ? "bad" : "ok"} value={signedMoney(result)} detail={versus(result, profit(p), signedMoney)} />
            </>
          )}
          <StatTile label="Verificaciones" value={formatInt(ins.total)} detail={versus(ins.total, p.inspections.total, formatInt)} />
          {!r.finance && <StatTile label="Promedio por día con actividad" value={r.active_days > 0 ? formatInt(Math.round(ins.total / r.active_days)) : "—"} />}
        </div>
        {r.finance && (
          <p className="border-t border-line-soft px-4 py-2.5 text-xs text-ink-subtle">
            Resultado = ingresos menos gastos. Lo vendido en cuenta corriente cuenta como ingreso el día del servicio, aunque se cobre después.
            {outside > 0 && ` Además salieron ${formatMoney(outside)} en categorías que no afectan el resultado.`}
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Evolución" description={BUCKET[r.bucket]} />
          <div className="p-4">
            <MetricChart metrics={metrics} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Resultados" description={`${formatInt(finished)} verificaciones finalizadas`} />
          <div className="p-4">
            {finished > 0 ? (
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
              <p className="text-sm text-ink-subtle">No hay verificaciones finalizadas en el período.</p>
            )}
            {r.active_days > 0 && (
              <p className="mt-4 border-t border-line-soft pt-3 text-[13px] text-ink-muted">
                Promedio de <span className="num font-medium text-ink">{formatInt(Math.round(ins.total / r.active_days))}</span> por día, sobre {formatInt(r.active_days)} con actividad.
              </p>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Por categoría de vehículo" />
        <DataTable
          caption="Verificaciones por categoría"
          rows={r.by_category}
          rowKey={(x) => x.name}
          dense
          empty={<EmptyState title="Sin verificaciones" />}
          columns={[
            ...countColumns<Report["by_category"][number]>("Categoría"),
            ...(r.finance ? [{ key: "income", header: "Ingresos", align: "right" as const, cell: (x: Report["by_category"][number]) => <span className="num font-medium">{formatMoney(x.income_cents)}</span> }] : []),
          ]}
        />
        {Number(r.other_income_cents) > 0 && (
          <p className="border-t border-line-soft px-4 py-2.5 text-xs text-ink-subtle">
            Además ingresaron {formatMoney(r.other_income_cents)} que no corresponden a una verificación, como recargos en pagos de cuentas corrientes.
          </p>
        )}
      </Card>

      <Card>
        <CardHeader title="Por línea" />
        <DataTable caption="Verificaciones por línea" rows={r.by_line} rowKey={(x) => x.name} dense empty={<EmptyState title="Sin verificaciones" />} columns={countColumns<ResultCounts>("Línea")} />
      </Card>

      {r.income_by_method && r.expenses_by_category && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <Card>
            <CardHeader title="Ingresos por medio de pago" />
            {Number(c.income_cents) > 0 && (
              <div className="p-4">
                <StackedBar
                  ariaLabel="Ingresos por medio de pago"
                  valueFormat="money"
                  segments={r.income_by_method
                    .filter((m) => m.amount_cents > 0)
                    .map((m, i) => ({ key: m.name, label: m.name, value: Number(m.amount_cents), color: METHOD_COLORS[m.kind] ?? `var(--color-chart-${(i % 4) + 1})` }))}
                />
              </div>
            )}
            <DataTable caption="Ingresos por medio de pago" rows={r.income_by_method} rowKey={(x) => x.name} dense empty={<EmptyState title="Sin ingresos" />} columns={moneyColumns("Medio")} />
          </Card>
          <Card>
            <CardHeader title="Gastos por categoría" />
            <DataTable
              caption="Gastos por categoría"
              rows={r.expenses_by_category.map((x) => ({ ...x, note: x.affects_profit ? undefined : "No afecta el resultado" }))}
              rowKey={(x) => x.name}
              dense
              empty={<EmptyState title="Sin gastos" />}
              columns={moneyColumns("Categoría")}
            />
          </Card>
        </div>
      )}
    </div>
  );
}

function countColumns<T extends ResultCounts>(header: string): Column<T>[] {
  const finished = (x: T) => x.aprobado + x.condicional + x.rechazado;
  return [
    { key: "name", header, cell: (x) => <span className="font-medium">{x.name}</span> },
    { key: "count", header: "Cantidad", align: "right", cell: (x) => <span className="num">{formatInt(x.count)}</span> },
    { key: "prev", header: "Antes", align: "right", hideBelow: "sm", cell: (x) => <span className="num text-ink-subtle">{formatInt(x.prev_count)}</span> },
    { key: "change", header: "Variación", align: "right", hideBelow: "sm", cell: (x) => <Change now={x.count} before={x.prev_count} /> },
    { key: "ok", header: "Aprobado", align: "right", hideBelow: "lg", cell: (x) => <span className="num">{share(x.aprobado, finished(x))}</span> },
    { key: "warn", header: "Condicional", align: "right", hideBelow: "lg", cell: (x) => <span className="num">{share(x.condicional, finished(x))}</span> },
    { key: "bad", header: "Rechazado", align: "right", hideBelow: "lg", cell: (x) => <span className="num">{share(x.rechazado, finished(x))}</span> },
  ];
}

function moneyColumns(header: string): Column<{ name: string; amount_cents: number; prev_cents: number; note?: string }>[] {
  return [
    {
      key: "name",
      header,
      cell: (x) => (
        <>
          {x.name}
          {x.note && <span className="block text-xs text-ink-subtle">{x.note}</span>}
        </>
      ),
    },
    { key: "amount", header: "Importe", align: "right", cell: (x) => <span className="num font-medium">{formatMoney(x.amount_cents)}</span> },
    { key: "prev", header: "Antes", align: "right", hideBelow: "sm", cell: (x) => <span className="num text-ink-subtle">{formatMoney(x.prev_cents)}</span> },
    { key: "change", header: "Variación", align: "right", cell: (x) => <Change now={Number(x.amount_cents)} before={Number(x.prev_cents)} /> },
  ];
}
