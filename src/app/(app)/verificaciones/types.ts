/** Formas de datos que devuelven las RPC de verificaciones. */
export type Catalog = {
  business_date: string;
  categories: { id: string; code: string; name: string; validity_months: number | null; tariff_cents: number | null; reinspection_tariff_cents: number | null }[];
  lines: { id: string; code: string; name: string }[];
  inspectors: { id: string; full_name: string }[];
  defects: { id: string; code: string; description: string; group_name: string | null }[];
  payment_methods: {
    id: string;
    code: string;
    name: string;
    kind: "efectivo" | "transferencia" | "tarjeta" | "cuenta_corriente" | "otro";
    affects_physical_cash: boolean;
    requires_reference: boolean;
    plans: { id: string; code: string; name: string; installments: number; surcharge_bps: number | null }[];
  }[];
  customer_accounts: { id: string; name: string }[];
  bank_accounts: { id: string; name: string }[];
};

export type VehicleLookup = {
  plate: string;
  found: boolean;
  vehicle?: { id: string; brand: string | null; model: string | null; year: number | null; chassis_number: string | null; engine_number: string | null; engine_brand: string | null; body_brand: string | null; body_type: string | null; fuel: string | null; category_id: string | null };
  owner?: {
    id: string;
    doc_type: string;
    doc_number: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    city: string | null;
    province: string | null;
    postal_code: string | null;
    whatsapp_consent: boolean;
  } | null;
  open_inspection?: { id: string; number: number; status: string } | null;
  last_inspections?: { id: string; number: number; kind: string; result: string | null; status: string; business_date: string; valid_until: string | null }[];
  reinspection?: {
    parent_id: string;
    parent_number: number;
    parent_result: string;
    parent_date: string;
    deadline: string | null;
    expired: boolean;
    pending_defects: { id: string; description: string }[];
  } | null;
};

export type InspectionDetail = {
  inspection: {
    id: string;
    number: number;
    kind: "inicial" | "reinspeccion";
    status: "en_inspeccion" | "pendiente_cobro" | "finalizada" | "anulada";
    result: "aprobado" | "condicional" | "rechazado" | null;
    amount_cents: number;
    observations: string | null;
    valid_until: string | null;
    reinspection_deadline: string | null;
    business_date: string;
    created_at: string;
    created_by: string;
    finalized_at: string | null;
    annulled_at: string | null;
    annul_reason: string | null;
    parent_inspection_id: string | null;
    driver_name: string | null;
    driver_doc: string | null;
  };
  vehicle: { plate: string; year?: number | null } & Partial<Record<"brand" | "model" | "chassis_number" | "engine_number" | "engine_brand" | "body_brand" | "body_type" | "fuel", string | null>>;
  owner: ({ doc_type: string; doc_number: string; full_name: string } & Partial<Record<"phone" | "email" | "address" | "city" | "province" | "postal_code", string | null>>) | null;
  category: { id: string; code: string; name: string };
  line: { id: string; name: string } | null;
  created_by_name: string | null;
  inspector_name: string | null;
  defects: { id: string; description: string; notes: string | null; resolved_by_inspection_id: string | null }[];
  parent: { id: string; number: number; result: string } | null;
  parent_defects: { id: string; description: string; notes: string | null; resolved_by_inspection_id: string | null }[];
  reinspection: { id: string; number: number; status: string; result: string | null } | null;
  payment_lines: {
    id: string;
    method: string;
    method_kind: string;
    plan: string | null;
    amount_cents: number;
    surcharge_cents: number;
    reference: string | null;
    status: string;
    settlement_status: string;
    account: string | null;
  }[];
  documents: { id: string; kind: string; kind_name: string; full_number: string; status: string; print_count: number; outdated: boolean; mode: string | null; issued_at: string }[];
  photo: { id: string; created_at: string } | null;
  events: {
    event: string;
    from_status: string | null;
    to_status: string | null;
    actor: string | null;
    occurred_at: string;
    /** Solo en las correcciones de datos. */
    data: { reason: string | null; changes: { field: string; from: string | null; to: string | null }[] } | null;
  }[];
};
