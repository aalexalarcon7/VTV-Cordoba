import { MetricChart, type Metric } from "@/components/charts/metric-chart";
import { formatDate, weekdayLabel } from "@/lib/format";

type Point = { date: string; count: number; income_cents: number | null };

export function DashboardChart({ series, finance }: { series: Point[]; finance: boolean }) {
  const points = (value: (p: Point) => number) =>
    series.map((p) => ({
      key: p.date,
      label: formatDate(p.date, "long"),
      shortLabel: series.length > 10 ? p.date.slice(8, 10) : weekdayLabel(p.date),
      value: value(p),
    }));
  const metrics: Metric[] = [{ key: "count", label: "Verificaciones", unit: "count", ariaLabel: "Verificaciones por día", data: points((p) => p.count) }];
  if (finance) metrics.push({ key: "income", label: "Ingresos", unit: "money", ariaLabel: "Ingresos por día", data: points((p) => p.income_cents ?? 0) });
  return <MetricChart metrics={metrics} />;
}
