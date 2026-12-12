"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { annulDocumentAction } from "./actions";

export function DocumentRowActions({ id, fullNumber, active, canAnnul }: { id: string; fullNumber: string; active: boolean; canAnnul: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reissue, setReissue] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="flex justify-end gap-1">
      <a href={`/documentos/${id}/imprimir`} target="_blank" rel="noopener" className={buttonClass("ghost", "sm")} aria-label={`Ver ${fullNumber}`}>
        <Eye className="size-4" aria-hidden /> Ver
      </a>
      {active && canAnnul && (
        <>
          <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
            Anular
          </Button>
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title={`Anular ${fullNumber}`}
            description="Para roturas o errores de impresión. El número queda registrado como anulado y no se reutiliza."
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
                      const res = await annulDocumentAction({ id, reason, reissue });
                      if (!res.ok) return setError(res.error);
                      setOpen(false);
                      toast.success(`${fullNumber} anulado`, res.data.new_document ? `Reemplazo emitido: ${res.data.new_document.full_number}` : undefined);
                      router.refresh();
                    })
                  }
                >
                  Anular
                </Button>
              </>
            }
          >
            <label htmlFor={`r-${id}`} className="mb-1.5 block text-[13px] font-medium text-ink-soft">
              Motivo <span className="text-bad">*</span>
            </label>
            <Textarea id={`r-${id}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} autoFocus placeholder="Ej.: oblea dañada al pegar" />
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={reissue} onChange={(e) => setReissue(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
              Emitir un reemplazo con el siguiente número
            </label>
            {error && (
              <div className="mt-3">
                <Alert tone="bad">{error}</Alert>
              </div>
            )}
          </Dialog>
        </>
      )}
    </div>
  );
}
