import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, Printer } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { AppError, rpc } from "@/server/rpc";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable, FilterBar, FilterField, filterControl } from "@/components/ui/data-table";
import { cn, displayPlate, formatDate, formatInt, formatMoney } from "@/lib/format";
import type { Catalog } from "../../verificaciones/types";
import { AccountPaymentButton, AnnulAccountPaymentButton } from "../payment-forms";
import { balanceLabel, ENTRY_KIND, isDate, isUuid, type Statement } from "../types";

export const metadata: Metadata = { title: "Estado de cuenta" };

export default async function AccountStatementPage({ params, searchParams }: PageProps<"/cuentas-corrientes/[id]">) {
  const session = await requirePermission("cuentas.ver");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const range = { from: isDate(sp.from) ? sp.from : undefined, to: isDate(sp.to) ? sp.to : undefined };
  const manage = can(session, "cuentas.gestionar");
  const base = `/cuentas-corrientes/${id}`;

  let data: Statement;
  let rangeError: string | null = null;
  try {
    data = await rpc<Statement>("customer_account_statement", { id, ...range });
  } catch (e) {
    if (e instanceof AppError && e.code === "NO_ENCONTRADO") notFound();
    if (!(e instanceof AppError && e.code === "PARAMETRO_INVALIDO")) throw e;
    // Rango de fechas inválido: se avisa y se muestra el período por defecto.
    rangeError = e.message;
    data = await rpc<Statement>("customer_account_statement", { id });
  }
  const methods = manage ? (await rpc<Catalog>("inspection_catalog")).payment_methods.filter((m) => m.kind !== "cuenta_corriente") : [];
  const { account, status } = data;
  const overdue = status.overdue_cents ?? 0;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/cuentas-corrientes" className="hover:underline">
            Cuentas corrientes
          </Link>
        }
        title={account.name}
        description={[account.tax_id, account.phone, account.email].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {!account.active && <Badge tone="muted">Inactiva</Badge>}
            <ButtonLink href={`${base}/imprimir?from=${data.from}&to=${data.to}`} target="_blank" prefetch={false} icon={<Printer className="size-4" />}>
              Imprimir
            </ButtonLink>
            {manage && <AccountPaymentButton accountId={account.id} accountName={account.name} balanceCents={status.balance_cents} methods={methods} />}
          </>
        }
      />

      {rangeError && (
        <div className="mb-4">
          <Alert tone="warn">{rangeError}</Alert>
        </div>
      )}
      {overdue > 0 && (
        <div className="mb-4">
          <Alert tone="warn" title={`Deuda vencida: ${formatMoney(overdue)}`}>
            El cargo impago más antiguo es del {formatDate(status.oldest_unpaid_on)} y venció hace {formatInt(status.overdue_days)} {status.overdue_days === 1 ? "día" : "días"}.
          </Alert>
        </div>
      )}

      <Card className="mb-5">
        <div className="grid grid-cols-1 divide-line-soft sm:grid-cols-3 sm:divide-x max-sm:[&>*]:border-b max-sm:[&>*]:border-line-soft">
          <StatTile
            label={balanceLabel(status.balance_cents)}
            value={formatMoney(Math.abs(status.balance_cents))}
            detail={status.oldest_unpaid_on ? `Impago desde el ${formatDate(status.oldest_unpaid_on)}` : "Sin cargos impagos"}
          />
          <StatTile
            label="Vencido"
            tone={overdue > 0 ? "bad" : undefined}
            value={formatMoney(status.overdue_cents)}
            detail={data.term_days === null ? "Falta definir el plazo de pago" : `Plazo: ${formatInt(data.term_days)} días`}
          />
          <StatTile
            label="Crédito disponible"
            value={account.credit_limit_cents === null ? "Sin límite" : formatMoney(Math.max(0, account.credit_limit_cents - status.balance_cents))}
            detail={account.credit_limit_cents === null ? undefined : `Límite ${formatMoney(account.credit_limit_cents)}`}
          />
        </div>
      </Card>

      <Card>
        <CardHeader title="Estado de cuenta" description={`${formatDate(data.from)} al ${formatDate(data.to)}`} />
        <FilterBar action={base} resetHref={base}>
          <FilterField label="Desde">
            <input type="date" name="from" defaultValue={data.from} className={filterControl} />
          </FilterField>
          <FilterField label="Hasta">
            <input type="date" name="to" defaultValue={data.to} className={filterControl} />
          </FilterField>
        </FilterBar>
        <p className="flex justify-between border-b border-line-soft px-4 py-2.5 text-sm">
          <span className="text-ink-subtle">Saldo al inicio del período</span>
          <span className="num font-medium">{formatMoney(data.opening_cents)}</span>
        </p>
        <DataTable
          caption="Movimientos de la cuenta"
          rows={data.entries}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<BookOpen className="size-6" />} title="Sin movimientos en el período" />}
          columns={[
            { key: "date", header: "Fecha", cell: (r) => <span className="num text-ink-soft">{formatDate(r.business_date)}</span> },
            { key: "kind", header: "Tipo", cell: (r) => (r.reversed ? <Badge tone="muted">{ENTRY_KIND[r.kind]}</Badge> : <Badge tone={r.kind === "pago" ? "ok" : "neutral"}>{ENTRY_KIND[r.kind]}</Badge>), hideBelow: "sm" },
            {
              key: "detail",
              header: "Detalle",
              cell: (r) => (
                <div className="min-w-0 max-w-[200px] py-1.5 xl:max-w-[340px]">
                  {r.inspection_id ? (
                    <Link href={`/verificaciones/${r.inspection_id}`} className="block truncate text-brand hover:underline">
                      Verificación N° {r.inspection_number} · {displayPlate(r.plate)}
                    </Link>
                  ) : (
                    <p className="truncate">{r.description ?? "—"}</p>
                  )}
                  <p className="truncate text-xs text-ink-subtle">
                    {[r.inspection_id && r.kind === "reverso" ? r.description : null, r.kind === "pago" && r.description !== `Pago N° ${r.payment_number}` ? `Pago N° ${r.payment_number}` : null, r.kind === "pago" ? r.method : null, r.reference, r.surcharge_cents ? `recargo ${formatMoney(r.surcharge_cents)}` : null, r.created_by]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              ),
            },
            {
              key: "amount",
              header: "Importe",
              align: "right",
              cell: (r) => (
                <span className={cn("num font-medium", r.amount_cents < 0 ? "text-ok" : "text-ink")}>
                  {r.amount_cents < 0 ? "−" : "+"}
                  {formatMoney(Math.abs(r.amount_cents))}
                </span>
              ),
            },
            { key: "balance", header: "Saldo", align: "right", cell: (r) => <span className="num text-ink-soft">{formatMoney(r.balance_cents)}</span>, hideBelow: "sm" },
            {
              key: "actions",
              header: <span className="sr-only">Acciones</span>,
              align: "right",
              cell: (r) => manage && r.kind === "pago" && !r.reversed && r.payment_id && <AnnulAccountPaymentButton id={r.payment_id} number={r.payment_number!} amountCents={-r.amount_cents} />,
            },
          ]}
        />
        <p className="flex justify-between border-t border-line-soft px-4 py-2.5 text-sm">
          <span className="text-ink-subtle">Saldo al {formatDate(data.to)}</span>
          <span className="num font-semibold">{formatMoney(data.closing_cents)}</span>
        </p>
      </Card>
    </>
  );
}
