"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, CircleDot, Pencil, Printer } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/form";
import { Alert, Badge, ResultBadge } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { annulAction } from "../actions";
import type { Catalog, InspectionDetail } from "../types";
import { PaymentPanel } from "./payment-panel";
import { ResultPanel } from "./result-panel";

export function ResultStep({ detail, catalog, parentDefects }: { detail: InspectionDetail; catalog: Catalog; parentDefects: InspectionDetail["defects"] }) {
  const [editing, setEditing] = useState(detail.inspection.status === "en_inspeccion");
  const insp = detail.inspection;

  if (editing) {
    return (
      <ResultPanel
        detail={detail}
        defectCatalog={catalog.defects}
        parentDefects={parentDefects}
        onDone={insp.status === "pendiente_cobro" ? () => setEditing(false) : undefined}
      />
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-canvas/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <ResultBadge result={insp.result} />
          {insp.valid_until && <span className="text-ink-soft">Vigente hasta {formatDate(insp.valid_until)}</span>}
          {insp.reinspection_deadline && <span className="text-ink-soft">Reinspección hasta {formatDate(insp.reinspection_deadline)}</span>}
          {detail.defects.length > 0 && <span className="text-ink-subtle">{detail.defects.length} defecto(s)</span>}
        </div>
        <Button variant="ghost" size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(true)}>
          Corregir resultado
        </Button>
      </div>
      <PaymentPanel inspectionId={insp.id} amountCents={insp.amount_cents} catalog={catalog} />
    </div>
  );
}

export function DocumentsList({ documents, canAnnul }: { documents: InspectionDetail["documents"]; canAnnul: boolean }) {
  if (documents.length === 0) return <p className="text-sm text-ink-subtle">No se emitió documentación para este resultado.</p>;
  return (
    <ul className="flex flex-col divide-y divide-line-soft">
      {documents.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-ink">{d.kind_name}</p>
            <p className="num font-mono text-xs text-ink-subtle">{d.full_number}</p>
          </div>
          {d.status === "anulado" ? (
            <Badge tone="muted">Anulado</Badge>
          ) : (
            <>
              <span className="text-xs text-ink-subtle">{d.mode === "punch" ? (d.print_count === 0 ? "Sin perforar" : "Lista") : d.print_count === 0 ? "Sin imprimir" : `Impreso ${d.print_count} ${d.print_count === 1 ? "vez" : "veces"}`}</span>
              <a href={`/documentos/${d.id}/imprimir`} target="_blank" rel="noopener" className={buttonClass(d.print_count === 0 ? "primary" : "secondary", "sm")}>
                {d.mode === "punch" ? (
                  <>
                    <CircleDot className="size-3.5" aria-hidden /> {d.print_count === 0 ? "Perforar" : "Ver"}
                  </>
                ) : (
                  <>
                    <Printer className="size-3.5" aria-hidden /> {d.print_count === 0 ? "Imprimir" : "Reimprimir"}
                  </>
                )}
              </a>
            </>
          )}
          {d.outdated && (
            <div className="w-full">
              <Alert
                tone="warn"
                title="Se imprimió con los datos anteriores"
                action={
                  canAnnul && (
                    <Link href={`/documentos?q=${encodeURIComponent(d.full_number)}`} className="shrink-0 text-sm font-medium text-warn underline-offset-2 hover:underline">
                      Ir a anularlo
                    </Link>
                  )
                }
              >
                {canAnnul ? "Anulalo y emití el reemplazo en un papel nuevo." : "Pedile a un responsable que lo anule y emita el reemplazo."}
              </Alert>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function AnnulButton({ id, number }: { id: string; number: number }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <Button variant="secondary" size="md" icon={<Ban className="size-4" />} onClick={() => setOpen(true)}>
        Anular
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={`Anular verificación N° ${number}`}
        description="Se revierten el cobro, los movimientos de caja y la documentación emitida. Queda registrado en la auditoría."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const res = await annulAction({ id, reason });
                  if (!res.ok) return setError(res.fieldErrors?.reason ?? res.error);
                  setOpen(false);
                  toast.success(`Verificación N° ${number} anulada`);
                  router.refresh();
                })
              }
            >
              Confirmar anulación
            </Button>
          </>
        }
      >
        <label htmlFor="annul-reason" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
          Motivo <span className="text-bad">*</span>
        </label>
        <Textarea id="annul-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} autoFocus aria-invalid={error ? true : undefined} />
        {error && (
          <div className="mt-3">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}
