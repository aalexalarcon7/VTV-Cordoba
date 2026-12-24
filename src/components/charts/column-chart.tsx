"use client";

import { useId, useMemo, useState } from "react";
import { cn } from "@/lib/format";

export type ColumnDatum = { key: string; label: string; shortLabel: string; value: number };

/**
 * Columnas de una sola serie (sin leyenda). Specs: columna <= 24px, extremo
 * redondeado 4px y base recta, grilla hairline, tooltip por columna,
 * navegable con teclado y tabla equivalente para lectores de pantalla.
 */
export function ColumnChart({
  data,
  format,
  formatAxis,
  height = 180,
  ariaLabel,
  color = "var(--color-chart-1)",
}: {
  data: ColumnDatum[];
  format: (v: number) => string;
  formatAxis?: (v: number) => string;
  height?: number;
  ariaLabel: string;
  color?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const max = useMemo(() => niceMax(Math.max(1, ...data.map((d) => d.value))), [data]);
  const ticks = [max, max / 2, 0];
  const n = Math.max(1, data.length);
  // En el ancho de un celular entran unos 56 caracteres de eje; el resto se saltea.
  const labelChars = Math.max(1, ...data.map((d) => d.shortLabel.length)) + 1;
  const labelEvery = Math.max(n > 16 ? Math.ceil(n / 8) : 1, Math.ceil((n * labelChars) / 56));
  const a = active !== null ? data[active] : null;
  const axis = formatAxis ?? format;

  return (
    <div className="relative" role="figure" aria-label={ariaLabel} aria-describedby={tableId}>
      <div className="flex" style={{ height }}>
        <div className="relative w-12 shrink-0" aria-hidden>
          {ticks.map((t, i) => (
            <span key={i} className="num absolute right-2 -translate-y-1/2 text-[11px] text-ink-faint" style={{ top: `${(i / 2) * 100}%` }}>
              {axis(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {ticks.map((_, i) => (
            <div key={i} className="absolute inset-x-0 h-px bg-line" style={{ top: `${(i / 2) * 100}%` }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex items-end">
            {data.map((d, i) => (
              <button
                key={d.key}
                type="button"
                className={cn(
                  "relative flex h-full flex-1 cursor-default items-end justify-center focus:outline-none",
                  active === i && "bg-line-soft/70",
                )}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                aria-label={`${d.label}: ${format(d.value)}`}
              >
                {d.value > 0 && (
                  <span
                    className="block w-[62%] max-w-6 rounded-t-[4px] transition-opacity duration-150"
                    style={{
                      height: `${Math.max(1.5, (d.value / max) * 100)}%`,
                      background: color,
                      opacity: active === null || active === i ? 1 : 0.5,
                    }}
                  />
                )}
              </button>
            ))}
          </div>
          {a && active !== null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-[var(--shadow-pop)]"
              style={{ left: `${Math.min(92, Math.max(8, ((active + 0.5) / n) * 100))}%` }}
            >
              <div className="whitespace-nowrap text-ink-subtle">{a.label}</div>
              <div className="num whitespace-nowrap font-semibold text-ink">{format(a.value)}</div>
            </div>
          )}
        </div>
      </div>
      <div className="ml-12 mt-1.5 flex" aria-hidden>
        {data.map((d, i) => (
          <span key={d.key} className={cn("flex min-w-0 flex-1 justify-center whitespace-nowrap text-[11px] text-ink-faint", i % labelEvery !== 0 && "invisible")}>
            {d.shortLabel}
          </span>
        ))}
      </div>
      <table id={tableId} className="sr-only">
        <caption>{ariaLabel}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.label}</th>
              <td>{format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function niceMax(v: number) {
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}
