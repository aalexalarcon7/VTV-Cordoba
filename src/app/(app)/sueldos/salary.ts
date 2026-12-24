/** Tipos y textos compartidos por la pantalla y los formularios. */
export type PayPeriod = "mensual" | "quincenal" | "jornal";
export type Concept = "sueldo" | "adelanto" | "aguinaldo" | "bono" | "otro";

export type SalaryEmployee = {
  id: string;
  full_name: string;
  position: string | null;
  hired_on: string | null;
  ended_on: string | null;
  pay_period: PayPeriod | null;
  rate_cents: number | null;
  rate_from: string | null;
  expected_cents: number | null;
  salary_cents: number;
  advance_cents: number;
  extra_cents: number;
  days: number;
  remaining_cents: number | null;
};

export const PAY_PERIODS: Record<PayPeriod, { label: string; per: string; amount: string }> = {
  mensual: { label: "Por mes", per: "por mes", amount: "Sueldo por mes" },
  quincenal: { label: "Por quincena", per: "por quincena", amount: "Importe por quincena" },
  jornal: { label: "Por jornal", per: "por jornal", amount: "Importe por jornal" },
};
export const CONCEPTS: Record<Concept, string> = { sueldo: "Sueldo", adelanto: "Adelanto", aguinaldo: "Aguinaldo", bono: "Bono", otro: "Otro" };

export const monthName = (month: string) => new Date(`${month}T00:00:00Z`).toLocaleDateString("es-AR", { timeZone: "UTC", month: "long", year: "numeric" });
export const shiftMonth = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 10);
