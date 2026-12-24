"use client";

import { useState } from "react";
import { cn, formatInt, formatMoney } from "@/lib/format";

export type Segment = { key: string; label: string; value: number; color: string };

/**
 * Barra apilada horizontal (composición de un total). Separación de 2px en
 * color de superficie entre segmentos; la leyenda lleva valor y porcentaje,
 * por lo que la identidad nunca depende solo del color.
 */
export function StackedBar({ segments, valueFormat, ariaLabel }: { segments: Segment[]; valueFormat: "int" | "money"; ariaLabel: string }) {
  const format = (v: number) => (valueFormat === "money" ? formatMoney(v) : formatInt(v));
  const [active, setActive] = useState<string | null>(null);
  const total = segments.reduce((s, x) => s + x.value, 0);
  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  const share = (v: number) => `${pct(v).toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  const visible = segments.filter((s) => s.value > 0);

  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-[4px] bg-line-soft" role="img" aria-label={ariaLabel}>
        {visible.map((s) => (
          <div
            key={s.key}
            className="h-full transition-opacity duration-150 first:rounded-l-[4px] last:rounded-r-[4px]"
            style={{ width: `${pct(s.value)}%`, background: s.color, opacity: active === null || active === s.key ? 1 : 0.4 }}
            onMouseEnter={() => setActive(s.key)}
            onMouseLeave={() => setActive(null)}
            title={`${s.label}: ${format(s.value)} (${share(s.value)})`}
          />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {segments.map((s) => (
          <li
            key={s.key}
            className={cn("flex items-center gap-2 rounded px-1 py-0.5 text-[13px]", active === s.key && "bg-line-soft")}
            onMouseEnter={() => setActive(s.key)}
            onMouseLeave={() => setActive(null)}
          >
            <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: s.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-ink-soft">{s.label}</span>
            <span className="num font-medium text-ink">{format(s.value)}</span>
            <span className="num w-12 text-right text-xs text-ink-subtle">{share(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
