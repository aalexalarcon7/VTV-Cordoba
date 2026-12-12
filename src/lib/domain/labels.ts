/** Vocabulario de negocio para la interfaz (un único lugar). */
export const INSPECTION_STATUS = {
  en_inspeccion: { label: "En inspección", tone: "info" },
  pendiente_cobro: { label: "Pendiente de cobro", tone: "brand" },
  finalizada: { label: "Finalizada", tone: "neutral" },
  anulada: { label: "Anulada", tone: "muted" },
} as const;

export const INSPECTION_RESULT = {
  aprobado: { label: "Aprobado", tone: "ok", key: "1" },
  condicional: { label: "Condicional", tone: "warn", key: "2" },
  rechazado: { label: "Rechazado", tone: "bad", key: "3" },
} as const;

export type InspectionStatus = keyof typeof INSPECTION_STATUS;
export type InspectionResult = keyof typeof INSPECTION_RESULT;

export const CASH_MOVEMENT_KIND: Record<string, string> = {
  cobro: "Cobro",
  gasto: "Gasto",
  deposito_bancario: "Depósito bancario",
  entrega_jefe: "Entrega al jefe",
  transferencia_entre_cajas: "Transferencia entre cajas",
  ingreso_extra: "Ingreso",
  egreso_extra: "Egreso",
  ajuste: "Ajuste",
  reverso: "Reverso",
};

export const SETTLEMENT_STATUS: Record<string, string> = {
  no_aplica: "—",
  pendiente: "A acreditar",
  acreditado: "Acreditado",
  rechazado: "Rechazado",
};

export type Tone = "ok" | "warn" | "bad" | "info" | "brand" | "neutral" | "muted";
