/** Formatos locales (es-AR). Los importes viajan siempre en centavos. */
const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const moneyCents = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });
const integer = new Intl.NumberFormat("es-AR");

export function formatMoney(cents: number | null | undefined, opts: { cents?: boolean } = {}): string {
  if (cents === null || cents === undefined) return "—";
  const value = Number(cents) / 100;
  return opts.cents || !Number.isInteger(value) ? moneyCents.format(value) : money.format(value);
}

export function formatInt(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : integer.format(Number(n));
}

/** Convierte "45.000,50" o "45000.5" a centavos. Devuelve null si es inválido. */
export function parseMoneyToCents(input: string): number | null {
  const clean = input.replace(/\s|\$/g, "");
  if (!clean) return null;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean.replace(/\.(?=\d{3}(\D|$))/g, "");
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

const TZ = "America/Argentina/Cordoba";

function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  // Fechas "YYYY-MM-DD" son fechas operativas: se interpretan sin zona.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00-03:00`) : new Date(value);
}

export function formatDate(value: string | Date | null | undefined, style: "short" | "long" = "short"): string {
  if (!value) return "—";
  return toDate(value).toLocaleDateString("es-AR", {
    timeZone: TZ,
    day: "2-digit",
    month: style === "long" ? "long" : "2-digit",
    year: "numeric",
  });
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return toDate(value).toLocaleTimeString("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return `${formatDate(value)} ${formatTime(value)}`;
}

export function formatMonthYear(value: string | null | undefined): string {
  if (!value) return "—";
  return toDate(value).toLocaleDateString("es-AR", { timeZone: TZ, month: "2-digit", year: "numeric" });
}

export function weekdayLabel(value: string): string {
  return toDate(value).toLocaleDateString("es-AR", { timeZone: TZ, weekday: "short", day: "2-digit" });
}

export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Agrupa visualmente: AB123CD → "AB 123 CD", ABC123 → "ABC 123". */
export function displayPlate(plate: string | null | undefined): string {
  if (!plate) return "—";
  const p = normalizePlate(plate);
  let m = p.match(/^([A-Z]{2})(\d{3})([A-Z]{2})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  m = p.match(/^([A-Z]{3})(\d{3})$/);
  if (m) return `${m[1]} ${m[2]}`;
  m = p.match(/^([A-Z])(\d{3})([A-Z]{3})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  return p;
}

export function isValidPlate(input: string): boolean {
  const p = normalizePlate(input);
  return /^[A-Z]{2}\d{3}[A-Z]{2}$|^[A-Z]{3}\d{3}$|^[A-Z]\d{3}[A-Z]{3}$|^\d{3}[A-Z]{3}$/.test(p);
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
