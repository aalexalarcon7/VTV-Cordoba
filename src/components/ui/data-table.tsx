import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn, formatInt } from "@/lib/format";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  /** Oculta la columna en pantallas chicas. */
  hideBelow?: "sm" | "md" | "lg";
};

const hide = { sm: "max-sm:hidden", md: "max-md:hidden", lg: "max-lg:hidden" } as const;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
  caption,
  dense,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
  caption?: string;
  dense?: boolean;
}) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-line">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  "h-9 whitespace-nowrap bg-canvas/60 px-3 text-left text-xs font-medium text-ink-subtle first:pl-4 last:pr-4",
                  c.align === "right" && "text-right",
                  c.align === "center" && "text-center",
                  c.hideBelow && hide[c.hideBelow],
                  c.className,
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="group border-b border-line-soft last:border-0 hover:bg-canvas/70">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn(
                    "px-3 align-middle text-ink first:pl-4 last:pr-4",
                    dense ? "h-10" : "h-12",
                    c.align === "right" && "text-right",
                    c.align === "center" && "text-center",
                    c.hideBelow && hide[c.hideBelow],
                    c.className,
                  )}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function hrefWith(basePath: string, params: Record<string, string | undefined>, page: number) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v && k !== "page") sp.set(k, v);
  if (page > 1) sp.set("page", String(page));
  const q = sp.toString();
  return q ? `${basePath}?${q}` : basePath;
}

export function Pagination({
  basePath,
  params,
  page,
  pageSize,
  total,
}: {
  basePath: string;
  params: Record<string, string | undefined>;
  page: number;
  pageSize: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const link = "inline-flex size-8 items-center justify-center rounded-md border border-line-strong bg-surface text-ink-soft hover:bg-canvas";
  return (
    <nav aria-label="Paginación" className="flex items-center justify-between gap-3 border-t border-line-soft px-4 py-2.5 text-xs text-ink-subtle">
      <span className="num">
        {formatInt(from)}–{formatInt(to)} de {formatInt(total)}
      </span>
      <div className="flex items-center gap-1.5">
        {page > 1 ? (
          <Link className={link} href={hrefWith(basePath, params, page - 1)} aria-label="Página anterior">
            <ChevronLeft className="size-4" />
          </Link>
        ) : (
          <span className={cn(link, "opacity-40")} aria-hidden>
            <ChevronLeft className="size-4" />
          </span>
        )}
        <span className="num px-1.5">
          {page} / {pages}
        </span>
        {page < pages ? (
          <Link className={link} href={hrefWith(basePath, params, page + 1)} aria-label="Página siguiente">
            <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className={cn(link, "opacity-40")} aria-hidden>
            <ChevronRight className="size-4" />
          </span>
        )}
      </div>
    </nav>
  );
}

/** Barra de filtros por GET: estado en la URL (enlazable, sin JS obligatorio). */
export function FilterBar({ children, action, resetHref }: { children: ReactNode; action: string; resetHref?: string }) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-2.5 border-b border-line-soft px-4 py-3" role="search">
      {children}
      <div className="flex items-center gap-1.5">
        <button type="submit" className="h-9 cursor-pointer rounded-md bg-ink-2 px-3.5 text-sm font-medium text-white hover:bg-ink">
          Filtrar
        </button>
        {resetHref && (
          <Link href={resetHref} className="inline-flex h-9 items-center rounded-md px-2.5 text-sm text-ink-muted hover:bg-line-soft">
            Limpiar
          </Link>
        )}
      </div>
    </form>
  );
}

const filterControl =
  "h-9 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink hover:border-ink-faint focus:border-brand focus:outline-none focus:ring-[3px] focus:ring-brand/15";

export function FilterField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1 text-xs font-medium text-ink-subtle", className)}>
      {label}
      {children}
    </label>
  );
}

export { filterControl };
