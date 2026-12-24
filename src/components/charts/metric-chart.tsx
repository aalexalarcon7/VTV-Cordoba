"use client";

import { useState } from "react";
import { cn, formatInt, formatMoney } from "@/lib/format";
import { ColumnChart, type ColumnDatum } from "./column-chart";

export type Metric = { key: string; label: string; unit: "count" | "money"; ariaLabel: string; data: ColumnDatum[] };

const compactMoney = (v: number) =>
  v === 0 ? "0" : v >= 100_000_000 ? `$${(v / 100_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M` : `$${formatInt(Math.round(v / 100_000))} mil`;

/** Columnas con selector de métrica: una medida por vez, nunca doble eje. */
export function MetricChart({ metrics, height = 190 }: { metrics: Metric[]; height?: number }) {
  const [key, setKey] = useState(metrics[0]!.key);
  const metric = metrics.find((m) => m.key === key) ?? metrics[0]!;
  return (
    <div>
      {metrics.length > 1 && (
        <div role="group" aria-label="Métrica del gráfico" className="mb-4 inline-flex rounded-md border border-line bg-canvas p-0.5">
          {metrics.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={metric.key === m.key}
              onClick={() => setKey(m.key)}
              className={cn(
                "h-7 cursor-pointer rounded-[5px] px-3 text-xs font-medium transition-colors duration-100",
                metric.key === m.key ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]" : "text-ink-subtle hover:text-ink",
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}
      <ColumnChart
        data={metric.data}
        ariaLabel={metric.ariaLabel}
        format={metric.unit === "count" ? (v) => `${formatInt(v)} verificaciones` : (v) => formatMoney(v)}
        formatAxis={metric.unit === "count" ? formatInt : compactMoney}
        height={height}
      />
    </div>
  );
}
