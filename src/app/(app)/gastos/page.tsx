import type { Metadata } from "next";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui/display";
import { DataTable, FilterBar, FilterField, Pagination, filterControl } from "@/components/ui/data-table";
import { cn, formatDate, formatMoney } from "@/lib/format";
import type { Catalog } from "../verificaciones/types";
import { AnnulExpenseButton, NewExpenseButton } from "./expense-forms";

export const metadata: Metadata = { title: "Gastos" };

type Row = { id: string; number: number; business_date: string; category: string; description: string; method: string; amount_cents: number; status: string; source: string; created_by: string; affects_profit: boolean };
type ListResult = { rows: Row[]; total: number; page: number; page_size: number; sum_cents: number; from: string; to: string; categories: { id: string; name: string }[] };
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function ExpensesPage({ searchParams }: PageProps<"/gastos">) {
  const session = await requirePermission("gastos.ver");
  const sp = await searchParams;
  const params = {
    from: isDate(sp.from) ? sp.from : undefined,
    to: isDate(sp.to) ? sp.to : undefined,
    category_id: typeof sp.category_id === "string" && sp.category_id ? sp.category_id : undefined,
  };
  const page = Number(typeof sp.page === "string" ? sp.page : 1) || 1;
  const [data, catalog] = await Promise.all([rpc<ListResult>("expenses_list", { ...params, page, page_size: 25 }), rpc<Catalog>("inspection_catalog")]);
  const boxes =
    can(session, "caja.ver") && can(session, "gastos.registrar")
      ? (await rpc<{ boxes: { code: string; name: string; kind: string }[] }>("cash_overview")).boxes.sort((a, b) => Number(b.kind === "principal") - Number(a.kind === "principal"))
      : [];
  const methods = catalog.payment_methods.filter((m) => m.kind !== "cuenta_corriente").map((m) => ({ id: m.id, name: m.name, physical: m.affects_physical_cash }));

  return (
    <>
      <PageHeader
        title="Gastos"
        description={`${formatDate(data.from)} al ${formatDate(data.to)} · total vigente ${formatMoney(data.sum_cents)}`}
        actions={can(session, "gastos.registrar") && data.categories.length > 0 && <NewExpenseButton categories={data.categories} methods={methods} boxes={boxes} today={session.business_date} />}
      />
      {data.categories.length === 0 && (
        <div className="mb-4">
          <Alert
            tone="warn"
            title="No hay categorías de gasto"
            action={
              can(session, "configuracion.gestionar") ? (
                <Link href="/configuracion/finanzas" className="shrink-0 text-sm font-medium text-warn underline-offset-2 hover:underline">
                  Configurar
                </Link>
              ) : undefined
            }
          >
            Hace falta al menos una para registrar gastos.
          </Alert>
        </div>
      )}
      <Card>
        <FilterBar action="/gastos" resetHref="/gastos">
          <FilterField label="Desde">
            <input type="date" name="from" defaultValue={data.from} className={filterControl} />
          </FilterField>
          <FilterField label="Hasta">
            <input type="date" name="to" defaultValue={data.to} className={filterControl} />
          </FilterField>
          <FilterField label="Categoría">
            <select name="category_id" defaultValue={params.category_id ?? ""} className={filterControl}>
              <option value="">Todas</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </FilterField>
        </FilterBar>
        <DataTable
          caption="Gastos"
          rows={data.rows}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<Receipt className="size-6" />} title="Sin gastos en el período" />}
          columns={[
            { key: "date", header: "Fecha", cell: (r) => <span className="num text-ink-soft">{formatDate(r.business_date)}</span> },
            { key: "cat", header: "Categoría", cell: (r) => <span className="flex items-center gap-2">{r.category}{!r.affects_profit && <Badge tone="muted">No resta resultado</Badge>}</span>, hideBelow: "sm" },
            { key: "desc", header: "Descripción", cell: (r) => <span className={cn("block max-w-[300px] truncate", r.status !== "vigente" && "text-ink-subtle line-through")}>{r.description}</span> },
            { key: "method", header: "Medio", cell: (r) => <span className="text-ink-soft">{r.method}</span>, hideBelow: "md" },
            { key: "by", header: "Usuario", cell: (r) => <span className="text-ink-subtle">{r.created_by}</span>, hideBelow: "lg" },
            { key: "amount", header: "Importe", align: "right", cell: (r) => <span className={cn("num font-medium", r.status !== "vigente" && "text-ink-subtle line-through")}>{formatMoney(r.amount_cents)}</span> },
            {
              key: "actions",
              header: <span className="sr-only">Acciones</span>,
              align: "right",
              cell: (r) =>
                r.status !== "vigente" ? <Badge tone="muted">Anulado</Badge> : can(session, "gastos.anular") && r.source === "manual" ? <AnnulExpenseButton id={r.id} label={`N° ${r.number}`} /> : null,
            },
          ]}
        />
        <Pagination basePath="/gastos" params={{ ...params, from: data.from, to: data.to }} page={data.page} pageSize={data.page_size} total={data.total} />
      </Card>
    </>
  );
}
