"use client";

import { useState } from "react";
import { ColumnChart, type ColumnDatum } from "@/components/charts/column-chart";
import { cn, formatInt, formatMoney, weekdayLabel, formatDate } from "@/lib/format";

type Point = { date: string; count: number; income_cents: number | null };

export function DashboardChart({ series, finance }: { series: Point[]; finance: boolean }) {
  const [metric, setMetric] = useState<"count" | "income">("count");
  const data: ColumnDatum[] = series.map((p) => ({
    key: p.date,
    label: formatDate(p.date, "long"),
    shortLabel: series.length > 10 ? p.date.slice(8, 10) : weekdayLabel(p.date),
    value: metric === "count" ? p.count : (p.income_cents ?? 0),
  }));
  const compactMoney = (v: number) => (v >= 100_000_000 ? `$${(v / 100_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M` : `$${formatInt(Math.round(v / 100_000))} mil`);

  return (
    <div>
      {finance && (
        <div role="tablist" aria-label="Métrica del gráfico" className="mb-4 inline-flex rounded-md border border-line bg-canvas p-0.5">
          {(
            [
              ["count", "Verificaciones"],
              ["income", "Ingresos"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={metric === k}
              onClick={() => setMetric(k)}
              className={cn(
                "h-7 cursor-pointer rounded-[5px] px-3 text-xs font-medium transition-colors duration-100",
                metric === k ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-subtle hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <ColumnChart
        data={data}
        ariaLabel={metric === "count" ? "Verificaciones por día" : "Ingresos por día"}
        format={metric === "count" ? (v) => `${formatInt(v)} verificaciones` : (v) => formatMoney(v)}
        formatAxis={metric === "count" ? (v) => formatInt(v) : (v) => (v === 0 ? "0" : compactMoney(v))}
        height={190}
      />
    </div>
  );
}
