"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/form";
import { Alert, Badge } from "@/components/ui/display";
import { registerPrintAction } from "@/app/(app)/documentos/actions";

export function PrintToolbar(props: { id: string; title: string; subtitle: string; printCount: number; voided: boolean; canPrint: boolean; canReprint: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const reprint = props.printCount > 0;

  function doPrint(withReason?: string) {
    setError(null);
    start(async () => {
      // Se registra antes de abrir el diálogo del navegador: toda impresión queda trazada.
      const res = await registerPrintAction({ id: props.id, reason: withReason });
      if (!res.ok) return setError(res.error);
      setOpen(false);
      window.print();
      router.refresh();
    });
  }

  return (
    <div className="no-print sticky top-0 z-10 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{props.title}</p>
          <p className="text-xs text-ink-subtle">{props.subtitle}</p>
        </div>
        {props.voided ? (
          <Badge tone="bad">Documento anulado</Badge>
        ) : (
          <>
            <span className="text-xs text-ink-subtle">{reprint ? `Impreso ${props.printCount} ${props.printCount === 1 ? "vez" : "veces"}` : "Sin imprimir"}</span>
            {reprint ? (
              <Button variant="secondary" icon={<Printer className="size-4" />} disabled={!props.canReprint} title={props.canReprint ? undefined : "Requiere permiso de reimpresión"} onClick={() => setOpen(true)}>
                Reimprimir
              </Button>
            ) : (
              <Button variant="primary" icon={<Printer className="size-4" />} loading={pending} disabled={!props.canPrint} onClick={() => doPrint()}>
                Imprimir
              </Button>
            )}
          </>
        )}
        <Button variant="ghost" icon={<X className="size-4" />} onClick={() => window.close()} aria-label="Cerrar">
          Cerrar
        </Button>
      </div>
      {error && (
        <div className="mx-auto max-w-4xl px-4 pb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Reimprimir documento"
        description="La reimpresión queda registrada con tu usuario y el motivo."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} disabled={reason.trim().length < 3} onClick={() => doPrint(reason.trim())}>
              Reimprimir
            </Button>
          </>
        }
      >
        <label htmlFor="reprint-reason" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
          Motivo
        </label>
        <Textarea id="reprint-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} autoFocus placeholder="Ej.: atasco de impresora" />
      </Dialog>
    </div>
  );
}
