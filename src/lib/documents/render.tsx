import type { CSSProperties } from "react";
import { displayPlate, formatDate, formatMoney, formatMonthYear } from "@/lib/format";
import { INSPECTION_RESULT } from "@/lib/domain/labels";

/**
 * Formato de plantilla (document_templates.layout). Coordenadas en mm.
 * Pensado para incorporar los formatos definitivos de la planta sin código:
 * solo se edita el JSON de la plantilla (versionada en la base).
 */
export type TemplateElement =
  | { type: "text"; x: number; y: number; w: number; text: string; size?: number; weight?: string; align?: "left" | "center" | "right" }
  | { type: "field"; x: number; y: number; w: number; path: string; label?: string; format?: "plate" | "date" | "month_year" | "result" | "money"; size?: number; weight?: string; align?: "left" | "center" | "right" }
  | { type: "number"; x: number; y: number; w: number; label?: string; size?: number; align?: "left" | "center" | "right" }
  | { type: "list"; x: number; y: number; w: number; path: string; label?: string; size?: number }
  | { type: "box"; x: number; y: number; w: number; h: number };

export type TemplateLayout = {
  page: { width_mm: number; height_mm: number; margin_mm?: number; shape?: "rect" | "circle" };
  elements: TemplateElement[];
};

type Data = Record<string, unknown>;

function get(data: Data, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Data)[k] : undefined), data);
}

function resolve(data: Data, path: string): unknown {
  const parts = path.split("|").map((p) => get(data, p.trim()));
  return parts.length === 1 ? parts[0] : parts.filter((p) => p !== null && p !== undefined && p !== "").join(" ");
}

function format(value: unknown, fmt?: string): string {
  if (value === null || value === undefined || value === "") return "—";
  switch (fmt) {
    case "plate":
      return displayPlate(String(value));
    case "date":
      return formatDate(String(value));
    case "month_year":
      return formatMonthYear(String(value));
    case "result":
      return INSPECTION_RESULT[value as keyof typeof INSPECTION_RESULT]?.label.toUpperCase() ?? String(value);
    case "money":
      return formatMoney(Number(value));
    default:
      return String(value);
  }
}

const interpolate = (text: string, data: Data) => text.replace(/\{([a-z_.]+)\}/gi, (_, p: string) => format(get(data, p)));

export function DocumentRender({ layout, data, fullNumber, voided }: { layout: TemplateLayout; data: Data; fullNumber: string; voided?: boolean }) {
  const { page } = layout;
  const box = (el: { x: number; y: number; w: number }, extra?: CSSProperties): CSSProperties => ({ position: "absolute", left: `${el.x}mm`, top: `${el.y}mm`, width: `${el.w}mm`, ...extra });
  const font = (size = 10, weight = "400", align = "left"): CSSProperties => ({ fontSize: `${size}pt`, fontWeight: weight as CSSProperties["fontWeight"], textAlign: align as CSSProperties["textAlign"], lineHeight: 1.25 });

  return (
    <div
      className="doc-page relative overflow-hidden bg-white text-black"
      style={{ width: `${page.width_mm}mm`, height: `${page.height_mm}mm`, borderRadius: page.shape === "circle" ? "50%" : undefined }}
    >
      {layout.elements.map((el, i) => {
        if (el.type === "box") return <div key={i} style={{ ...box(el), height: `${el.h}mm`, background: "#000" }} />;
        if (el.type === "text") return <div key={i} style={{ ...box(el), ...font(el.size, el.weight, el.align) }}>{interpolate(el.text, data)}</div>;
        if (el.type === "number")
          return (
            <div key={i} style={{ ...box(el), ...font(el.size, "600", el.align) }}>
              {el.label && <span style={{ fontWeight: 400, fontSize: "0.75em", display: "block", color: "#444" }}>{el.label}</span>}
              <span style={{ fontFamily: "var(--font-mono)" }}>{fullNumber}</span>
            </div>
          );
        if (el.type === "list") {
          const items = (get(data, el.path) as unknown[]) ?? [];
          return (
            <div key={i} style={{ ...box(el), ...font(el.size) }}>
              {el.label && <div style={{ fontSize: "0.8em", color: "#444", marginBottom: "1mm" }}>{el.label}</div>}
              {items.length === 0 ? <div>Sin observaciones.</div> : <ol style={{ paddingLeft: "5mm", listStyle: "decimal" }}>{items.map((it, j) => <li key={j}>{String(it)}</li>)}</ol>}
            </div>
          );
        }
        return (
          <div key={i} style={{ ...box(el), ...font(el.size, el.weight, el.align) }}>
            {el.label && <span style={{ display: "block", fontSize: "7pt", fontWeight: 400, color: "#555", textTransform: "uppercase", letterSpacing: "0.04em" }}>{el.label}</span>}
            <span style={el.format === "plate" ? { fontFamily: "var(--font-mono)", letterSpacing: "0.06em" } : undefined}>{format(resolve(data, el.path), el.format)}</span>
          </div>
        );
      })}
      {voided && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="rotate-[-24deg] border-4 border-red-700 px-4 py-1 text-[28pt] font-bold tracking-widest text-red-700 opacity-80">ANULADO</span>
        </div>
      )}
    </div>
  );
}

/** Plantilla mínima de respaldo si el tipo no tiene una activa. */
export const FALLBACK_LAYOUT: TemplateLayout = {
  page: { width_mm: 148, height_mm: 105, margin_mm: 8 },
  elements: [
    { type: "text", x: 8, y: 8, w: 132, text: "Documento sin formato configurado", size: 10, weight: "700" },
    { type: "number", x: 8, y: 16, w: 132, size: 12, label: "Número" },
    { type: "field", x: 8, y: 32, w: 60, label: "Dominio", path: "vehicle.plate", format: "plate", size: 14, weight: "700" },
    { type: "field", x: 72, y: 32, w: 68, label: "Resultado", path: "inspection.result", format: "result", size: 12 },
    { type: "field", x: 8, y: 50, w: 132, label: "Titular", path: "owner.full_name", size: 10 },
  ],
};
