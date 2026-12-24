"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { cn, formatDate, formatMoney, parseMoneyToCents } from "@/lib/format";
import { cashMovementAction, closeCashAction } from "./actions";

const KINDS = [
  { value: "deposito_bancario", label: "Depósito bancario", sign: -1 },
  { value: "entrega_jefe", label: "Entrega de efectivo al jefe", sign: -1 },
  { value: "transferencia_entre_cajas", label: "Envío a otra caja", sign: -1 },
  { value: "egreso_extra", label: "Otro egreso", sign: -1 },
  { value: "ingreso_extra", label: "Otro ingreso", sign: 1 },
  { value: "ajuste", label: "Ajuste (responsable)", sign: 0 },
] as const;

export function MovementButton({ boxes, banks, canAdjust }: { boxes: { code: string; name: string }[]; banks: { id: string; name: string }[]; canAdjust: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("deposito_bancario");
  const [box, setBox] = useState(boxes[0]?.code ?? "principal");
  const [target, setTarget] = useState(boxes.find((b) => b.code !== box)?.code ?? "");
  const [amount, setAmount] = useState("");
  const [negative, setNegative] = useState(false);
  const [description, setDescription] = useState("");
  const [bank, setBank] = useState(banks[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sign = KINDS.find((k) => k.value === kind)!.sign;

  function submit() {
    const cents = parseMoneyToCents(amount);
    if (!cents) return setError("Ingresá un importe válido.");
    setError(null);
    start(async () => {
      const res = await cashMovementAction({
        kind,
        box_code: box,
        target_box_code: kind === "transferencia_entre_cajas" ? target : undefined,
        amount_cents: cents,
        negative: kind === "ajuste" ? negative : undefined,
        description,
        bank_account_id: kind === "deposito_bancario" ? bank : undefined,
      });
      if (!res.ok) return setError(res.error);
      toast.success("Movimiento registrado");
      setOpen(false);
      setAmount("");
      setDescription("");
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="secondary" icon={<ArrowLeftRight className="size-4" />} onClick={() => setOpen(true)}>
        Registrar movimiento
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Movimiento de caja"
        description="Los cobros y gastos se registran desde sus módulos. Acá: depósitos, entregas, envíos entre cajas y ajustes."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} onClick={submit}>
              Registrar
            </Button>
          </>
        }
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Tipo" className="sm:col-span-2">
            {(p) => (
              <Select {...p} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                {KINDS.filter((k) => k.value !== "ajuste" || canAdjust).map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Caja">
            {(p) => (
              <Select {...p} value={box} onChange={(e) => setBox(e.target.value)}>
                {boxes.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Importe" hint={sign === -1 ? "Sale de la caja" : sign === 1 ? "Ingresa a la caja" : undefined}>
            {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="num text-right" />}
          </Field>
          {kind === "transferencia_entre_cajas" && (
            <Field label="Caja de destino" className="sm:col-span-2">
              {(p) => (
                <Select {...p} value={target} onChange={(e) => setTarget(e.target.value)}>
                  {boxes.filter((b) => b.code !== box).map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {kind === "deposito_bancario" && (
            <Field label="Cuenta bancaria" className="sm:col-span-2">
              {(p) => (
                <Select {...p} value={bank} onChange={(e) => setBank(e.target.value)}>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {kind === "ajuste" && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={negative} onChange={(e) => setNegative(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
              El ajuste resta efectivo (faltante)
            </label>
          )}
          <Field label="Descripción" className="sm:col-span-2">
            {(p) => <Input {...p} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />}
          </Field>
        </div>
        {error && (
          <div className="mt-3">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}

export function CloseCashButton({ boxCode, boxName, expectedCents, date }: { boxCode: string; boxName: string; expectedCents: number; date: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const countedCents = parseMoneyToCents(counted);
  const diff = countedCents === null ? null : countedCents - expectedCents;

  return (
    <>
      <Button variant="secondary" size="sm" icon={<Lock className="size-3.5" />} onClick={() => setOpen(true)}>
        Cerrar caja
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={`Cierre · ${boxName} · ${formatDate(date)}`}
        description="El saldo contado pasa como apertura de la próxima jornada. Después del cierre no se registran más movimientos en el día."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={pending}
              disabled={countedCents === null}
              onClick={() =>
                start(async () => {
                  const res = await closeCashAction({ box_code: boxCode, date, counted_cents: countedCents, notes: notes || undefined });
                  if (!res.ok) return setError(res.error);
                  toast.success(`${boxName} cerrada`, res.data.difference_cents === 0 ? "Sin diferencias." : `Diferencia: ${formatMoney(res.data.difference_cents)}`);
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              Confirmar cierre
            </Button>
          </>
        }
      >
        <dl className="mb-4 flex justify-between rounded-md bg-canvas px-3 py-2.5 text-sm">
          <dt className="text-ink-subtle">Saldo esperado</dt>
          <dd className="num font-semibold">{formatMoney(expectedCents)}</dd>
        </dl>
        <Field label="Efectivo contado">
          {(p) => <Input {...p} value={counted} onChange={(e) => setCounted(e.target.value)} inputMode="decimal" className="num text-right" autoFocus />}
        </Field>
        {diff !== null && (
          <p className={cn("num mt-2 text-sm font-medium", diff === 0 ? "text-ok" : "text-bad")}>
            {diff === 0 ? "Sin diferencia" : `${diff > 0 ? "Sobrante" : "Faltante"} de ${formatMoney(Math.abs(diff))}`}
          </p>
        )}
        <Field label="Observaciones" className="mt-3">
          {(p) => <Input {...p} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        {error && (
          <div className="mt-3">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}
