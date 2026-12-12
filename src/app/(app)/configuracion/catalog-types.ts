import type { FieldDef } from "./entity-dialog";

export type CatalogOverview = {
  categories: { id: string; code: string; name: string; description: string | null; validity_months: number | null; active: boolean; sort: number; tariff_cents: number | null; inspections: number }[];
  lines: { id: string; code: string; name: string; active: boolean; sort: number }[];
  defects: { id: string; code: string; description: string; group_name: string | null; active: boolean }[];
};

export const CATEGORY_FIELDS: FieldDef[] = [
  { name: "code", label: "Código", required: true, mono: true, hint: "Ej.: AUTO, MOTO, CARGA" },
  { name: "name", label: "Nombre", required: true },
  { name: "validity_months", label: "Vigencia de la oblea (meses)", type: "number", hint: "Vacío = pendiente de definir" },
  { name: "sort", label: "Orden", type: "number", hint: "Posición en Nueva verificación" },
  { name: "description", label: "Descripción", type: "textarea", span: 2 },
  { name: "active", label: "Activa (disponible para nuevas verificaciones)", type: "checkbox" },
];

export const LINE_FIELDS: FieldDef[] = [
  { name: "code", label: "Código", required: true, mono: true, hint: "Ej.: L1" },
  { name: "name", label: "Nombre", required: true, hint: "Ej.: Línea 1 · livianos" },
  { name: "sort", label: "Orden", type: "number" },
  { name: "active", label: "Activa", type: "checkbox" },
];

export const DEFECT_FIELDS: FieldDef[] = [
  { name: "code", label: "Código", required: true, mono: true, hint: "Ej.: FRE-01" },
  { name: "group_name", label: "Grupo", hint: "Ej.: Frenos, Luces, Dirección" },
  { name: "description", label: "Descripción", required: true, span: 2 },
  { name: "active", label: "Activo (aparece al cargar resultados)", type: "checkbox" },
];
