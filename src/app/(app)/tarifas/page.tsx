import type { Metadata } from "next";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, PageHeader } from "@/components/ui/display";
import { formatDate, formatMoney } from "@/lib/format";
import { NewTariffButton } from "./admin-forms";

export const metadata: Metadata = { title: "Tarifas" };

type Tariff = { id: string; concept: string; amount_cents: number; valid_from: string; notes: string | null };
type Row = { id: string; code: string; name: string; active: boolean; validity_months: number | null; current: { inspeccion?: Tariff; reinspeccion?: Tariff }; scheduled: Tariff[]; history: Tariff[] };

export default async function TariffsPage() {
  const session = await requirePermission("tarifas.ver");
  const rows = await rpc<Row[]>("tariffs_overview");
  const manage = can(session, "tarifas.gestionar");
  const missing = rows.filter((r) => r.active && !r.current.inspeccion).length;

  return (
    <>
      <PageHeader title="Tarifas" description="Valores versionados por categoría. Cada verificación guarda el importe vigente al momento del ingreso." />
      {missing > 0 && (
        <div className="mb-4">
          <Alert tone="warn">{missing} categoría(s) activas sin tarifa de verificación vigente.</Alert>
        </div>
      )}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Tarifas por categoría</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs font-medium text-ink-subtle">
                <th scope="col" className="px-4 py-2.5 font-medium">Categoría</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Verificación</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Reinspección</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Vigencia oblea</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Programado</th>
                {manage && <th scope="col"><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {rows.map((r) => (
                <tr key={r.id} className={r.active ? undefined : "text-ink-subtle"}>
                  <td className="px-4 py-3">
                    <span className="font-medium text-ink">{r.name}</span> <span className="font-mono text-xs text-ink-subtle">{r.code}</span>
                  </td>
                  <td className="num px-4 py-3 text-right">
                    {r.current.inspeccion ? (
                      <>
                        <span className="font-medium">{formatMoney(r.current.inspeccion.amount_cents)}</span>
                        <span className="block text-xs text-ink-subtle">desde {formatDate(r.current.inspeccion.valid_from)}</span>
                      </>
                    ) : (
                      <Badge tone="warn">Sin tarifa</Badge>
                    )}
                  </td>
                  <td className="num px-4 py-3 text-right">{r.current.reinspeccion ? formatMoney(r.current.reinspeccion.amount_cents) : <span className="text-ink-faint">—</span>}</td>
                  <td className="px-4 py-3">{r.validity_months ? `${r.validity_months} meses` : <Badge tone="warn">Pendiente</Badge>}</td>
                  <td className="px-4 py-3">
                    {r.scheduled.length === 0 ? (
                      <span className="text-ink-faint">—</span>
                    ) : (
                      r.scheduled.map((s) => (
                        <span key={s.id} className="num block text-xs">
                          {formatMoney(s.amount_cents)} desde {formatDate(s.valid_from)}
                        </span>
                      ))
                    )}
                  </td>
                  {manage && (
                    <td className="px-4 py-3 text-right">
                      <NewTariffButton categoryId={r.id} categoryName={r.name} today={session.business_date} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
