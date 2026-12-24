import type { Metadata } from "next";
import { Wallet } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { CASH_MOVEMENT_KIND } from "@/lib/domain/labels";
import { cn, formatDate, formatMoney, formatTime } from "@/lib/format";
import type { Catalog } from "../verificaciones/types";
import { CloseCashButton, MovementButton } from "./cash-forms";

export const metadata: Metadata = { title: "Caja" };

type Movement = { id: string; number: number; kind: string; amount_cents: number; description: string | null; created_at: string; created_by: string | null };
type Overview = {
  date: string;
  boxes: {
    code: string;
    name: string;
    kind: string;
    session: null | { status: string; opening_cents: number; opening_source: string; expected_cents: number; counted_cents: number | null; difference_cents: number | null; closed_at: string | null; closed_by: string | null };
    movements: Movement[];
  }[];
  income_by_method: { method: string; kind: string; physical: boolean; amount_cents: number; count: number }[];
  pending_handovers: { id: string; amount_cents: number; delivered_by: string; created_at: string }[];
};

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function CashPage({ searchParams }: PageProps<"/caja">) {
  const session = await requirePermission("caja.ver");
  const sp = await searchParams;
  const date = isDate(sp.fecha) ? sp.fecha : session.business_date;
  const isToday = date === session.business_date;
  const [data, catalog] = await Promise.all([rpc<Overview>("cash_overview", { date }), rpc<Catalog>("inspection_catalog")]);
  const boxes = [...data.boxes].sort((a, b) => Number(b.kind === "principal") - Number(a.kind === "principal"));
  const principal = boxes.find((b) => b.kind === "principal");
  const electronic = data.income_by_method.filter((m) => !m.physical && m.kind !== "cuenta_corriente").reduce((s, m) => s + m.amount_cents, 0);
  const cashIncome = data.income_by_method.filter((m) => m.physical).reduce((s, m) => s + m.amount_cents, 0);

  return (
    <>
      <PageHeader
        title="Caja"
        description={`Jornada del ${formatDate(date, "long")}. El efectivo físico se separa de los cobros electrónicos.`}
        actions={
          <>
            <form action="/caja" className="flex items-center gap-2">
              <label htmlFor="fecha" className="sr-only">
                Fecha
              </label>
              <input id="fecha" type="date" name="fecha" defaultValue={date} max={session.business_date} className="h-9 rounded-md border border-line-strong bg-surface px-2.5 text-sm" />
              <button type="submit" className="h-9 cursor-pointer rounded-md border border-line-strong bg-surface px-3 text-sm hover:bg-canvas">
                Ver
              </button>
            </form>
            {isToday && can(session, "caja.operar") && (
              <MovementButton boxes={boxes.map((b) => ({ code: b.code, name: b.name }))} banks={catalog.bank_accounts} canAdjust={can(session, "caja.cerrar")} />
            )}
          </>
        }
      />

      <Card className="mb-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-line-soft max-lg:[&>*]:border-b max-lg:[&>*]:border-line-soft">
          <StatTile label="Efectivo esperado · principal" value={formatMoney(principal?.session?.expected_cents ?? null)} detail={principal?.session ? `Apertura ${formatMoney(principal.session.opening_cents)}` : "Sin movimientos"} />
          <StatTile label="Cobros en efectivo" value={formatMoney(cashIncome)} detail="Ingresan a la caja física" />
          <StatTile label="Cobros electrónicos" value={formatMoney(electronic)} detail="No modifican el efectivo" />
          <StatTile label="Entregas pendientes de confirmar" value={String(data.pending_handovers.length)} detail={data.pending_handovers.length ? formatMoney(data.pending_handovers.reduce((s, h) => s + h.amount_cents, 0)) : "—"} />
        </div>
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          {boxes.map((b) => (
            <Card key={b.code}>
              <CardHeader
                title={b.name}
                description={
                  b.session
                    ? b.session.status === "cerrada"
                      ? `Cerrada ${formatTime(b.session.closed_at)} por ${b.session.closed_by ?? "—"} · contado ${formatMoney(b.session.counted_cents)}`
                      : `Apertura ${formatMoney(b.session.opening_cents)} (${b.session.opening_source === "arrastre" ? "saldo anterior" : b.session.opening_source})`
                    : "Sin sesión en la fecha"
                }
                actions={
                  b.session && (
                    <>
                      <Badge tone={b.session.status === "cerrada" ? "neutral" : "ok"}>{b.session.status === "cerrada" ? "Cerrada" : "Abierta"}</Badge>
                      {b.session.status === "abierta" && can(session, "caja.cerrar") && <CloseCashButton boxCode={b.code} boxName={b.name} expectedCents={b.session.expected_cents} />}
                    </>
                  )
                }
              />
              <DataTable
                caption={`Movimientos de ${b.name}`}
                rows={b.movements}
                rowKey={(m) => m.id}
                dense
                empty={<EmptyState icon={<Wallet className="size-6" />} title="Sin movimientos" />}
                columns={[
                  { key: "time", header: "Hora", cell: (m) => <span className="num text-ink-subtle">{formatTime(m.created_at)}</span> },
                  { key: "kind", header: "Tipo", cell: (m) => CASH_MOVEMENT_KIND[m.kind] ?? m.kind },
                  { key: "desc", header: "Detalle", cell: (m) => <span className="block max-w-[280px] truncate text-ink-soft">{m.description ?? "—"}</span>, hideBelow: "md" },
                  { key: "user", header: "Usuario", cell: (m) => <span className="text-ink-subtle">{m.created_by ?? "—"}</span>, hideBelow: "lg" },
                  {
                    key: "amount",
                    header: "Importe",
                    align: "right",
                    cell: (m) => <span className={cn("num font-medium", m.amount_cents < 0 ? "text-bad" : "text-ink")}>{m.amount_cents > 0 ? "+" : "−"}{formatMoney(Math.abs(m.amount_cents))}</span>,
                  },
                ]}
              />
              {b.session && (
                <div className="flex justify-between border-t border-line-soft px-4 py-2.5 text-sm">
                  <span className="text-ink-subtle">Saldo esperado</span>
                  <span className="num font-semibold">{formatMoney(b.session.expected_cents)}</span>
                </div>
              )}
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader title="Cobros por medio de pago" description="Incluye recargos y pagos de cuentas corrientes" />
          <ul className="divide-y divide-line-soft">
            {data.income_by_method.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-subtle">Sin cobros en la fecha.</li>}
            {data.income_by_method.map((m) => (
              <li key={m.method} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  {m.method} <span className="text-xs text-ink-subtle">· {m.count}</span>
                </span>
                {m.kind === "cuenta_corriente" ? <Badge>A cobrar</Badge> : !m.physical && <Badge tone="info">Electrónico</Badge>}
                <span className="num w-28 text-right font-medium">{formatMoney(m.amount_cents)}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-line-soft px-4 py-3 text-xs text-ink-subtle">
            Resumen semanal, conciliación bancaria y rendiciones de caja chica: próxima etapa.
          </p>
        </Card>
      </div>
    </>
  );
}
