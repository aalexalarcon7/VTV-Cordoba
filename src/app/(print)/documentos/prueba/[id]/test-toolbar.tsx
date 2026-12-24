"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/display";
import { Field, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import type { PrintOffset } from "@/lib/documents/render";
import { printSide } from "@/lib/documents/print-side";
import { saveOffsetAction } from "@/app/(app)/configuracion/actions";

const parse = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(",", ".")));
const show = (n: number) => String(n).replace(".", ",");

export function TestToolbar({ subtitle, hasBack, offset, canAdjust }: { subtitle: string; hasBack: boolean; offset: PrintOffset; canAdjust: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [x, setX] = useState(show(offset.x));
  const [y, setY] = useState(show(offset.y));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const changed = parse(x) !== offset.x || parse(y) !== offset.y;

  function save() {
    setError(null);
    if (Number.isNaN(parse(x)) || Number.isNaN(parse(y))) return setError("Ingresá el ajuste en milímetros, por ejemplo 1,5 o -2.");
    start(async () => {
      const res = await saveOffsetAction({ x: parse(x), y: parse(y) });
      if (!res.ok) return setError(res.error);
      toast.success("Ajuste guardado", "Imprimí otra prueba para controlarlo.");
      router.refresh();
    });
  }

  return (
    <div className="no-print sticky top-0 z-10 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Hoja de prueba</p>
          <p className="text-xs text-ink-subtle">{subtitle}</p>
        </div>
        <Button variant="primary" icon={<Printer className="size-4" />} disabled={canAdjust && changed} onClick={() => printSide("front")}>
          {hasBack ? "Probar frente" : "Imprimir prueba"}
        </Button>
        {hasBack && (
          <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => printSide("back")}>
            Probar dorso
          </Button>
        )}
      </div>
      {canAdjust && (
        <div className="mx-auto flex max-w-4xl flex-wrap items-end gap-3 px-4 pb-3">
          <p className="w-full text-xs text-ink-subtle">
            Imprimí al 100 %, sin «ajustar a la página», sobre una fotocopia del papel. Si todo sale corrido por igual, corregilo acá; si es un solo dato, cambiá su posición en el formato.
          </p>
          <Field label="Correr a la derecha (mm)" className="w-44">
            {(p) => <Input {...p} value={x} onChange={(e) => setX(e.target.value)} className="num text-right" />}
          </Field>
          <Field label="Correr hacia abajo (mm)" className="w-44">
            {(p) => <Input {...p} value={y} onChange={(e) => setY(e.target.value)} className="num text-right" />}
          </Field>
          <Button variant="secondary" loading={pending} disabled={!changed} onClick={save}>
            Guardar ajuste
          </Button>
        </div>
      )}
      {error && (
        <div className="mx-auto max-w-4xl px-4 pb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
    </div>
  );
}
