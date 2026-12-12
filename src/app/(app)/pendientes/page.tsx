import type { Metadata } from "next";
import Link from "next/link";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Card, CardHeader, PageHeader } from "@/components/ui/display";
import { cn, formatInt } from "@/lib/format";
import { InspectionsTable, type InspectionRow } from "../verificaciones/inspections-table";

export const metadata: Metadata = { title: "Mis pendientes" };

export default async function PendingPage({ searchParams }: PageProps<"/pendientes">) {
  const session = await requirePermission("verificaciones.ver_propias");
  const all = (await searchParams).todas === "1" && can(session, "verificaciones.ver_todas");
  const rows = await rpc<InspectionRow[]>("inspections_pending", { all });
  const inInspection = rows.filter((r) => r.status === "en_inspeccion");
  const toCharge = rows.filter((r) => r.status === "pendiente_cobro");
  const stale = rows.filter((r) => r.business_date < session.business_date).length;

  return (
    <>
      <PageHeader
        title={all ? "Pendientes de la planta" : "Mis pendientes"}
        description={
          rows.length === 0
            ? "No hay verificaciones abiertas."
            : `${formatInt(rows.length)} verificaciones abiertas${stale ? ` · ${stale} de días anteriores` : ""}`
        }
        actions={
          can(session, "verificaciones.ver_todas") && (
            <nav className="inline-flex rounded-md border border-line bg-surface p-0.5" aria-label="Alcance">
              {[
                ["Mías", "/pendientes", !all],
                ["Toda la planta", "/pendientes?todas=1", all],
              ].map(([label, href, active]) => (
                <Link
                  key={String(href)}
                  href={String(href)}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex h-7 items-center rounded-[5px] px-3 text-xs font-medium", active ? "bg-ink-2 text-white" : "text-ink-muted hover:bg-line-soft")}
                >
                  {label}
                </Link>
              ))}
            </nav>
          )
        }
      />
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader title="Pendientes de cobro" description="Inspección terminada: falta cobrar y emitir la documentación." />
          <InspectionsTable rows={toCharge} showDate emptyTitle="Nada pendiente de cobro" />
        </Card>
        <Card>
          <CardHeader title="En inspección" description="Falta registrar el resultado." />
          <InspectionsTable rows={inInspection} showDate emptyTitle="Ningún vehículo en inspección" canCreate={can(session, "verificaciones.crear")} />
        </Card>
      </div>
    </>
  );
}
