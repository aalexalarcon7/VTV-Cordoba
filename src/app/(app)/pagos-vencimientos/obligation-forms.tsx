"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { formatDate, parseMoneyToCents } from "@/lib/format";
import { endSeriesAction, payObligationAction, saveObligationAction, updateSeriesAction } from "./actions";
import { FREQUENCIES } from "./frequency";

type Opt = { id: string; name: string };
type Editable = { id: string; name: string; category_id: string | null; amount_cents: number | null; notes: string | null };

const centsToInput = (cents: number | null) => (cents === null ? "" : (Number(cents) / 100).toLocaleString("es-AR", { useGrouping: false, maximumFractionDigits: 2 }));

function useDialog() {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, message: string, detail?: string) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) return setError(res.error);
      toast.success(message, detail);
      setOpen(false);
      router.refresh();
    });
  };
  const show = () => {
    setError(null);
    setOpen(true);
  };
  return { open, setOpen, show, error, setError, pending, submit };
}

function FormDialog({ d, title, description, confirm, onConfirm, children }: { d: ReturnType<typeof useDialog>; title: string; description?: ReactNode; confirm: string; onConfirm: () => void; children?: ReactNode }) {
  return (
    <Dialog
      open={d.open}
      onOpenChange={d.setOpen}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => d.setOpen(false)}>
            Cancelar
          </Button>
          <Button variant="primary" loading={d.pending} onClick={onConfirm}>
            {confirm}
          </Button>
        </>
      }
    >
      {children}
      {d.error && (
        <div className="mt-3">
          <Alert tone="bad">{d.error}</Alert>
        </div>
      )}
    </Dialog>
  );
}

/** Alta, edición de un vencimiento o edición de la regla que se repite. */
export function ObligationButton({ categories, today, item, series }: { categories: Opt[]; today: string; item?: Editable & { due_on: string; series_id: string | null }; series?: Editable }) {
  const source = item ?? series;
  const d = useDialog();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [every, setEvery] = useState("");
  const [notes, setNotes] = useState("");

  function show() {
    setName(source?.name ?? "");
    setCategory(source?.category_id ?? "");
    setAmount(centsToInput(source?.amount_cents ?? null));
    setDue(item?.due_on ?? "");
    setEvery("");
    setNotes(source?.notes ?? "");
    d.show();
  }

  function submit() {
    const cents = amount.trim() ? parseMoneyToCents(amount) : null;
    if (amount.trim() && !cents) return d.setError("Ingresá un importe válido o dejalo vacío.");
    const values = { id: source?.id, name, category_id: category, amount_cents: cents, notes };
    if (series) return d.submit(() => updateSeriesAction(values), "Repetición actualizada");
    d.submit(() => saveObligationAction({ ...values, due_on: due, every_months: every ? Number(every) : undefined }), item ? "Pago actualizado" : "Pago cargado");
  }

  return (
    <>
      {source ? (
        <Button variant="ghost" size="sm" onClick={show}>
          Editar<span className="sr-only"> {source.name}</span>
        </Button>
      ) : (
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={show}>
          Nuevo pago
        </Button>
      )}
      <FormDialog
        d={d}
        title={series ? `Editar repetición · ${series.name}` : item ? `Editar pago · ${item.name}` : "Nuevo pago a vencer"}
        description={
          series
            ? "Cambia los próximos vencimientos. Los que ya vencieron quedan como están."
            : item?.series_id
              ? "Cambia solo este vencimiento. Para cambiar todos, usá Editar en Pagos que se repiten."
              : undefined
        }
        confirm={source ? "Guardar" : "Cargar"}
        onConfirm={submit}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Nombre" required className="sm:col-span-2">
            {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Alquiler, luz, contador…" />}
          </Field>
          <Field label="Categoría de gasto" required>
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
          <Field label="Importe" hint="Vacío si todavía no lo sabés">
            {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="num text-right" />}
          </Field>
          {!series && (
            <Field label={every ? "Primer vencimiento" : "Vencimiento"} required>
              {(p) => <Input {...p} type="date" value={due} min={every ? `${today.slice(0, 8)}01` : undefined} onChange={(e) => setDue(e.target.value)} />}
            </Field>
          )}
          {!source && (
            <Field label="Se repite">
              {(p) => (
                <Select {...p} value={every} onChange={(e) => setEvery(e.target.value)}>
                  <option value="">No se repite</option>
                  {Object.entries(FREQUENCIES).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label="Notas" className="sm:col-span-2">
            {(p) => <Input {...p} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />}
          </Field>
        </div>
      </FormDialog>
    </>
  );
}

export function PayButton({
  item,
  methods,
  boxes,
  today,
}: {
  item: { id: string; name: string; due_on: string; amount_cents: number | null };
  methods: (Opt & { physical: boolean })[];
  boxes: { code: string; name: string }[];
  today: string;
}) {
  const d = useDialog();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("");
  const [box, setBox] = useState(boxes[0]?.code ?? "principal");
  const [date, setDate] = useState(today);
  const physical = methods.find((m) => m.id === method)?.physical ?? false;

  function submit() {
    const cents = parseMoneyToCents(amount);
    if (!cents) return d.setError("Ingresá un importe válido.");
    if (!method) return d.setError("Elegí el medio de pago.");
    d.submit(
      () => payObligationAction({ id: item.id, amount_cents: cents, payment_method_id: method, box_code: physical ? box : undefined, business_date: physical ? undefined : date }),
      "Pago registrado",
      physical ? `Se descontó de: ${boxes.find((b) => b.code === box)?.name ?? "Caja principal"}.` : "Ya figura en Gastos.",
    );
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          setAmount(centsToInput(item.amount_cents));
          setMethod("");
          setDate(today);
          d.show();
        }}
      >
        Pagar<span className="sr-only"> {item.name}</span>
      </Button>
      <FormDialog d={d} title={`Pagar ${item.name}`} description={`Vence el ${formatDate(item.due_on)}. Al confirmar se registra el gasto.`} confirm="Registrar pago" onConfirm={submit}>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Importe pagado" required hint="Con recargos, si hubo">
            {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="num text-right" />}
          </Field>
          <Field label="Medio de pago" required>
            {(p) => (
              <Select {...p} value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="">Elegir…</option>
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Fecha de pago" hint={physical ? "El efectivo sale de la caja de hoy" : undefined}>
            {(p) => <Input {...p} type="date" value={physical ? today : date} disabled={physical} max={today} onChange={(e) => setDate(e.target.value)} />}
          </Field>
          {physical && boxes.length > 1 && (
            <Field label="Sale de">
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
        </div>
      </FormDialog>
    </>
  );
}

export function EndSeriesButton({ id, name }: { id: string; name: string }) {
  const d = useDialog();
  return (
    <>
      <Button variant="ghost" size="sm" onClick={d.show}>
        Terminar<span className="sr-only"> {name}</span>
      </Button>
      <FormDialog
        d={d}
        title={`Terminar repetición · ${name}`}
        description="No se crean más vencimientos y se cancelan los que todavía no llegaron. Lo vencido sin pagar queda pendiente."
        confirm="Terminar repetición"
        onConfirm={() => d.submit(() => endSeriesAction({ id }), "Repetición terminada")}
      />
    </>
  );
}
