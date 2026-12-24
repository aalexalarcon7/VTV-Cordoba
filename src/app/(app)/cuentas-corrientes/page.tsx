import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { DataTable, FilterBar, FilterField, filterControl } from "@/components/ui/data-table";
import { cn, formatDate, formatInt, formatMoney } from "@/lib/format";
import { saveCustomerAccountAction } from "../configuracion/actions";
import { EntityDialog, type FieldDef } from "../configuracion/entity-dialog";
import type { Account, AccountStatus } from "./types";

export const metadata: Metadata = { title: "Cuentas corrientes" };

type Row = Account & AccountStatus;

const FIELDS: FieldDef[] = [
  { name: "name", label: "Razón social / nombre", required: true, span: 2 },
  { name: "tax_id", label: "CUIT / documento" },
  { name: "credit_limit", label: "Límite de crédito", type: "money", hint: "Vacío = sin límite" },
  { name: "phone", label: "Teléfono" },
  { name: "email", label: "Correo electrónico" },
  { name: "notes", label: "Notas", type: "textarea", span: 2 },
  { name: "active", label: "Activa (se puede cobrar en esta cuenta)", type: "checkbox" },
];

const centsToInput = (c: number | null) => (c === null ? "" : (c / 100).toLocaleString("es-AR", { maximumFractionDigits: 2, useGrouping: false }).replace(".", ","));

