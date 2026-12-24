import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/display";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate, formatInt } from "@/lib/format";
import { EmployeeButton, EndEmployeeButton, RehireButton, type Employee, type FreeUser } from "./employee-forms";

export const metadata: Metadata = { title: "Empleados" };

const formatDoc = (doc: string) => doc.replace(/\B(?=(\d{3})+$)/g, ".");

export default async function EmployeesPage() {
  const session = await requirePermission("empleados.ver");
  const { rows, positions, free_users } = await rpc<{ rows: Employee[]; positions: string[]; free_users: FreeUser[] }>("employees_list");
  const manage = can(session, "empleados.gestionar");
  const active = rows.filter((r) => r.active);
  const former = rows.filter((r) => !r.active);
  const stillIn = former.filter((r) => r.user_active);

  const nameColumn: Column<Employee> = {
    key: "name",
    header: "Empleado",
    cell: (r) => (
      <div className="py-1.5">
        <span className="block font-medium">{r.full_name}</span>
        <span className="block text-xs text-ink-subtle">{[r.position, r.doc_number && `DNI ${formatDoc(r.doc_number)}`].filter(Boolean).join(" · ") || "Sin datos cargados"}</span>
        {r.notes && <span className="block max-w-[320px] truncate text-xs text-ink-subtle">{r.notes}</span>}
      </div>
    ),
  };

  return (
    <>
      <PageHeader
        title="Empleados"
        description={`${active.length === 1 ? "1 persona" : `${formatInt(active.length)} personas`} trabajando en la planta`}
        actions={manage && <EmployeeButton positions={positions} freeUsers={free_users} />}
      />
      <div className="flex min-w-0 flex-col gap-5">
        {stillIn.length > 0 && (
          <Alert
            tone="warn"
            title={stillIn.length === 1 ? "Un empleado dado de baja todavía puede entrar al sistema" : "Hay empleados dados de baja que todavía pueden entrar al sistema"}
            action={
              can(session, "usuarios.gestionar") && (
                <Link href="/usuarios" className="shrink-0 text-[13px] font-medium text-brand hover:underline">
                  Ir a Usuarios
                </Link>
              )
            }
          >
            {stillIn.map((r) => r.full_name).join(", ")}. {can(session, "usuarios.gestionar") ? "Desactivá su usuario." : "Pedile al jefe que desactive su usuario."}
          </Alert>
        )}

        <Card>
          <DataTable
            caption="Empleados"
            rows={active}
            rowKey={(r) => r.id}
            empty={<EmptyState icon={<Users className="size-6" />} title="Todavía no hay empleados cargados" description={manage ? "Cargalos con Nuevo empleado. No hace falta que tengan usuario." : undefined} />}
            columns={[
              nameColumn,
              { key: "phone", header: "Teléfono", hideBelow: "md", cell: (r) => (r.phone ? <a href={`tel:${r.phone}`} className="num text-ink-soft hover:underline">{r.phone}</a> : <span className="text-ink-faint">—</span>) },
              { key: "hired", header: "Ingreso", hideBelow: "sm", cell: (r) => <span className="num text-ink-soft">{formatDate(r.hired_on)}</span> },
              { key: "user", header: "Usuario", hideBelow: "lg", cell: (r) => (r.profile_id ? <Badge tone={r.user_active ? "ok" : "neutral"}>{r.user_active ? (r.user_role ?? "Sin rol") : "Inactivo"}</Badge> : <span className="text-xs text-ink-subtle">Sin usuario</span>) },
              {
                key: "actions",
                header: <span className="sr-only">Acciones</span>,
                align: "right",
                cell: (r) =>
                  manage && (
                    <div className="flex items-center justify-end gap-1 max-sm:flex-col-reverse max-sm:items-end max-sm:py-2">
                      <EndEmployeeButton employee={r} today={session.business_date} />
                      <EmployeeButton employee={r} positions={positions} freeUsers={free_users} />
                    </div>
                  ),
              },
            ]}
          />
        </Card>

        {former.length > 0 && (
          <Card>
            <CardHeader title="Bajas" />
            <DataTable
              caption="Empleados dados de baja"
              rows={former}
              rowKey={(r) => r.id}
              columns={[
                nameColumn,
                {
                  key: "period",
                  header: "Trabajó",
                  hideBelow: "sm",
                  cell: (r) => (
                    <div>
                      <span className="num block text-ink-soft">{r.hired_on ? `${formatDate(r.hired_on)} al ${formatDate(r.ended_on)}` : `Hasta el ${formatDate(r.ended_on)}`}</span>
                      {r.end_reason && <span className="block text-xs text-ink-subtle">{r.end_reason}</span>}
                    </div>
                  ),
                },
                {
                  key: "actions",
                  header: <span className="sr-only">Acciones</span>,
                  align: "right",
                  cell: (r) =>
                    manage && (
                      <div className="flex items-center justify-end gap-1 max-sm:flex-col-reverse max-sm:items-end max-sm:py-2">
                        <EmployeeButton employee={r} positions={positions} freeUsers={free_users} />
                        <RehireButton employee={r} today={session.business_date} />
                      </div>
                    ),
                },
              ]}
            />
          </Card>
        )}
      </div>
    </>
  );
}
