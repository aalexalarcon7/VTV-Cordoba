import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { accessLinksReady } from "@/server/auth/access-links";
import { Alert, Badge, Card, PageHeader } from "@/components/ui/display";
import { DataTable } from "@/components/ui/data-table";
import { formatDate } from "@/lib/format";
import { UserRoleControl } from "../tarifas/admin-forms";
import { AccessLinkButton, InviteUserButton } from "./user-forms";

export const metadata: Metadata = { title: "Usuarios" };

type Row = { id: string; email: string; full_name: string; role_code: string | null; role_name: string | null; active: boolean; created_at: string; last_sign_in_at?: string | null };

function UserStatus({ row }: { row: Row }) {
  if (!row.role_code) return <Badge tone="warn">Sin rol</Badge>;
  if (!row.active) return <Badge tone="muted">Inactivo</Badge>;
  if (row.last_sign_in_at === null) return <Badge tone="warn">Sin ingresar</Badge>;
  return <Badge tone="ok">Activo</Badge>;
}

export default async function UsersPage() {
  const session = await requirePermission("usuarios.gestionar");
  const rows = await rpc<Row[]>("users_list");
  const ready = accessLinksReady();

  return (
    <>
      <PageHeader title="Usuarios" description="Roles y acceso al sistema. Los permisos se validan en la base de datos, no solo en la interfaz." actions={ready && <InviteUserButton />} />
      {!ready && (
        <div className="mb-4">
          <Alert tone="info">Para invitar usuarios desde acá falta cargar la clave de servicio de Supabase en el servidor. Los pasos están en el README, en «Alta de usuarios».</Alert>
        </div>
      )}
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
            { key: "status", header: "Estado", cell: (r) => <UserStatus row={r} /> },
            { key: "since", header: "Alta", cell: (r) => <span className="num text-ink-subtle">{formatDate(r.created_at)}</span>, hideBelow: "md" },
            { key: "actions", header: "Rol y acceso", align: "right", cell: (r) => (
                <div className="flex items-center justify-end gap-1">
                  {ready && r.active && r.id !== session.id && <AccessLinkButton id={r.id} name={r.full_name} firstTime={!r.last_sign_in_at} />}
                  {r.id === session.id && <span className="text-sm text-ink">{r.role_name} ·</span>}
                  <UserRoleControl id={r.id} role={r.role_code ?? "trabajador"} active={r.active} self={r.id === session.id} />
                </div>
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}
