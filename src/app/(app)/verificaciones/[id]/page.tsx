import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronLeft, Repeat } from "lucide-react";
import { can, requireSession } from "@/server/auth/session";
import { AppError, rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader, DefinitionList, Plate, ResultBadge, StatusBadge } from "@/components/ui/display";
import { SETTLEMENT_STATUS } from "@/lib/domain/labels";
import { cn, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import type { Catalog, InspectionDetail } from "../types";
import { CorrectButton } from "./correct-button";
import { PhotoCard } from "./photo-card";
import { AnnulButton, DocumentsList, ResultStep } from "./workspace";

export const metadata: Metadata = { title: "Verificación" };

const STEPS = [
  { key: "ingreso", label: "Ingreso" },
  { key: "resultado", label: "Resultado" },
  { key: "cobro", label: "Cobro" },
  { key: "documentacion", label: "Documentación" },
] as const;

const EVENT_LABEL: Record<string, string> = { creada: "Ingreso registrado", cambio_estado: "Cambio de estado", cambio_resultado: "Resultado corregido", correccion: "Datos corregidos" };
const FIELD_LABEL: Record<string, string> = {
  "owner.doc_type": "Tipo de documento",
  "owner.doc_number": "Documento del titular",
  "owner.full_name": "Titular",
  "owner.phone": "Teléfono",
  "owner.email": "Correo",
  "owner.address": "Domicilio",
  "owner.city": "Localidad",
  "owner.province": "Provincia",
  "owner.postal_code": "Código postal",
  "vehicle.brand": "Marca",
  "vehicle.model": "Modelo",
  "vehicle.year": "Año",
  "vehicle.chassis_number": "Chasis",
  "vehicle.engine_number": "Motor",
  "vehicle.engine_brand": "Marca del motor",
  "vehicle.body_brand": "Marca de la carrocería",
  "vehicle.body_type": "Tipo de carrocería",
  "vehicle.fuel": "Combustible",
  "driver.full_name": "Lo trae",
  "driver.doc_number": "Documento de quien lo trae",
};
const STATUS_TEXT: Record<string, string> = { en_inspeccion: "en inspección", pendiente_cobro: "pendiente de cobro", finalizada: "finalizada", anulada: "anulada" };

export default async function InspectionPage({ params }: PageProps<"/verificaciones/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  let detail: InspectionDetail;
  try {
    detail = await rpc<InspectionDetail>("inspection_get", { id });
  } catch (e) {
    if (e instanceof AppError && e.code === "NO_ENCONTRADO") notFound();
    throw e;
  }
  const insp = detail.inspection;
  const open = insp.status === "en_inspeccion" || insp.status === "pendiente_cobro";
  const catalog = open ? await rpc<Catalog>("inspection_catalog") : null;
  const parentDefects = detail.parent_defects.filter((d) => !d.resolved_by_inspection_id || d.resolved_by_inspection_id === insp.id);
  const current = insp.status === "en_inspeccion" ? 1 : insp.status === "pendiente_cobro" ? 2 : 4;
  const canWork = can(session, "verificaciones.crear") && (insp.created_by === session.id || can(session, "verificaciones.corregir"));
  const canCharge = can(session, "cobros.registrar");

  return (
    <>
      <Link href={open ? "/pendientes" : "/verificaciones"} className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-ink-subtle hover:text-ink">
        <ChevronLeft className="size-3.5" aria-hidden /> {open ? "Mis pendientes" : "Autos del día"}
      </Link>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <Plate plate={detail.vehicle.plate} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-ink">
                {insp.kind === "reinspeccion" ? "Reinspección" : "Verificación"} <span className="num text-ink-subtle">N° {insp.number}</span>
              </h1>
              <StatusBadge status={insp.status} />
              {insp.result && <ResultBadge result={insp.result} />}
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {[detail.vehicle.brand, detail.vehicle.model, detail.vehicle.year].filter(Boolean).join(" · ") || "Vehículo"} · {detail.category.name} ·{" "}
              {formatDate(insp.business_date, "long")}
            </p>
          </div>
        </div>
        {insp.status !== "anulada" && (
          <div className="flex flex-wrap gap-2">
            {canWork && (open || can(session, "verificaciones.corregir")) && <CorrectButton detail={detail} />}
            {can(session, "verificaciones.anular") && <AnnulButton id={insp.id} number={insp.number} />}
          </div>
        )}
      </div>

      {insp.status !== "anulada" && (
        <ol className="mb-5 grid grid-cols-4 gap-1.5" aria-label="Progreso de la verificación">
          {STEPS.map((s, i) => {
            const done = i < current || insp.status === "finalizada";
            const active = i === current && insp.status !== "finalizada";
            return (
              <li key={s.key} aria-current={active ? "step" : undefined} className="flex flex-col gap-1.5">
                <span className={cn("h-1 rounded-full", done ? "bg-brand" : active ? "bg-brand/40" : "bg-line")} />
                <span className={cn("flex min-w-0 items-center gap-1 truncate text-xs font-medium", done ? "text-brand-deep" : active ? "text-ink" : "text-ink-faint")}>
                  {done && <Check className="size-3" strokeWidth={3} aria-hidden />}
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {insp.status === "anulada" && (
            <Alert tone="bad" title={`Anulada el ${formatDateTime(insp.annulled_at)}`}>
              Motivo: {insp.annul_reason}
            </Alert>
          )}

          {open && catalog && (
            <Card>
              <CardHeader
                title={insp.status === "en_inspeccion" ? "Resultado de la inspección" : "Cobro"}
                description={insp.status === "en_inspeccion" ? "Atajos: 1 Aprobado · 2 Condicional · 3 Rechazado" : "El cobro, la caja y la documentación se registran en una sola operación."}
              />
              <div className="p-4">
                {!canWork && insp.status === "en_inspeccion" ? (
                  <Alert tone="info">Solo quien registró la verificación o un responsable puede cargar el resultado.</Alert>
                ) : insp.status === "pendiente_cobro" && !canCharge ? (
                  <Alert tone="info">No tenés permiso para registrar cobros.</Alert>
                ) : (
                  <ResultStep key={insp.status} detail={detail} catalog={catalog} parentDefects={parentDefects} />
                )}
              </div>
            </Card>
          )}

          {(insp.status === "finalizada" || insp.status === "anulada") && (
            <>
              <Card>
                <CardHeader title="Documentación" description={insp.status === "finalizada" ? "Numeración asignada al finalizar" : undefined} />
                <div className="p-4">
                  <DocumentsList documents={detail.documents} canAnnul={can(session, "documentos.anular")} />
                </div>
              </Card>
              <Card>
                <CardHeader title="Resultado" />
                <div className="p-4">
                  <DefinitionList
                    items={[
                      { label: "Resultado", value: <ResultBadge result={insp.result} /> },
                      { label: "Vigencia hasta", value: insp.valid_until ? formatDate(insp.valid_until, "long") : "—" },
                      ...(insp.reinspection_deadline ? [{ label: "Reinspección hasta", value: formatDate(insp.reinspection_deadline, "long") }] : []),
                      ...(detail.defects.length ? [{ label: "Defectos", value: <ul className="list-disc pl-4">{detail.defects.map((d) => <li key={d.id}>{d.description}</li>)}</ul> }] : []),
                      ...(insp.observations ? [{ label: "Observaciones", value: insp.observations }] : []),
                    ]}
                  />
                  {detail.reinspection && (
                    <Link href={`/verificaciones/${detail.reinspection.id}`} className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-brand hover:underline">
                      <Repeat className="size-4" aria-hidden /> Reinspección N° {detail.reinspection.number}
                    </Link>
                  )}
                </div>
              </Card>
              {detail.payment_lines.length > 0 && (
                <Card>
                  <CardHeader title="Cobro" />
                  <ul className="divide-y divide-line-soft">
                    {detail.payment_lines.map((l) => (
                      <li key={l.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm", l.status !== "vigente" && "text-ink-subtle")}>
                        <span className="min-w-0 flex-1">
                          <span className={cn("font-medium", l.status !== "vigente" ? "line-through" : "text-ink")}>{l.method}</span>
                          {l.plan && <span className="text-ink-subtle"> · {l.plan}</span>}
                          {l.account && <span className="text-ink-subtle"> · {l.account}</span>}
                          {l.reference && <span className="text-ink-subtle"> · Ref. {l.reference}</span>}
                        </span>
                        {l.status !== "vigente" ? (
                          <Badge tone="muted">{l.status === "reemplazada" ? "Corregida" : "Anulada"}</Badge>
                        ) : (
                          l.settlement_status !== "no_aplica" && <Badge tone={l.settlement_status === "acreditado" ? "ok" : "warn"}>{SETTLEMENT_STATUS[l.settlement_status]}</Badge>
                        )}
                        <span className="num w-28 text-right font-medium">{formatMoney(l.amount_cents + l.surcharge_cents)}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>

        <aside className="flex flex-col gap-5">
          <PhotoCard inspectionId={insp.id} photoId={detail.photo?.id ?? null} canEdit={canWork && insp.status !== "anulada"} />
          <Card>
            <CardHeader title="Datos" />
            <div className="p-4">
              <DefinitionList
                items={[
                  { label: "Titular", value: detail.owner?.full_name },
                  { label: "Documento", value: detail.owner ? `${detail.owner.doc_type} ${detail.owner.doc_number}` : "—" },
                  ...(insp.driver_name ? [{ label: "Lo trae", value: `${insp.driver_name} · ${insp.driver_doc}` }] : []),
                  { label: "Teléfono", value: detail.owner?.phone ?? "—" },
                  { label: "Chasis", value: <span className="font-mono text-[13px]">{detail.vehicle.chassis_number ?? "—"}</span> },
                  { label: "Motor", value: <span className="font-mono text-[13px]">{detail.vehicle.engine_number ?? "—"}</span> },
                  { label: "Importe", value: <span className="num">{formatMoney(insp.amount_cents)}</span> },
                  { label: "Línea", value: detail.line?.name ?? "—" },
                  { label: "Inspector", value: detail.inspector_name ?? "—" },
                  { label: "Registró", value: detail.created_by_name ?? "—" },
                  ...(detail.parent ? [{ label: "Origen", value: <Link className="text-brand hover:underline" href={`/verificaciones/${detail.parent.id}`}>N° {detail.parent.number}</Link> }] : []),
                ]}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Trazabilidad" />
            <ol className="flex flex-col gap-3 p-4">
              {detail.events.map((e, i) => (
                <li key={i} className="relative flex gap-3 pl-4 text-sm before:absolute before:left-0 before:top-1.5 before:size-1.5 before:rounded-full before:bg-ink-faint">
                  <div className="min-w-0">
                    <p className="text-ink">
                      {e.event === "cambio_estado" && e.to_status ? `Pasó a ${STATUS_TEXT[e.to_status] ?? e.to_status}` : (EVENT_LABEL[e.event] ?? e.event)}
                    </p>
                    <p className="num text-xs text-ink-subtle">
                      {formatDateTime(e.occurred_at)}
                      {e.actor ? ` · ${e.actor}` : ""}
                    </p>
                    {e.data?.reason && <p className="mt-1 text-xs text-ink-soft">Motivo: {e.data.reason}</p>}
                    {e.data && (
                      <ul className="mt-1 flex flex-col gap-0.5 text-xs text-ink-soft">
                        {e.data.changes.map((c) => (
                          <li key={c.field} className="break-words">
                            {FIELD_LABEL[c.field] ?? c.field}: <span className="text-ink-subtle">{c.from ?? "vacío"}</span> → <span className="font-medium text-ink">{c.to ?? "vacío"}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </aside>
      </div>
    </>
  );
}
