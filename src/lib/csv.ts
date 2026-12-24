export type CsvCell = string | number | null | undefined;

/** Celda CSV para Excel en español: coma decimal y sin fórmulas en los textos. */
function cell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value).replace(".", ",");
  // Un texto que empieza con = + - @ se ejecutaría como fórmula al abrirlo.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Separador ";" y BOM: Excel con configuración regional argentina lo abre bien con doble clic. */
export const toCsv = (rows: CsvCell[][]) => "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
