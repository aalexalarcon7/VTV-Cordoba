import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Wallet } from "lucide-react";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/display";
import { cn, formatDate, formatMoney, weekdayLabel } from "@/lib/format";
import { CashTabs } from "../cash-tabs";

export const metadata: Metadata = { title: "Resumen semanal de caja" };

type Day = {
  date: string;
  status: "abierta" | "cerrada";
  opening_cents: number;
  cobros_cents: number;
  gastos_cents: number;
  depositos_cents: number;
  entregas_cents: number;
  otros_cents: number;
  expected_cents: number;
  counted_cents: number | null;
  difference_cents: number | null;
};
type Week = {
  from: string;
  to: string;
  business_date: string;
  boxes: { code: string; name: string; kind: string; days: Day[] }[];
  collected_by_method: { method: string; kind: string; amount_cents: number; count: number }[];
};

const FLOWS = [
  ["cobros_cents", "Cobros"],
  ["gastos_cents", "Gastos"],
  ["depositos_cents", "Depósitos"],
  ["entregas_cents", "Entregas"],
  ["otros_cents", "Otros"],
] as const;

const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function Amount({ cents }: { cents: number }) {
  if (cents === 0) return <span className="text-ink-faint">—</span>;
  return <span className={cn(cents < 0 && "text-bad")}>{cents < 0 ? `−${formatMoney(-cents)}` : formatMoney(cents)}</span>;
}

export default async function CashWeekPage({ searchParams }: PageProps<"/caja/semana">) {
  await requirePermission("caja.ver");
  const sp = await searchParams;
  const date = typeof sp.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.fecha) && !Number.isNaN(Date.parse(sp.fecha)) ? sp.fecha : undefined;
  const data = await rpc<Week>("cash_week_summary", { date });
  const isCurrent = data.business_date <= data.to;
  const th = "h-9 whitespace-nowrap bg-canvas/60 px-2 text-xs font-medium text-ink-subtle first:pl-4 last:pr-4";
  const td = "num h-11 whitespace-nowrap px-2 text-right first:pl-4 last:pr-4";

  return (
    <>
      <PageHeader
        title="Resumen semanal"
        description={`Del ${formatDate(data.from)} al ${formatDate(data.to)}`}
        actions={
          <>
            <ButtonLink href={`/caja/semana?fecha=${shift(data.from, -7)}`} icon={<ChevronLeft className="size-4" />}>
              Anterior
            </ButtonLink>
            {!isCurrent && (
              <ButtonLink href={`/caja/semana?fecha=${shift(data.from, 7)}`} icon={<ChevronRight className="size-4" />}>
                Siguiente
              </ButtonLink>
            )}
          </>
        }
      />
      <CashTabs />
      <div className="flex flex-col gap-5">
        {data.boxes.map((b) => {
          const difference = b.days.reduce((s, d) => s + (d.difference_cents ?? 0), 0);
          return (
            <Card key={b.code}>
              <CardHeader title={b.name} description="Efectivo físico por jornada" />
              {b.days.length === 0 ? (
                <EmptyState icon={<Wallet className="size-6" />} title="Sin movimientos en la semana" />
              ) : (
                <div className="relative overflow-x-auto">
                  <table className="w-full border-collapse text-[13px]">
                    <caption className="sr-only">Resumen semanal de {b.name}</caption>
                    <thead>
                      <tr className="border-b border-line">
                        <th scope="col" className={cn(th, "text-left")}>Día</th>
                        <th scope="col" className={cn(th, "text-right")}>Apertura</th>
                        {FLOWS.map(([k, label]) => (
                          <th key={k} scope="col" className={cn(th, "text-right")}>{label}</th>
                        ))}
                        <th scope="col" className={cn(th, "text-right")}>Saldo</th>
                        <th scope="col" className={cn(th, "text-right")}>Diferencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {b.days.map((d) => (
                        <tr key={d.date} className="border-b border-line-soft hover:bg-canvas/70">
                          <th scope="row" className="whitespace-nowrap px-3 text-left font-normal first:pl-4">
                            <Link href={`/caja?fecha=${d.date}`} className="text-brand hover:underline">
                              {weekdayLabel(d.date)}
                            </Link>
                          </th>
                          <td className={td}>{formatMoney(d.opening_cents)}</td>
                          {FLOWS.map(([k]) => (
                            <td key={k} className={td}>
                              <Amount cents={d[k]} />
                            </td>
                          ))}
                          <td className={cn(td, "font-medium")}>{formatMoney(d.counted_cents ?? d.expected_cents)}</td>
                          <td className={td}>
                            {d.status === "abierta" ? <Badge tone={d.date < data.business_date ? "bad" : "ok"}>{d.date < data.business_date ? "Sin cerrar" : "Abierta"}</Badge> : <Amount cents={d.difference_cents ?? 0} />}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-line font-medium">
                        <th scope="row" className="px-3 text-left font-medium first:pl-4">Total</th>
                        <td className={td} />
                        {FLOWS.map(([k]) => (
                          <td key={k} className={td}>
                            <Amount cents={b.days.reduce((s, d) => s + d[k], 0)} />
                          </td>
                        ))}
                        <td className={td} />
                        <td className={td}>
                          <Amount cents={difference} />
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </Card>
          );
        })}
        <Card>
          <CardHeader title="Cobros de la semana por medio de pago" description="Incluye recargos y pagos de cuentas corrientes" />
          {data.collected_by_method.length === 0 ? (
            <EmptyState title="Sin cobros en la semana" />
          ) : (
            <ul className="divide-y divide-line-soft">
              {data.collected_by_method.map((m) => (
                <li key={m.method} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    {m.method} <span className="text-xs text-ink-subtle">· {m.count}</span>
                  </span>
                  {m.kind === "cuenta_corriente" && <Badge>A cobrar</Badge>}
                  <span className="num text-right font-medium">{formatMoney(m.amount_cents)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
