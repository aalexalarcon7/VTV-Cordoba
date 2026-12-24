"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { formatMoney, parseMoneyToCents } from "@/lib/format";
import type { Catalog } from "../verificaciones/types";
import { accountPaymentAction, annulAccountPaymentAction } from "./actions";

type Method = Catalog["payment_methods"][number];

export function AccountPaymentButton({ accountId, accountName, balanceCents, methods }: { accountId: string; accountName: string; balanceCents: number; methods: Method[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [amount, setAmount] = useState("");
  const [methodId, setMethodId] = useState("");
  const [planId, setPlanId] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [allowCredit, setAllowCredit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const method = methods.find((m) => m.id === methodId);
  const plan = method?.plans.find((p) => p.id === planId);
  const cents = parseMoneyToCents(amount) ?? 0;
  const surcharge = plan?.surcharge_bps ? Math.round((cents * plan.surcharge_bps) / 10000) : 0;
  const debt = Math.max(0, balanceCents);
  const excess = cents - debt;

  function openDialog() {
    // Una clave por apertura: un doble clic o un reintento no duplica el pago.
    setKey(crypto.randomUUID());
    setAmount("");
    setMethodId("");
    setPlanId("");
    setReference("");
    setNotes("");
    setAllowCredit(false);
    setError(null);
    setOpen(true);
  }

  function submit() {
    if (cents <= 0) return setError("Ingresá un importe válido.");
    if (!method) return setError("Elegí el medio de pago.");
    if (method.plans.length > 0 && !planId) return setError(`Elegí la modalidad de ${method.name}.`);
    if (excess > 0 && !allowCredit) return setError("El importe supera la deuda. Marcá la casilla si querés dejar saldo a favor.");
    setError(null);
    start(async () => {
      const res = await accountPaymentAction({
        account_id: accountId,
        idempotency_key: key,
        method_id: methodId,
        plan_id: planId,
        amount_cents: cents,
        reference,
        notes,
        allow_credit: allowCredit,
      });
      if (!res.ok) return setError(res.error);
      toast.success(`Pago N° ${res.data.number} registrado`, method.affects_physical_cash ? "Ingresó a la caja principal." : undefined);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" icon={<Banknote className="size-4" />} onClick={openDialog}>
        Registrar pago
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Registrar pago"
        description={`${accountName} · ${balanceCents < 0 ? `saldo a favor ${formatMoney(-balanceCents)}` : `deuda actual ${formatMoney(balanceCents)}`}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} onClick={submit}>
              Registrar pago
            </Button>
          </>
        }
      >
        <form
          className="grid gap-3.5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pending) submit();
          }}
        >
          <Field label="Importe" required>
            {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoComplete="off" className="num text-right" />}
          </Field>
          <div className="flex items-end">
            {debt > 0 && (
              <Button variant="secondary" onClick={() => setAmount((debt / 100).toFixed(2).replace(".", ","))}>
                Toda la deuda
              </Button>
            )}
          </div>
          <Field label="Medio de pago" required hint={method?.affects_physical_cash ? "Entra a la caja de hoy" : undefined}>
            {(p) => (
              <Select
                {...p}
                value={methodId}
                onChange={(e) => {
                  const next = methods.find((m) => m.id === e.target.value);
                  setMethodId(e.target.value);
                  setPlanId(next?.plans.length === 1 ? next.plans[0]!.id : "");
                }}
              >
                <option value="">Elegir…</option>
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {method && method.plans.length > 0 && (
            <Field label="Modalidad" required hint={surcharge > 0 ? `Se cobra ${formatMoney(cents + surcharge)} con recargo` : undefined}>
              {(p) => (
                <Select {...p} value={planId} onChange={(e) => setPlanId(e.target.value)}>
                  <option value="">Elegir…</option>
                  {method.plans.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label="Referencia" required={method?.requires_reference} hint="N° de operación o de recibo">
            {(p) => <Input {...p} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} autoComplete="off" />}
          </Field>
          <Field label="Detalle" className="sm:col-span-2">
            {(p) => <Input {...p} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} autoComplete="off" />}
          </Field>
          {excess > 0 && (
            <label className="flex cursor-pointer items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="size-4 cursor-pointer accent-[var(--color-brand)]" checked={allowCredit} onChange={(e) => setAllowCredit(e.target.checked)} />
              Supera la deuda: dejar {formatMoney(excess - Math.min(0, balanceCents))} a favor del cliente
            </label>
          )}
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
        {error && (
          <div className="mt-3">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}

export function AnnulAccountPaymentButton({ id, number, amountCents }: { id: string; number: number; amountCents: number }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    setError(null);
    start(async () => {
      const res = await annulAccountPaymentAction({ id, reason });
      if (!res.ok) return setError(res.error);
      toast.success(`Pago N° ${number} anulado`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setReason("");
          setError(null);
          setOpen(true);
        }}
      >
        Anular
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={`Anular pago N° ${number}`}
        description={`La deuda vuelve a subir ${formatMoney(amountCents)}. Si fue en efectivo, sale de la caja de hoy. Queda auditado.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={pending} onClick={submit}>
              Anular pago
            </Button>
          </>
        }
      >
        <Textarea aria-label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} autoFocus placeholder="Motivo" />
        {error && (
          <div className="mt-3">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}
