import type { CSSProperties } from "react";
import { displayPlate, formatDate, formatMoney, formatMonthYear } from "@/lib/format";
import { INSPECTION_RESULT } from "@/lib/domain/labels";

/**
 * Formato de plantilla (document_templates.layout). Coordenadas en mm.
 * Pensado para incorporar los formatos definitivos de la planta sin código:
 * solo se edita el JSON de la plantilla (versionada en la base).
 */
type Align = "left" | "center" | "right";
type Base = {
  x: number;
  y: number;
  w: number;
  /** Nombre para el editor de posiciones y los avisos de datos faltantes. */
  name?: string;
  /** Parte del papel preimpreso: se ve en pantalla y nunca se imprime. */
  guide?: boolean;
};
type TextStyle = { size?: number; weight?: string; align?: Align; font?: "serif"; upper?: boolean };
export type FieldFormat = "plate" | "date" | "date_dash" | "month_year" | "result" | "money" | "doc" | "plain";

export type TemplateElement =
  | (Base & TextStyle & { type: "text"; text: string; rotate?: number })
  | (Base & TextStyle & { type: "field"; path: string; label?: string; format?: FieldFormat; empty?: string })
  | (Base & { type: "number"; label?: string; size?: number; align?: Align })
  | (Base & { type: "list"; path: string; label?: string; size?: number })
  | (Base & { type: "box"; h: number })
  | (Base & { type: "photo"; h: number });

/**
 * mode "preprinted": papel ya impreso y numerado, solo se escriben los datos.
 * mode "punch": no se imprime; se muestra qué mes y año perforar.
 */
export type TemplateLayout = {
  page: { width_mm: number; height_mm: number; margin_mm?: number; shape?: "rect" | "circle"; mode?: "normal" | "preprinted" | "punch" };
  elements: TemplateElement[];
  back?: TemplateElement[];
};
export type PrintOffset = { x: number; y: number };

type Data = Record<string, unknown>;

function get(data: Data, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as Data)[k] : undefined), data);
}

function resolve(data: Data, path: string): unknown {
  const parts = path.split("|").map((p) => get(data, p.trim()));
  return parts.length === 1 ? parts[0] : parts.filter((p) => p !== null && p !== undefined && p !== "").join(" ");
}

const isBlank = (value: unknown) => value === null || value === undefined || value === "";

