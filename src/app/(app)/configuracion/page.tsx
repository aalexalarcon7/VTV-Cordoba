import type { Metadata } from "next";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader, PageHeader } from "@/components/ui/display";
import { formatDateTime } from "@/lib/format";
import { EditSettingButton } from "../tarifas/admin-forms";

export const metadata: Metadata = { title: "Configuración" };

type Setting = { key: string; value: unknown; description: string | null; is_pending: boolean; updated_at: string };

const GROUPS: Record<string, string> = { planta: "Planta", reinspeccion: "Reinspecciones", documentos: "Documentación", comunicaciones: "Comunicaciones" };

export default async function SettingsPage() {
  const session = await requirePermission("configuracion.ver");
  const settings = await rpc<Setting[]>("settings_list");
  const manage = can(session, "configuracion.gestionar");
  const pending = settings.filter((s) => s.is_pending).length;
  const groups = Object.entries(Object.groupBy(settings, (s) => s.key.split(".")[0]!));

  return (
    <>
      <PageHeader title="Configuración" description="Reglas de negocio de la planta. Ningún plazo, costo ni condición está fijado en el código." />
      {pending > 0 && (
        <div className="mb-5">
          <Alert tone="warn" title={`${pending} parámetros pendientes de definir`}>
            Mientras estén pendientes, las operaciones que dependen de ellos se bloquean o usan valores de demostración identificados.
          </Alert>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        {groups.map(([group, items]) => (
          <Card key={group}>
            <CardHeader title={GROUPS[group] ?? group} />
            <ul className="divide-y divide-line-soft">
              {items!.map((s) => (
                <li key={s.key} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] text-ink">{s.key}</span>
                      {s.is_pending && <Badge tone="warn">Pendiente</Badge>}
                    </div>
                    {s.description && <p className="mt-0.5 text-xs text-ink-subtle">{s.description}</p>}
                    <pre className="mt-1.5 overflow-x-auto rounded bg-canvas px-2 py-1 font-mono text-xs text-ink-soft">{JSON.stringify(s.value)}</pre>
                    <p className="mt-1 text-[11px] text-ink-faint">Actualizado {formatDateTime(s.updated_at)}</p>
                  </div>
                  {manage && <EditSettingButton settingKey={s.key} value={s.value} description={s.description} />}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
