import type { Metadata } from "next";
import { Landmark } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Card, EmptyState, PageHeader, StatTile } from "@/components/ui/display";
import { FilterBar, FilterField, Pagination, filterControl } from "@/components/ui/data-table";
import { formatInt, formatMoney } from "@/lib/format";
import { CashTabs } from "../cash-tabs";
import { SettlementTable, type SettlementRow, type Status } from "./settlement-table";

export const metadata: Metadata = { title: "Acreditaciones" };

type Opt = { id: string; name: string };
type Data = {
  total: number;
  sum_cents: number;
  page: number;
  page_size: number;
  summary: { pending_cents: number; pending_count: number; late_cents: number; late_count: number; rejected_cents: number; rejected_count: number };
  methods: Opt[];
  bank_accounts: Opt[];
  rows: SettlementRow[];
};

const STATUSES: Record<Status, string> = { pendiente: "Pendientes", acreditado: "Acreditados", rechazado: "Rechazados" };
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export default async function SettlementsPage({ searchParams }: PageProps<"/caja/acreditaciones">) {
  const session = await requirePermission("caja.ver");
  const sp = await searchParams;
  const status: Status = typeof sp.status === "string" && sp.status in STATUSES ? (sp.status as Status) : "pendiente";
  const params = {
    status,
    method_id: isUuid(sp.method_id) ? sp.method_id : undefined,
    from: isDate(sp.from) ? sp.from : undefined,
    to: isDate(sp.to) ? sp.to : undefined,
  };
  const page = Number(typeof sp.page === "string" ? sp.page : 1) || 1;
  const data = await rpc<Data>("settlements_list", { ...params, page, page_size: 50 });
  const s = data.summary;
  const count = (n: number) => `${formatInt(n)} ${n === 1 ? "cobro" : "cobros"}`;

  return (
    <>
      <PageHeader title="Acreditaciones" description="Compará las transferencias y tarjetas cobradas con lo que entró al banco, y marcá las que llegaron." />
      <CashTabs />
      <Card className="mb-5">
        <div className="grid grid-cols-1 divide-line-soft sm:grid-cols-3 sm:divide-x max-sm:[&>*]:border-b max-sm:[&>*]:border-line-soft">
          <StatTile label="Pendiente de acreditar" value={formatMoney(s.pending_cents)} detail={count(s.pending_count)} />
          <StatTile label="Fuera de término" tone={s.late_count > 0 ? "warn" : undefined} value={formatMoney(s.late_cents)} detail={s.late_count > 0 ? count(s.late_count) : "Según los días de cada modalidad"} />
          <StatTile label="Rechazado" tone={s.rejected_count > 0 ? "bad" : undefined} value={formatMoney(s.rejected_cents)} detail={count(s.rejected_count)} />
        </div>
      </Card>
      {status === "rechazado" && data.total > 0 && (
        <div className="mb-4">
          <Alert tone="warn">Un cobro rechazado sigue contando como ingreso. Si el cliente paga por otro medio, corregí el medio de pago; si no paga, anulá la operación.</Alert>
        </div>
      )}
      <Card>
        <FilterBar action="/caja/acreditaciones" resetHref="/caja/acreditaciones">
          <FilterField label="Estado">
            <select name="status" defaultValue={status} className={filterControl}>
              {Object.entries(STATUSES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Medio">
            <select name="method_id" defaultValue={params.method_id ?? ""} className={filterControl}>
              <option value="">Todos</option>
              {data.methods.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Desde">
            <input type="date" name="from" defaultValue={params.from} className={filterControl} />
          </FilterField>
          <FilterField label="Hasta">
            <input type="date" name="to" defaultValue={params.to} className={filterControl} />
          </FilterField>
        </FilterBar>
        {data.rows.length === 0 ? (
          <EmptyState icon={<Landmark className="size-6" />} title={status === "pendiente" ? "No hay cobros pendientes de acreditar" : "Sin resultados"} />
        ) : (
          <SettlementTable key={`${JSON.stringify(params)}-${page}`} rows={data.rows} status={status} banks={data.bank_accounts} today={session.business_date} manage={can(session, "caja.conciliar")} />
        )}
        <Pagination basePath="/caja/acreditaciones" params={params} page={data.page} pageSize={data.page_size} total={data.total} />
      </Card>
    </>
  );
}