function format(value: unknown, fmt?: string, blank = "—"): string {
  if (isBlank(value)) return blank;
  switch (fmt) {
    case "plate":
      return displayPlate(String(value));
    case "date":
      return formatDate(String(value));
    case "date_dash":
      return formatDate(String(value)).replaceAll("/", "-");
    case "doc":
      return /^\d{7,8}$/.test(String(value)) ? String(value).replace(/\B(?=(\d{3})+$)/g, ".") : String(value);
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

/** Reemplaza {ruta} o {ruta:formato}. */
const interpolate = (text: string, data: Data, blank?: string) => text.replace(/\{([a-z_.]+)(?::([a-z_]+))?\}/gi, (_, p: string, fmt?: string) => format(get(data, p), fmt, blank));

/** Datos que el papel pide y no están cargados. */
export function missingFields(elements: TemplateElement[], data: Data): string[] {
  return elements.flatMap((el) => (el.type === "field" && !el.guide && el.empty === undefined && isBlank(resolve(data, el.path)) ? [el.name ?? el.label ?? el.path] : []));
}

type RenderProps = {
  layout: TemplateLayout;
  data: Data;
  fullNumber: string;
  voided?: boolean;
  side?: "front" | "back";
  photoUrl?: string | null;
  /** Corrimiento de la impresora: se aplica solo al imprimir. */
  offset?: PrintOffset;
};

export function DocumentRender({ layout, data, fullNumber, voided, side = "front", photoUrl, offset }: RenderProps) {
  const { page } = layout;
  const preprinted = page.mode === "preprinted";
  const elements = side === "back" ? (layout.back ?? []) : layout.elements;
  const ink = { "--dx": `${offset?.x ?? 0}mm`, "--dy": `${offset?.y ?? 0}mm` } as CSSProperties;

  return (
    <div
      className="doc-page relative overflow-hidden bg-white text-black"
      style={{ width: `${page.width_mm}mm`, height: `${page.height_mm}mm`, borderRadius: page.shape === "circle" ? "50%" : undefined }}
    >
      {page.mode === "punch" ? (
        <PunchGuide data={data} fullNumber={fullNumber} />
      ) : (
        <>
          {elements.some((el) => el.guide) && (
            <div className="no-print absolute inset-0 text-[#7c8a93]" aria-hidden>
              {elements.map((el, i) => el.guide && <ElementRender key={i} el={el} data={data} fullNumber={fullNumber} />)}
            </div>
          )}
          <div className="doc-ink absolute inset-0" style={ink}>
            {elements.map((el, i) => !el.guide && <ElementRender key={i} el={el} data={data} fullNumber={fullNumber} photoUrl={photoUrl} blank={preprinted ? "" : undefined} />)}
          </div>
        </>
      )}
      {voided && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="rotate-[-24deg] border-4 border-red-700 px-4 py-1 text-[28pt] font-bold tracking-widest text-red-700 opacity-80">ANULADO</span>
        </div>
      )}
    </div>
  );
}

function ElementRender({ el, data, fullNumber, photoUrl, blank }: { el: TemplateElement; data: Data; fullNumber: string; photoUrl?: string | null; blank?: string }) {
  const box: CSSProperties = { position: "absolute", left: `${el.x}mm`, top: `${el.y}mm`, width: `${el.w}mm` };
  const font = (s: TextStyle): CSSProperties => ({
    fontSize: `${s.size ?? 10}pt`,
    fontWeight: (s.weight ?? "400") as CSSProperties["fontWeight"],
    textAlign: s.align ?? "left",
    lineHeight: 1.25,
    fontFamily: s.font === "serif" ? '"Times New Roman", Times, serif' : undefined,
    textTransform: s.upper ? "uppercase" : undefined,
  });

  switch (el.type) {
    case "box":
      return <div style={{ ...box, height: `${el.h}mm`, background: el.guide ? "currentColor" : "#000" }} />;
    case "photo":
      return photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- foto privada: se sirve con la sesión y se imprime a tamaño fijo
        <img src={photoUrl} alt="Foto del vehículo" style={{ ...box, height: `${el.h}mm`, objectFit: "cover", border: "0.3mm solid #000" }} />
      ) : (
        <div className="no-print flex items-center justify-center border border-dashed border-[#7c8a93] text-[9pt] text-[#7c8a93]" style={{ ...box, height: `${el.h}mm` }}>
          Foto del vehículo
        </div>
      );
    case "text":
      return <div style={{ ...box, ...font(el), ...(el.rotate ? { transform: `rotate(${el.rotate}deg)`, transformOrigin: "0 0" } : {}) }}>{interpolate(el.text, data, blank)}</div>;
    case "number":
      return (
        <div style={{ ...box, ...font({ size: el.size, weight: "600", align: el.align }) }}>
          {el.label && <span style={{ fontWeight: 400, fontSize: "0.75em", display: "block", color: "#444" }}>{el.label}</span>}
          <span style={{ fontFamily: "var(--font-mono)" }}>{fullNumber}</span>
        </div>
      );
    case "list": {
      const items = (get(data, el.path) as unknown[]) ?? [];
      return (
        <div style={{ ...box, ...font({ size: el.size }) }}>
          {el.label && <div style={{ fontSize: "0.8em", color: "#444", marginBottom: "1mm" }}>{el.label}</div>}
          {items.length === 0 ? <div>Sin observaciones.</div> : <ol style={{ paddingLeft: "5mm", listStyle: "decimal" }}>{items.map((it, j) => <li key={j}>{String(it)}</li>)}</ol>}
        </div>
      );
    }
    case "field":
      return (
        <div style={{ ...box, ...font(el) }}>
          {el.label && <span style={{ display: "block", fontSize: "7pt", fontWeight: 400, color: "#555", textTransform: "uppercase", letterSpacing: "0.04em" }}>{el.label}</span>}
          <span style={el.format === "plate" ? { fontFamily: "var(--font-mono)", letterSpacing: "0.06em" } : undefined}>{format(resolve(data, el.path), el.format, el.empty ?? blank)}</span>
        </div>
      );
  }
}

