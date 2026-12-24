"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { formatMoney, parseMoneyToCents } from "@/lib/format";
import { paySalaryAction, saveRateAction } from "./actions";
import { CONCEPTS, PAY_PERIODS, monthName, type Concept, type PayPeriod, type SalaryEmployee } from "./salary";

const centsToInput = (cents: number) => (cents / 100).toLocaleString("es-AR", { useGrouping: false, maximumFractionDigits: 2 });

function useDialog() {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const show = () => {
    setError(null);
    setOpen(true);
  };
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
  return { open, setOpen, show, error, setError, pending, submit };
}

function FormDialog({ d, title, description, confirm, onConfirm, children }: { d: ReturnType<typeof useDialog>; title: string; description?: ReactNode; confirm: string; onConfirm: () => void; children: ReactNode }) {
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

export function RateButton({ employee, month }: { employee: SalaryEmployee; month: string }) {
  const d = useDialog();
  const [period, setPeriod] = useState<PayPeriod>("mensual");
  const [amount, setAmount] = useState("");
  const isNew = employee.rate_cents === null;

  function submit() {
    const cents = parseMoneyToCents(amount);
    if (!cents) return d.setError("Ingresá un importe válido.");
    d.submit(() => saveRateAction({ employee_id: employee.id, pay_period: period, amount_cents: cents, month }), "Sueldo guardado");
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setPeriod(employee.pay_period ?? "mensual");
          setAmount(employee.rate_cents === null ? "" : centsToInput(Number(employee.rate_cents)));
          d.show();
        }}
      >
        <span>
          {isNew ? "Cargar" : "Cambiar"}
          <span className="max-sm:sr-only"> sueldo</span>
        </span>
        <span className="sr-only"> de {employee.full_name}</span>
      </Button>
      <FormDialog
        d={d}
        title={`Sueldo de ${employee.full_name}`}
        description={`Vale desde ${monthName(month)} en adelante.${isNew ? "" : " Los meses anteriores no cambian."}`}
        confirm="Guardar"
        onConfirm={submit}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Forma de pago" required>
            {(p) => (
              <Select {...p} value={period} onChange={(e) => setPeriod(e.target.value as PayPeriod)}>
                {Object.entries(PAY_PERIODS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={PAY_PERIODS[period].amount} required hint="Lo que recibe el empleado">
            {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="num text-right" />}
          </Field>
        </div>
      </FormDialog>
    </>
  );
}

export type PayOptions = {
  methods: { id: string; name: string; physical: boolean }[];
  boxes: { code: string; name: string }[];
  categories: { id: string; name: string }[];
  defaultCategory: string | null;
};

export function PaySalaryButton({ employee, month, today, options }: { employee: SalaryEmployee; month: string; today: string; options: PayOptions }) {
  const { methods, boxes, categories, defaultCategory } = options;
  const d = useDialog();
  const [concept, setConcept] = useState<Concept>("sueldo");
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState("");
  const [method, setMethod] = useState("");
  const [box, setBox] = useState(boxes[0]?.code ?? "principal");
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState(defaultCategory ?? "");
  const [notes, setNotes] = useState("");
  const physical = methods.find((m) => m.id === method)?.physical ?? false;
  const rate = Number(employee.rate_cents ?? 0);
  const remaining = employee.remaining_cents === null ? null : Number(employee.remaining_cents);
  const byDay = employee.pay_period === "jornal" && concept === "sueldo";

  /** Propone lo que falta, o una quincena si se paga así. */
  function suggested() {
    if (remaining === null || remaining <= 0) return "";
    return centsToInput(employee.pay_period === "quincenal" ? Math.min(rate, remaining) : remaining);
  }

  function show() {
    setConcept("sueldo");
    setAmount(suggested());
    setDays("");
    setMethod("");
    setDate(today);
    setCategory(defaultCategory ?? "");
    setNotes("");
    d.show();
  }

  const parsedDays = Number(days.replace(",", "."));

  function submit() {
    const cents = parseMoneyToCents(amount);
    if (!cents) return d.setError("Ingresá un importe válido.");
    if (byDay && days && !(parsedDays > 0)) return d.setError("Ingresá los jornales.");
    if (!method) return d.setError("Elegí el medio de pago.");
    d.submit(
      () =>
        paySalaryAction({
          employee_id: employee.id,
          concept,
          month,
          amount_cents: cents,
          days: byDay && days ? parsedDays : undefined,
          category_id: category,
          payment_method_id: method,
          box_code: physical ? box : undefined,
          paid_on: physical ? undefined : date,
          notes,
        }),
      "Pago registrado",
      physical ? `Se descontó de: ${boxes.find((b) => b.code === box)?.name ?? "Caja principal"}.` : "Ya figura en Gastos.",
    );
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={show}>
        Pagar<span className="sr-only"> a {employee.full_name}</span>
      </Button>
      <FormDialog
        d={d}
        title={`Pagar a ${employee.full_name}`}
        description={`Corresponde a ${monthName(month)}.${remaining !== null && remaining > 0 ? ` Falta pagarle ${formatMoney(remaining)}.` : ""}`}
        confirm="Registrar pago"
        onConfirm={submit}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Concepto" required hint={concept === "adelanto" ? "Se descuenta del sueldo de este mes" : undefined}>
            {(p) => (
              <Select
                {...p}
                value={concept}
                onChange={(e) => {
                  const next = e.target.value as Concept;
                  setConcept(next);
                  setAmount(next === "sueldo" ? suggested() : "");
                  setDays("");
                }}
              >
                {Object.entries(CONCEPTS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {byDay && (
            <Field label="Jornales" hint={`${formatMoney(rate)} cada uno`}>
              {(p) => (
                <Input
                  {...p}
                  value={days}
                  inputMode="decimal"
                  className="num text-right"
                  onChange={(e) => {
                    setDays(e.target.value);
                    const n = Number(e.target.value.replace(",", "."));
                    setAmount(n > 0 ? centsToInput(Math.round(n * rate)) : "");
                  }}
                />
              )}
            </Field>
          )}
          <Field label="Importe" required>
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
          <Field label="Notas" hint="Solo se ven en Sueldos" className="sm:col-span-2">
            {(p) => <Input {...p} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />}
          </Field>
        </div>
      </FormDialog>
    </>
  );
}
