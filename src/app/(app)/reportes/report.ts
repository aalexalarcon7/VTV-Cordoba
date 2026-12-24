/** Tipos y parámetros compartidos por la pantalla y la exportación. */
export type PeriodTotals = {
  inspections: { total: number; aprobado: number; condicional: number; rechazado: number; anuladas: number };
  income_cents?: number;
  expenses_cents?: number;
  expenses_profit_cents?: number;
};

export type ResultCounts = { name: string; count: number; prev_count: number; aprobado: number; condicional: number; rechazado: number };

export type Report = {
  from: string;
  to: string;
  prev_from: string;
  prev_to: string;
  compare: "anterior" | "anio";
  business_date: string;
  finance: boolean;
  bucket: "day" | "week" | "month";
  current: PeriodTotals;
  previous: PeriodTotals;
  active_days: number;
  by_category: (ResultCounts & { income_cents: number | null })[];
  by_line: ResultCounts[];
  other_income_cents: number | null;
  income_by_method: { name: string; kind: string; amount_cents: number; prev_cents: number }[] | null;
  expenses_by_category: { name: string; affects_profit: boolean; amount_cents: number; prev_cents: number }[] | null;
  series: { from: string; to: string; count: number; income_cents: number | null; expenses_cents: number | null }[];
};

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function reportParams(get: (key: string) => unknown) {
  const from = get("from");
  const to = get("to");
  return { from: isDate(from) ? from : undefined, to: isDate(to) ? to : undefined, compare: get("compare") === "anio" ? "anio" : "anterior" };
}

export function reportQuery(p: { from?: string; to?: string; compare?: string }, extra: Record<string, string> = {}) {
  const sp = new URLSearchParams();
  if (p.from) sp.set("from", p.from);
  if (p.to) sp.set("to", p.to);
  if (p.compare === "anio") sp.set("compare", "anio");
  for (const [k, v] of Object.entries(extra)) sp.set(k, v);
  return sp.toString();
}

export const profit = (t: PeriodTotals) => (t.income_cents ?? 0) - (t.expenses_profit_cents ?? 0);

/** Variación porcentual; null si no hay base positiva con la cual comparar. */
export const variation = (current: number, previous: number) => (previous > 0 ? ((current - previous) / previous) * 100 : null);

export function presets(today: string): { label: string; from: string; to: string; compare?: string }[] {
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const day = (year: number, month: number, d: number) => new Date(Date.UTC(year, month - 1, d)).toISOString().slice(0, 10);
  return [
    { label: "Mes en curso", from: day(y, m, 1), to: today },
    { label: "Mes anterior", from: day(y, m - 1, 1), to: day(y, m, 0) },
    { label: "Últimos 3 meses", from: day(y, m - 3, 1), to: day(y, m, 0) },
    // Contra los días previos no dice nada: el año siempre se compara con el anterior.
    { label: "Año en curso", from: day(y, 1, 1), to: today, compare: "anio" },
  ];
}
