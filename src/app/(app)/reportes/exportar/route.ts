import type { NextRequest } from "next/server";
import { requirePermission } from "@/server/auth/session";
import { AppError, rpc } from "@/server/rpc";
import { toCsv, type CsvCell } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { profit, reportParams, variation, type Report } from "../report";

const pesos = (cents: number | null | undefined) => (cents === null || cents === undefined ? null : Number(cents) / 100);

function summaryRows(r: Report): CsvCell[][] {
  const compare = (section: string, name: string, now: number, before: number, money = false): CsvCell[] => {
    const v = variation(now, before);
    return [section, name, money ? pesos(now) : now, money ? pesos(before) : before, v === null ? null : Math.round(v * 10) / 10];
  };
  const [c, p] = [r.current, r.previous];
  const rows: CsvCell[][] = [["Sección", "Concepto", `${formatDate(r.from)} al ${formatDate(r.to)}`, `${formatDate(r.prev_from)} al ${formatDate(r.prev_to)}`, "Variación %"]];
  if (r.finance) {
    rows.push(
      compare("Resumen", "Ingresos ($)", c.income_cents ?? 0, p.income_cents ?? 0, true),
      compare("Resumen", "Gastos ($)", c.expenses_profit_cents ?? 0, p.expenses_profit_cents ?? 0, true),
      compare("Resumen", "Resultado ($)", profit(c), profit(p), true),
    );
  }
  rows.push(
    compare("Resumen", "Verificaciones", c.inspections.total, p.inspections.total),
    compare("Resultados", "Aprobado", c.inspections.aprobado, p.inspections.aprobado),
    compare("Resultados", "Condicional", c.inspections.condicional, p.inspections.condicional),
    compare("Resultados", "Rechazado", c.inspections.rechazado, p.inspections.rechazado),
    ...r.by_category.map((x) => compare("Verificaciones por categoría", x.name, x.count, x.prev_count)),
    ...r.by_line.map((x) => compare("Verificaciones por línea", x.name, x.count, x.prev_count)),
    ...(r.income_by_method ?? []).map((x) => compare("Ingresos por medio de pago ($)", x.name, x.amount_cents, x.prev_cents, true)),
    ...(r.expenses_by_category ?? []).map((x) => compare(x.affects_profit ? "Gastos por categoría ($)" : "Salidas que no afectan el resultado ($)", x.name, x.amount_cents, x.prev_cents, true)),
  );
  return rows;
}

function dailyRows(r: Report): CsvCell[][] {
  const head = ["Fecha", "Verificaciones", ...(r.finance ? ["Ingresos ($)", "Gastos ($)", "Resultado ($)"] : [])];
  return [
    head,
    ...r.series.map((d) => [
      formatDate(d.from),
      d.count,
      ...(r.finance ? [pesos(d.income_cents), pesos(d.expenses_cents), pesos(Number(d.income_cents) - Number(d.expenses_cents))] : []),
    ]),
  ];
}

export async function GET(request: NextRequest) {
  await requirePermission("reportes.ver");
  const sp = request.nextUrl.searchParams;
  const daily = sp.get("tipo") === "diario";
  try {
    const report = await rpc<Report>("report_summary", { ...reportParams((k) => sp.get(k)), daily });
    return new Response(toCsv(daily ? dailyRows(report) : summaryRows(report)), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${daily ? "detalle-diario" : "reporte"}_${report.from}_${report.to}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof AppError) return new Response(error.message, { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    throw error;
  }
}
