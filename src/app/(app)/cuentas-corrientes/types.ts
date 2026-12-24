export type AccountStatus = {
  balance_cents: number;
  entries: number;
  last_movement: string | null;
  oldest_unpaid_on: string | null;
  /** null = plazo de pago sin definir en Configuración. */
  overdue_cents: number | null;
  overdue_days: number | null;
};

export type Account = {
  id: string;
  name: string;
  tax_id: string | null;
  phone: string | null;
  email: string | null;
  credit_limit_cents: number | null;
  notes: string | null;
  active: boolean;
};

export type StatementEntry = {
  id: string;
  business_date: string;
  kind: "cargo" | "pago" | "ajuste" | "reverso";
  amount_cents: number;
  balance_cents: number;
  description: string | null;
  reversed: boolean;
  created_by: string | null;
  inspection_id: string | null;
  inspection_number: number | null;
  plate: string | null;
  payment_id: string | null;
  payment_number: number | null;
  method: string | null;
  reference: string | null;
  surcharge_cents: number | null;
};

export type Statement = {
  account: Account;
  status: AccountStatus;
  term_days: number | null;
  plant: { nombre?: string | null; direccion?: string | null; cuit?: string | null; telefono?: string | null } | null;
  business_date: string;
  from: string;
  to: string;
  opening_cents: number;
  charges_cents: number;
  credits_cents: number;
  closing_cents: number;
  entries: StatementEntry[];
};

export const ENTRY_KIND: Record<StatementEntry["kind"], string> = { cargo: "Cargo", pago: "Pago", ajuste: "Ajuste", reverso: "Anulación" };

export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Saldo con signo explícito: un saldo negativo es plata a favor del cliente. */
export const balanceLabel = (cents: number) => (cents < 0 ? "Saldo a favor" : "Saldo deudor");
