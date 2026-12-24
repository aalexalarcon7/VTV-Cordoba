"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/form";
import { Alert, Badge } from "@/components/ui/display";
import { printSide } from "@/lib/documents/print-side";
import { registerPrintAction } from "@/app/(app)/documentos/actions";

type Side = "front" | "back";
type Props = { id: string; title: string; subtitle: string; mode: string; hasBack: boolean; printCount: number; backPrintCount: number; voided: boolean; canPrint: boolean; canReprint: boolean };

export function PrintToolbar(props: Props) {
  const router = useRouter();
  const [asking, setAsking] = useState<Side | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const punch = props.mode === "punch";

  function register(side: Side, withReason?: string) {
    setError(null);
    start(async () => {
      // Se registra antes de abrir el diálogo del navegador: toda impresión queda trazada.
      const res = await registerPrintAction({ id: props.id, side: side === "back" ? "dorso" : "frente", reason: withReason });
      if (!res.ok) return setError(res.error);
      setAsking(null);
      setReason("");
      if (!punch) printSide(side);
      router.refresh();
    });
  }

  const sideButton = (side: Side) => {
    const reprint = (side === "back" ? props.backPrintCount : props.printCount) > 0;
    const what = props.hasBack ? (side === "back" ? " dorso" : " frente") : "";
    return (
      <Button
        variant={reprint ? "secondary" : "primary"}
        icon={<Printer className="size-4" />}
        loading={pending}
        disabled={reprint ? !props.canReprint : !props.canPrint}
        title={reprint && !props.canReprint ? "Requiere permiso de reimpresión" : undefined}
        onClick={() => (reprint ? setAsking(side) : register(side))}
      >
        {reprint ? "Reimprimir" : "Imprimir"}
        {what}
      </Button>
    );
  };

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
            {punch ? (
              props.printCount > 0 ? (
                <Badge tone="ok">Lista</Badge>
              ) : (
                <Button variant="primary" icon={<Check className="size-4" />} loading={pending} disabled={!props.canPrint} onClick={() => register("front")}>
                  Ya la perforé
                </Button>
              )
            ) : (
              <>
                {!props.hasBack && (
                  <span className="text-xs text-ink-subtle">{props.printCount > 0 ? `Impreso ${props.printCount} ${props.printCount === 1 ? "vez" : "veces"}` : "Sin imprimir"}</span>
                )}
                {sideButton("front")}
                {props.hasBack && sideButton("back")}
              </>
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
        open={asking !== null}
        onOpenChange={(o) => !o && setAsking(null)}
        title={asking === "back" ? "Reimprimir el dorso" : props.hasBack ? "Reimprimir el frente" : "Reimprimir documento"}
        description="La reimpresión queda registrada con tu usuario y el motivo."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAsking(null)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} disabled={reason.trim().length < 3} onClick={() => asking && register(asking, reason.trim())}>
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
