import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePermission } from "@/server/auth/session";
import { AppError, rpc } from "@/server/rpc";
import { displayPlate, formatDate, formatMoney } from "@/lib/format";
import { balanceLabel, ENTRY_KIND, isDate, isUuid, type Statement } from "@/app/(app)/cuentas-corrientes/types";
import { PrintBar } from "./print-bar";

export const metadata: Metadata = { title: "Estado de cuenta" };

export default async function PrintStatementPage({ params, searchParams }: PageProps<"/cuentas-corrientes/[id]/imprimir">) {
  await requirePermission("cuentas.ver");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  let data: Statement;
  try {
    data = await rpc<Statement>("customer_account_statement", { id, from: isDate(sp.from) ? sp.from : undefined, to: isDate(sp.to) ? sp.to : undefined });
  } catch (e) {
    if (e instanceof AppError && (e.code === "NO_ENCONTRADO" || e.code === "PARAMETRO_INVALIDO")) notFound();
    throw e;
  }
  const { account, plant } = data;
  const period = `${formatDate(data.from)} al ${formatDate(data.to)}`;
  const th = "border-b border-ink px-2 py-1.5 text-left font-semibold";
  const td = "border-b border-line px-2 py-1.5 align-top";

  return (
    <>
      <style>{`@page { size: A4; margin: 14mm; }`}</style>
      <PrintBar title={`Estado de cuenta · ${account.name}`} subtitle={period} />
      <div className="px-4 py-8 print:p-0">
        <article className="mx-auto max-w-[794px] bg-white p-10 text-[12px] text-ink shadow-[0_2px_10px_rgb(0_0_0/0.12)] print:max-w-none print:p-0 print:shadow-none">
          <header className="mb-6 flex justify-between gap-6">
            <div>
              <p className="text-base font-semibold">{plant?.nombre ?? "Planta VTV"}</p>
              {plant?.direccion && <p>{plant.direccion}</p>}
              {plant?.cuit && <p>CUIT {plant.cuit}</p>}
              {plant?.telefono && <p>Tel. {plant.telefono}</p>}
            </div>
            <div className="text-right">
              <h1 className="text-base font-semibold">Estado de cuenta</h1>
              <p>{period}</p>
              <p>Emitido el {formatDate(data.business_date)}</p>
            </div>
          </header>
          <p className="mb-5 border-y border-line py-3">
            <span className="font-semibold">{account.name}</span>
            {account.tax_id && <> · {account.tax_id}</>}
          </p>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Fecha</th>
                <th className={th}>Detalle</th>
                <th className={`${th} text-right`}>Debe</th>
                <th className={`${th} text-right`}>Haber</th>
                <th className={`${th} text-right`}>Saldo</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={td} colSpan={4}>
                  Saldo anterior
                </td>
                <td className={`${td} num text-right`}>{formatMoney(data.opening_cents, { cents: true })}</td>
              </tr>
              {data.entries.map((e) => (
                <tr key={e.id} className="break-inside-avoid">
                  <td className={`${td} num whitespace-nowrap`}>{formatDate(e.business_date)}</td>
                  <td className={td}>
                    {e.inspection_number ? `${e.kind === "reverso" ? "Anulación v" : "V"}erificación N° ${e.inspection_number} · ${displayPlate(e.plate)}` : e.payment_number ? `${e.kind === "reverso" ? "Anulación p" : "P"}ago N° ${e.payment_number}${e.kind === "pago" && e.method ? ` · ${e.method}` : ""}` : (e.description ?? ENTRY_KIND[e.kind])}
                  </td>
                  <td className={`${td} num text-right`}>{e.amount_cents > 0 ? formatMoney(e.amount_cents, { cents: true }) : ""}</td>
                  <td className={`${td} num text-right`}>{e.amount_cents < 0 ? formatMoney(-e.amount_cents, { cents: true }) : ""}</td>
                  <td className={`${td} num text-right`}>{formatMoney(e.balance_cents, { cents: true })}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="table-row-group">
              <tr className="font-semibold">
                <td className="px-2 py-2.5" colSpan={2}>
                  {balanceLabel(data.closing_cents)} al {formatDate(data.to)}
                </td>
                <td className="num px-2 py-2.5 text-right">{formatMoney(data.charges_cents, { cents: true })}</td>
                <td className="num px-2 py-2.5 text-right">{formatMoney(data.credits_cents, { cents: true })}</td>
                <td className="num px-2 py-2.5 text-right">{formatMoney(Math.abs(data.closing_cents), { cents: true })}</td>
              </tr>
            </tfoot>
          </table>
          <p className="mt-6 text-[11px] text-ink-subtle">Documento informativo. No válido como factura.</p>
        </article>
      </div>
    </>
  );
}