/** Mes y año de vencimiento, que son los que se perforan en la oblea. */
export function punchDate(data: Data): { month: number; year: number } | null {
  const value = get(data, "inspection.valid_until");
  return isBlank(value) ? null : { year: Number(String(value).slice(0, 4)), month: Number(String(value).slice(5, 7)) };
}

/**
 * Esquema de la oblea preimpresa, con la misma disposición que la real y el
 * mes y el año a perforar marcados. Es una guía en pantalla: no se imprime.
 */
export function PunchGuide({ data, fullNumber }: { data: Data; fullNumber: string }) {
  const due = punchDate(data);
  const line = "#5f7480";
  const top = 20;
  const row = 14;
  const height = row * 6;
  const yearRow = (height - row) / 3;

  const cell = (label: number, x: number, y: number, w: number, h: number, on: boolean, radius: number) => {
    const cx = x + w / 2;
    const cy = y + h / 2;
    return (
      <g key={label}>
        <rect x={x} y={y} width={w} height={h} fill="#fff" stroke={line} strokeWidth={0.7} />
        {on && <circle cx={cx} cy={cy} r={radius} fill="#111" />}
        <text x={cx} y={cy} dy="0.35em" textAnchor="middle" fontSize={7.5} fontWeight={600} fill={on ? "#fff" : line}>
          {label}
        </text>
      </g>
    );
  };

  return (
    <svg
      viewBox="0 0 210 124"
      className="block h-full w-full"
      role="img"
      aria-label={due ? `Oblea ${fullNumber}: perforar mes ${due.month} y año ${due.year}` : `Oblea ${fullNumber} sin fecha de vencimiento`}
    >
      <rect x={1} y={1} width={208} height={122} rx={7} fill="#fff" stroke="#c9d2d7" />
      <text x={105} y={13} textAnchor="middle" fontSize={7.5} fontWeight={700} letterSpacing={0.6} fill={line}>
        REVISIÓN TÉCNICA OBLIGATORIA
      </text>
      <rect x={10} y={top} width={92} height={height} fill="#fff" stroke={line} strokeWidth={1.5} />
      <text x={18} y={top + 14} fontSize={6.5} fill={line}>
        Oblea N°
      </text>
      <text x={18} y={top + 31} fontSize={Math.min(15, 125 / fullNumber.length)} fontWeight={700} fill="#111" style={{ fontFamily: "var(--font-mono)" }}>
        {fullNumber}
      </text>
      <text x={18} y={top + 60} fontSize={6.5} fill={line}>
        Dominio
      </text>
      <text x={18} y={top + 73} fontSize={11} fontWeight={600} fill="#111" style={{ fontFamily: "var(--font-mono)" }}>
        {format(get(data, "vehicle.plate"), "plate")}
      </text>
      <rect x={102} y={top} width={16} height={height} fill={line} stroke={line} strokeWidth={1.5} />
      {[..."VENCE"].map((letter, i) => (
        <text key={i} x={110} y={top + 13 + i * 14.5} dy="0.35em" textAnchor="middle" fontSize={9} fontWeight={700} fill="#fff">
          {letter}
        </text>
      ))}
      {Array.from({ length: 12 }, (_, i) => cell(i + 1, i < 6 ? 118 : 136, top + (i % 6) * row, 18, row, due?.month === i + 1, 6.2))}
      <rect x={154} y={top} width={46} height={row} fill="#fff" stroke={line} strokeWidth={0.7} />
      <text x={177} y={top + row / 2} dy="0.35em" textAnchor="middle" fontSize={7.5} fontWeight={700} fill={line}>
        AÑO
      </text>
      {due && [due.year - 1, due.year, due.year + 1].map((y, i) => cell(y, 154, top + row + i * yearRow, 46, yearRow, y === due.year, 10.5))}
      <rect x={118} y={top} width={82} height={height} fill="none" stroke={line} strokeWidth={1.5} />
      <text x={105} y={115} textAnchor="middle" fontSize={5.5} fill={line}>
        Guía en pantalla: lo negro es lo que se perfora
      </text>
    </svg>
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
