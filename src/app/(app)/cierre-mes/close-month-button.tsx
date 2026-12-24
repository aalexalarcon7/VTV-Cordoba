"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { closeMonthAction } from "./actions";

export function CloseMonthButton({ month, name, warnings, blocked }: { month: string; name: string; warnings: number; blocked: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    setError(null);
    start(async () => {
      const res = await closeMonthAction({ month });
      if (!res.ok) return setError(res.error);
      toast.success("Mes cerrado", `Los totales de ${name} quedaron guardados.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="primary"
        icon={<Lock className="size-4" />}
        disabled={blocked}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Cerrar mes
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={`Cerrar ${name}`}
        description="Se guardan los totales y nadie puede cargar ni anular cobros o gastos con fecha de ese mes. Si hace falta corregir algo, se puede reabrir."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} onClick={submit}>
              Cerrar mes
            </Button>
          </>
        }
      >
        {warnings > 0 && !error && (
          <Alert tone="warn">{warnings === 1 ? "Queda 1 aviso sin resolver. Podés cerrar igual." : `Quedan ${warnings} avisos sin resolver. Podés cerrar igual.`}</Alert>
        )}
        {error && <Alert tone="bad">{error}</Alert>}
      </Dialog>
    </>
  );
}