export default async function CustomerAccountsPage({ searchParams }: PageProps<"/cuentas-corrientes">) {
  const session = await requirePermission("cuentas.ver");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const accounts = await rpc<Row[]>("customer_accounts_list", { q: q || undefined });
  const manage = can(session, "cuentas.gestionar");
  const totalDebt = accounts.reduce((s, a) => s + Math.max(0, a.balance_cents), 0);
  const overdueRows = accounts.filter((a) => (a.overdue_cents ?? 0) > 0);
  const termMissing = accounts.some((a) => a.overdue_cents === null);
  const overLimit = accounts.filter((a) => a.credit_limit_cents !== null && a.balance_cents > a.credit_limit_cents * 0.9).length;

  return (
    <>
      <PageHeader
        title="Cuentas corrientes"
        description="Clientes con cuenta (flotas, empresas, concesionarias). Los cargos se generan al cobrar una verificación en cuenta corriente."
        actions={
          manage && (
            <EntityDialog
              title="Nueva cuenta corriente"
              trigger={<><Plus className="size-4" aria-hidden /> Nueva cuenta</>}
              triggerVariant="primary"
              fields={FIELDS}
              initial={{ active: true }}
              action={saveCustomerAccountAction}
              success="Cuenta corriente creada"
            />
          )
        }
      />

      {termMissing && (
        <div className="mb-4">
          <Alert
            tone="info"
            title="Falta definir el plazo de pago"
            action={
              can(session, "configuracion.gestionar") ? (
                <Link href="/configuracion" className="shrink-0 text-sm font-medium text-info underline-offset-2 hover:underline">
                  Configurar
                </Link>
              ) : undefined
            }
          >
            Con el plazo cargado en Configuración, el sistema avisa qué cuentas tienen deuda vencida.
          </Alert>
        </div>
      )}

      <Card className="mb-5">
        <div className="grid grid-cols-1 divide-line-soft sm:grid-cols-3 sm:divide-x max-sm:[&>*]:border-b max-sm:[&>*]:border-line-soft">
          <StatTile
            label="Deuda vencida"
            tone={overdueRows.length > 0 ? "bad" : undefined}
            value={termMissing ? "—" : formatMoney(overdueRows.reduce((s, a) => s + a.overdue_cents!, 0))}
            detail={termMissing ? "Plazo sin definir" : overdueRows.length === 1 ? "1 cuenta en mora" : `${formatInt(overdueRows.length)} cuentas en mora`}
          />
          <StatTile label="Saldo a cobrar" value={formatMoney(totalDebt)} detail="Suma de saldos deudores" />
          <StatTile label="Cerca o sobre el límite" value={formatInt(overLimit)} detail="Saldo mayor al 90 % del límite" />
        </div>
      </Card>

      <Card>
        <FilterBar action="/cuentas-corrientes" resetHref="/cuentas-corrientes">
          <FilterField label="Buscar">
            <input name="q" defaultValue={q} className={`${filterControl} w-56`} autoComplete="off" placeholder="Nombre o CUIT" />
          </FilterField>
        </FilterBar>
        <DataTable
          caption="Cuentas corrientes"
          rows={accounts}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<BookOpen className="size-6" />} title={q ? "Sin resultados" : "Todavía no hay cuentas corrientes"} description={q ? undefined : "Creá una para poder cobrar verificaciones en cuenta corriente."} />}
          columns={[
            {
              key: "name",
              header: "Cuenta",
              cell: (r) => (
                <div className="min-w-0 max-w-[280px] py-1.5">
                  <Link href={`/cuentas-corrientes/${r.id}`} className={cn("block truncate font-medium hover:underline", r.active ? "text-brand" : "text-ink-subtle")}>
                    {r.name}
                  </Link>
                  <p className="truncate text-xs text-ink-subtle">{[r.tax_id, r.phone].filter(Boolean).join(" · ") || "—"}</p>
                  {!r.active && <Badge tone="muted">Inactiva</Badge>}
                </div>
              ),
            },
            {
              key: "balance",
              header: "Saldo",
              align: "right",
              cell: (r) => (
                <span className={cn("num font-medium", r.balance_cents > 0 ? "text-ink" : "text-ink-subtle")}>{formatMoney(r.balance_cents)}</span>
              ),
            },
            {
              key: "overdue",
              header: "Vencido",
              align: "right",
              cell: (r) =>
                (r.overdue_cents ?? 0) > 0 ? (
                  <div>
                    <p className="num font-medium text-bad">{formatMoney(r.overdue_cents)}</p>
                    <p className="text-xs text-ink-subtle">
                      hace {formatInt(r.overdue_days)} {r.overdue_days === 1 ? "día" : "días"}
                    </p>
                  </div>
                ) : (
                  <span className="text-ink-faint">—</span>
                ),
            },
            {
              key: "limit",
              header: "Límite",
              align: "right",
              cell: (r) =>
                r.credit_limit_cents === null ? (
                  <span className="text-xs text-ink-subtle">Sin límite</span>
                ) : (
                  <span className={cn("num", r.balance_cents > r.credit_limit_cents * 0.9 ? "font-medium text-bad" : "text-ink-soft")}>{formatMoney(r.credit_limit_cents)}</span>
                ),
              hideBelow: "sm",
            },
            { key: "last", header: "Último movimiento", cell: (r) => <span className="num text-ink-subtle">{r.last_movement ? formatDate(r.last_movement) : "—"}</span>, hideBelow: "md" },
            {
              key: "actions",
              header: <span className="sr-only">Acciones</span>,
              align: "right",
              cell: (r) =>
                manage && (
                  <EntityDialog
                    title={`Editar ${r.name}`}
                    description={r.entries > 0 ? "Los movimientos ya registrados no cambian. Bajar el límite solo afecta a los próximos cobros." : undefined}
                    trigger="Editar"
                    triggerVariant="ghost"
                    triggerSize="sm"
                    fields={FIELDS}
                    initial={{
                      name: r.name,
                      tax_id: r.tax_id ?? "",
                      phone: r.phone ?? "",
                      email: r.email ?? "",
                      credit_limit: centsToInput(r.credit_limit_cents),
                      notes: r.notes ?? "",
                      active: r.active,
                    }}
                    hidden={{ id: r.id }}
                    action={saveCustomerAccountAction}
                    success="Cuenta actualizada"
                  />
                ),
            },
          ]}
        />
      </Card>
    </>
  );
}
