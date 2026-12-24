"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { parseMoneyToCents } from "@/lib/format";
import { annulExpenseAction, expenseAction } from "../caja/actions";

type Opt = { id: string; name: string };

export function NewExpenseButton({ categories, methods, boxes, today }: { boxes: { code: string; name: string }[]; categories: Opt[]; methods: (Opt & { physical: boolean })[]; today: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState(methods[0]?.id ?? "");
  const [box, setBox] = useState(boxes[0]?.code ?? "principal");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const physical = methods.find((m) => m.id === method)?.physical ?? false;

  function submit() {
    const cents = parseMoneyToCents(amount);
    if (!cents) return setError("Ingresá un importe válido.");
    setError(null);
    start(async () => {
      const res = await expenseAction({ category_id: category, payment_method_id: method, amount_cents: cents, description, box_code: physical ? box : undefined, business_date: physical ? undefined : date });
      if (!res.ok) return setError(res.error);
      toast.success("Gasto registrado", physical ? `Se descontó de: ${boxes.find((b) => b.code === box)?.name ?? "Caja principal"}.` : undefined);
      setOpen(false);
      setAmount("");
      setDescription("");
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>
        Registrar gasto
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Registrar gasto"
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
          <Field label="Categoría" required>
            {(p) => (
              <Select {...p} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Elegir…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Importe" required>
            {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="num text-right" />}
          </Field>
          <Field label="Medio de pago" hint={physical ? "Sale de la caja de hoy" : undefined}>
            {(p) => (
              <Select {...p} value={method} onChange={(e) => setMethod(e.target.value)}>
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Fecha">
            {(p) => <Input {...p} type="date" value={physical ? today : date} disabled={physical} max={today} onChange={(e) => setDate(e.target.value)} />}
          </Field>
          {physical && boxes.length > 1 && (
            <Field label="Sale de" className="sm:col-span-2">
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
          )}
          <Field label="Descripción" required className="sm:col-span-2">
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

export function AnnulExpenseButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Anular
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={`Anular gasto ${label}`}
        description="Si fue en efectivo se registra el reverso en la caja. Queda auditado."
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
                  const res = await annulExpenseAction({ id, reason });
                  if (!res.ok) return setError(res.error);
                  toast.success("Gasto anulado");
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              Anular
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
