import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, PageHeader } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { formatDate } from "@/lib/format";
import { UserRoleControl } from "../tarifas/admin-forms";

export const metadata: Metadata = { title: "Usuarios" };

type Row = { id: string; email: string; full_name: string; role_code: string | null; role_name: string | null; active: boolean; created_at: string };

export default async function UsersPage() {
  const session = await requirePermission("usuarios.gestionar");
  const rows = await rpc<Row[]>("users_list");

  return (
    <>
      <PageHeader title="Usuarios" description="Roles y acceso al sistema. Los permisos se validan en la base de datos, no solo en la interfaz." />
      <div className="mb-4">
        <Alert tone="info">El alta de usuarios con invitación por correo requiere Supabase configurado (operación de servidor con credencial de servicio). Pendiente para la conexión real.</Alert>
      </div>
      <Card>
        <DataTable
          caption="Usuarios"
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "name",
              header: "Usuario",
              cell: (r) => (
                <div>
                  <p className="font-medium text-ink">{r.full_name}</p>
                  <p className="text-xs text-ink-subtle">{r.email}</p>
                </div>
              ),
            },
            { key: "role", header: "Rol", cell: (r) => r.role_name ?? <Badge tone="warn">Sin rol</Badge>, hideBelow: "sm" },
            { key: "status", header: "Estado", cell: (r) => (r.active ? <Badge tone="ok">Activo</Badge> : <Badge tone="muted">Inactivo</Badge>) },
            { key: "since", header: "Alta", cell: (r) => <span className="num text-ink-subtle">{formatDate(r.created_at)}</span>, hideBelow: "md" },
            { key: "actions", header: <span className="sr-only">Acciones</span>, align: "right", cell: (r) => <UserRoleControl id={r.id} role={r.role_code ?? "trabajador"} active={r.active} self={r.id === session.id} /> },
          ]}
        />
      </Card>
    </>
  );
}
