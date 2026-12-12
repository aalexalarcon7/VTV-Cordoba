import type { Metadata } from "next";
import { Landmark, Plus, Receipt } from "lucide-react";
import { can, requireSession } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { formatInt } from "@/lib/format";
import { saveBankAccountAction, saveExpenseCategoryAction } from "../actions";
import { EntityDialog, type FieldDef } from "../entity-dialog";

export const metadata: Metadata = { title: "Configuración · Finanzas" };

type FinanceCatalog = {
  expense_categories: { id: string; code: string; name: string; affects_profit: boolean; active: boolean; sort: number; expenses: number }[];
  bank_accounts: { id: string; name: string; bank_name: string | null; account_ref: string | null; active: boolean }[];
};

const CATEGORY_FIELDS: FieldDef[] = [
  { name: "name", label: "Nombre", required: true, hint: "Ej.: Servicios, Insumos, Alquiler", span: 2 },
  { name: "sort", label: "Orden", type: "number" },
  { name: "affects_profit", label: "Resta del resultado del período (desmarcar para retiros o movimientos que no son gasto real)", type: "checkbox" },
  { name: "active", label: "Activa", type: "checkbox" },
];

const BANK_FIELDS: FieldDef[] = [
  { name: "name", label: "Nombre", required: true, hint: "Cómo se la reconoce en la planta", span: 2 },
  { name: "bank_name", label: "Banco" },
  { name: "account_ref", label: "Referencia", hint: "Ej.: últimos dígitos del CBU" },
  { name: "active", label: "Activa (disponible para depósitos y transferencias)", type: "checkbox" },
];

export default async function FinanceConfigPage() {
  const session = await requireSession();
  const data = await rpc<FinanceCatalog>("finance_catalog_get");
  const manage = can(session, "configuracion.gestionar");

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Card>
        <CardHeader
          title="Categorías de gasto"
          description="Se eligen al registrar un gasto. Una categoría con gastos no se borra: se desactiva."
          actions={
            manage && (
              <EntityDialog
                title="Nueva categoría de gasto"
                trigger={<><Plus className="size-4" aria-hidden /> Nueva</>}
                triggerVariant="primary"
                triggerSize="sm"
                fields={CATEGORY_FIELDS}
                initial={{ affects_profit: true, active: true, sort: data.expense_categories.length + 1 }}
                action={saveExpenseCategoryAction}
                success="Categoría creada"
              />
            )
          }
        />
        <DataTable
          caption="Categorías de gasto"
          rows={data.expense_categories}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<Receipt className="size-6" />} title="Sin categorías de gasto" description="Creá al menos una para poder registrar gastos." />}
          columns={[
            {
              key: "name",
              header: "Nombre",
              cell: (r) => (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">{r.name}</span>
                  {!r.affects_profit && <Badge tone="muted">No resta resultado</Badge>}
                </span>
              ),
            },
            { key: "count", header: "Gastos", align: "right", cell: (r) => <span className="num text-ink-subtle">{formatInt(r.expenses)}</span>, hideBelow: "sm" },
            { key: "status", header: "Estado", cell: (r) => (r.active ? <Badge tone="ok">Activa</Badge> : <Badge tone="muted">Inactiva</Badge>) },
            {
              key: "actions",
              header: <span className="sr-only">Acciones</span>,
              align: "right",
              cell: (r) =>
                manage && (
                  <EntityDialog
                    title={`Editar ${r.name}`}
                    trigger="Editar"
                    triggerVariant="ghost"
                    triggerSize="sm"
                    fields={CATEGORY_FIELDS}
                    initial={{ name: r.name, sort: r.sort, affects_profit: r.affects_profit, active: r.active }}
                    hidden={{ id: r.id }}
                    action={saveExpenseCategoryAction}
                    success="Categoría actualizada"
                  />
                ),
            },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title="Cuentas bancarias"
          description="Destino de depósitos de caja y de transferencias recibidas."
          actions={
            manage && (
              <EntityDialog
                title="Nueva cuenta bancaria"
                trigger={<><Plus className="size-4" aria-hidden /> Nueva</>}
                triggerVariant="primary"
                triggerSize="sm"
                fields={BANK_FIELDS}
                initial={{ active: true }}
                action={saveBankAccountAction}
                success="Cuenta bancaria creada"
              />
            )
          }
        />
        <DataTable
          caption="Cuentas bancarias"
          rows={data.bank_accounts}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<Landmark className="size-6" />} title="Sin cuentas bancarias" description="Hace falta al menos una para registrar depósitos de caja." />}
          columns={[
            {
              key: "name",
              header: "Cuenta",
              cell: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.name}</p>
                  <p className="text-xs text-ink-subtle">{[r.bank_name, r.account_ref].filter(Boolean).join(" · ") || "—"}</p>
                </div>
              ),
            },
            { key: "status", header: "Estado", cell: (r) => (r.active ? <Badge tone="ok">Activa</Badge> : <Badge tone="muted">Inactiva</Badge>) },
            {
              key: "actions",
              header: <span className="sr-only">Acciones</span>,
              align: "right",
              cell: (r) =>
                manage && (
                  <EntityDialog
                    title={`Editar ${r.name}`}
                    trigger="Editar"
                    triggerVariant="ghost"
                    triggerSize="sm"
                    fields={BANK_FIELDS}
                    initial={{ name: r.name, bank_name: r.bank_name ?? "", account_ref: r.account_ref ?? "", active: r.active }}
                    hidden={{ id: r.id }}
                    action={saveBankAccountAction}
                    success="Cuenta bancaria actualizada"
                  />
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
