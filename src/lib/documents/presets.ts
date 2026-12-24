import type { TemplateLayout } from "./render";
import certificate from "./certificate-layout.json";

/**
 * Formatos base PROVISORIOS para empezar. No representan ningún requisito
 * normativo: la planta los reemplaza por sus formatos definitivos.
 */
export const LAYOUT_PRESETS: { key: string; kind: "oblea" | "formulario"; label: string; layout: TemplateLayout }[] = [
  // Papel ya impreso y numerado: solo se escriben los datos. Las posiciones se
  // estimaron de una foto; las guías se ven en pantalla y nunca se imprimen.
  { key: "certificado_preimpreso", kind: "formulario", label: "Certificado preimpreso (frente y dorso)", layout: certificate as TemplateLayout },
  // Oblea ya impresa y numerada: el vencimiento se marca perforando mes y año.
  { key: "oblea_perforada", kind: "oblea", label: "Oblea preimpresa para perforar", layout: { page: { width_mm: 100, height_mm: 58, mode: "punch" }, elements: [] } },
  {
    key: "oblea_circular",
    kind: "oblea",
    label: "Oblea circular 90 mm",
    layout: {
      page: { width_mm: 90, height_mm: 90, margin_mm: 4, shape: "circle" },
      elements: [
        { type: "text", x: 0, y: 12, w: 90, text: "{plant.nombre}", size: 7, align: "center", weight: "600" },
        { type: "text", x: 0, y: 22, w: 90, text: "VERIFICACIÓN TÉCNICA", size: 8, align: "center", weight: "700" },
        { type: "field", x: 0, y: 34, w: 90, path: "vehicle.plate", format: "plate", size: 20, align: "center", weight: "800" },
        { type: "field", x: 0, y: 50, w: 90, label: "Vence", path: "inspection.valid_until", format: "month_year", size: 11, align: "center", weight: "700" },
        { type: "number", x: 0, y: 66, w: 90, size: 8, align: "center" },
      ],
    },
  },
  {
    key: "formulario_a4",
    kind: "formulario",
    label: "Formulario A4",
    layout: {
      page: { width_mm: 210, height_mm: 297, margin_mm: 14 },
      elements: [
        { type: "text", x: 14, y: 14, w: 120, text: "{plant.nombre}", size: 13, weight: "700" },
        { type: "text", x: 14, y: 21, w: 120, text: "Informe de verificación técnica vehicular", size: 10 },
        { type: "number", x: 136, y: 14, w: 60, size: 12, align: "right", label: "Formulario N°" },
        { type: "box", x: 14, y: 32, w: 182, h: 0.3 },
        { type: "field", x: 14, y: 40, w: 60, label: "Dominio", path: "vehicle.plate", format: "plate", size: 14, weight: "700" },
        { type: "field", x: 78, y: 40, w: 60, label: "Verificación N°", path: "inspection.number", size: 11 },
        { type: "field", x: 142, y: 40, w: 54, label: "Fecha", path: "inspection.business_date", format: "date", size: 11 },
        { type: "field", x: 14, y: 56, w: 90, label: "Marca y modelo", path: "vehicle.brand|vehicle.model", size: 11 },
        { type: "field", x: 108, y: 56, w: 88, label: "Categoría", path: "category.name", size: 11 },
        { type: "field", x: 14, y: 72, w: 90, label: "Chasis", path: "vehicle.chassis_number", size: 10 },
        { type: "field", x: 108, y: 72, w: 88, label: "Motor", path: "vehicle.engine_number", size: 10 },
        { type: "field", x: 14, y: 88, w: 90, label: "Titular", path: "owner.full_name", size: 11 },
        { type: "field", x: 108, y: 88, w: 88, label: "Documento", path: "owner.doc_type|owner.doc_number", size: 11 },
        { type: "box", x: 14, y: 102, w: 182, h: 0.3 },
        { type: "field", x: 14, y: 110, w: 60, label: "Resultado", path: "inspection.result", format: "result", size: 16, weight: "800" },
        { type: "field", x: 78, y: 110, w: 60, label: "Vigencia hasta", path: "inspection.valid_until", format: "date", size: 11 },
        { type: "field", x: 142, y: 110, w: 54, label: "Reinspección hasta", path: "inspection.reinspection_deadline", format: "date", size: 11 },
        { type: "list", x: 14, y: 130, w: 182, label: "Defectos y observaciones", path: "defects", size: 10 },
        { type: "field", x: 14, y: 250, w: 90, label: "Inspector", path: "inspector.full_name", size: 10 },
        { type: "text", x: 14, y: 280, w: 182, text: "Formato provisorio — pendiente de definición por la planta", size: 7, align: "center" },
      ],
    },
  },
];

/** Datos FICTICIOS para previsualizar formatos. Nunca se imprimen. */
export const SAMPLE_DOCUMENT_DATA: Record<string, unknown> = {
  plant: { nombre: "Planta de ejemplo", direccion: null, cuit: null, telefono: null },
  vehicle: { plate: "AB123CD", brand: "Marca", model: "Modelo", year: 2020, chassis_number: "CHASIS0000000", engine_number: "MOTOR000000", engine_brand: "Marca", body_brand: "Marca", body_type: "Tipo de carrocería", fuel: "Combustible" },
  owner: { full_name: "Titular de ejemplo", doc_type: "DNI", doc_number: "00000000", address: "Domicilio de ejemplo 123", city: "Localidad", province: "Provincia", postal_code: "0000" },
  driver: { full_name: "Usuario de ejemplo", doc_number: "00000000" },
  documents: { oblea: "0000000" },
  category: { code: "AUTO", name: "Categoría de ejemplo" },
  inspection: { number: 1, kind: "inicial", result: "aprobado", business_date: "2026-01-15", valid_until: "2027-01-15", reinspection_deadline: null, observations: null },
  inspector: { full_name: "Inspector de ejemplo" },
  defects: [],
};
