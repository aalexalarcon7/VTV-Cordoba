"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { Banknote, BookOpen, CreditCard, Landmark, Plus, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { cn, formatMoney, parseMoneyToCents } from "@/lib/format";
import { finalizeAction } from "../actions";
import type { Catalog } from "../types";

type Line = { key: number; method_id: string; plan_id: string; amount: string; reference: string; account_id: string };

const ICON = { efectivo: Banknote, transferencia: Landmark, tarjeta: CreditCard, cuenta_corriente: BookOpen, otro: Wallet } as const;
const centsToInput = (c: number) => (c / 100).toLocaleString("es-AR", { maximumFractionDigits: 2, useGrouping: false }).replace(".", ",");

export function PaymentPanel({ inspectionId, amountCents, catalog }: { inspectionId: string; amountCents: number; catalog: Pick<Catalog, "payment_methods" | "customer_accounts"> }) {
  const router = useRouter();
  const toast = useToast();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [lines, setLines] = useState<Line[]>([]);
  const seq = useRef(1);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const methods = catalog.payment_methods;
  const byId = useMemo(() => new Map(methods.map((m) => [m.id, m])), [methods]);

  const parsed = lines.map((l) => {
    const cents = parseMoneyToCents(l.amount) ?? 0;
    const plan = byId.get(l.method_id)?.plans.find((p) => p.id === l.plan_id);
    const surcharge = plan?.surcharge_bps ? Math.round((cents * plan.surcharge_bps) / 10000) : 0;
    return { ...l, cents, surcharge };
  });
  const paid = parsed.reduce((s, l) => s + l.cents, 0);
  const surcharges = parsed.reduce((s, l) => s + l.surcharge, 0);
  const remaining = amountCents - paid;

  function newLine(methodId: string, cents: number): Line {
    const m = byId.get(methodId);
    return { key: seq.current++, method_id: methodId, plan_id: m?.plans.length === 1 ? m.plans[0]!.id : "", amount: centsToInput(cents), reference: "", account_id: "" };
  }

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function validate(): string | null {
    if (amountCents > 0 && lines.length === 0) return "Elegí el medio de pago.";
    for (const l of parsed) {
      const m = byId.get(l.method_id);
      if (!m) return "Elegí el medio de pago en todas las líneas.";
      if (l.cents <= 0) return `Ingresá el importe de ${m.name}.`;
      if (m.plans.length > 0 && !l.plan_id) return `Elegí la modalidad de ${m.name}.`;
      if (m.requires_reference && !l.reference.trim()) return `Ingresá la referencia de ${m.name}.`;
      if (m.kind === "cuenta_corriente" && !l.account_id) return "Elegí la cuenta corriente.";
    }
    if (remaining !== 0) return remaining > 0 ? `Faltan ${formatMoney(remaining)} para completar el cobro.` : `Los pagos superan el importe por ${formatMoney(-remaining)}.`;
    return null;
  }

  function confirm() {
    const problem = validate();
    if (problem) return setError(problem);
    setError(null);
    start(async () => {
      const res = await finalizeAction({
        id: inspectionId,
        idempotency_key: idempotencyKey,
        lines: parsed.map((l) => ({
          method_id: l.method_id,
          plan_id: l.plan_id || undefined,
          customer_account_id: l.account_id || undefined,
          amount_cents: l.cents,
          reference: l.reference || undefined,
        })),
      });
      if (!res.ok) return setError(res.error);
      const docs = res.data.documents.map((d) => `${d.kind_name} ${d.full_number}`).join(" · ");
      toast.success("Verificación finalizada", docs ? `Documentación emitida: ${docs}` : undefined);
      router.refresh();
    });
  }

  if (amountCents === 0) {
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="info">Esta verificación no tiene importe a cobrar según la regla de reinspección configurada.</Alert>
        {error && <Alert tone="bad">{error}</Alert>}
        <div className="flex justify-end">
          <Button variant="primary" size="lg" onClick={confirm} loading={pending}>
            Finalizar y emitir documentación
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-md bg-canvas px-4 py-3">
        <div>
          <p className="text-xs font-medium text-ink-subtle">Importe a cobrar</p>
          <p className="num text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink">{formatMoney(amountCents + surcharges)}</p>
          {surcharges > 0 && <p className="num text-xs text-ink-subtle">Incluye recargo por financiación de {formatMoney(surcharges)}</p>}
        </div>
        {lines.length > 0 && (
          <div className="text-right">
            <p className="text-xs font-medium text-ink-subtle">{remaining >= 0 ? "Restante" : "Excedente"}</p>
            <p className={cn("num text-lg font-semibold", remaining === 0 ? "text-ok" : "text-bad")}>{formatMoney(Math.abs(remaining))}</p>
          </div>
        )}
      </div>

      {lines.length === 0 ? (
        <div>
          <p className="mb-2 text-[13px] font-medium text-ink-soft">Medio de pago</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {methods.map((m) => {
              const Icon = ICON[m.kind] ?? Wallet;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLines([newLine(m.id, amountCents)])}
                  className="flex h-14 cursor-pointer items-center gap-3 rounded-lg border border-line-strong bg-surface px-3.5 text-left text-sm font-medium text-ink transition-[border-color,box-shadow] duration-150 hover:border-brand hover:shadow-[0_0_0_3px_rgb(14_90_115/0.08)]"
                >
                  <Icon className="size-5 text-ink-subtle" strokeWidth={1.8} aria-hidden />
                  {m.name}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-ink-subtle">Para un pago mixto elegí el primer medio y usá “Agregar otro medio”.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {parsed.map((l) => {
            const m = byId.get(l.method_id);
            return (
              <li key={l.key} className="grid gap-2.5 rounded-lg border border-line p-3 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1fr)_auto] sm:items-end">
                <label className="flex flex-col gap-1 text-xs font-medium text-ink-subtle">
                  Medio
                  <Select value={l.method_id} onChange={(e) => update(l.key, { method_id: e.target.value, plan_id: byId.get(e.target.value)?.plans.length === 1 ? byId.get(e.target.value)!.plans[0]!.id : "", account_id: "" })}>
                    {methods.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </Select>
                </label>
                {m && m.plans.length > 0 ? (
                  <label className="flex flex-col gap-1 text-xs font-medium text-ink-subtle">
                    Modalidad
                    <Select value={l.plan_id} onChange={(e) => update(l.key, { plan_id: e.target.value })} aria-invalid={!l.plan_id || undefined}>
                      <option value="">Elegir…</option>
                      {m.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.surcharge_bps ? ` (+${(p.surcharge_bps / 100).toLocaleString("es-AR")}%)` : ""}
                        </option>
                      ))}
                    </Select>
                  </label>
                ) : m?.kind === "cuenta_corriente" ? (
                  <label className="flex flex-col gap-1 text-xs font-medium text-ink-subtle">
                    Cuenta
                    <Select value={l.account_id} onChange={(e) => update(l.key, { account_id: e.target.value })}>
                      <option value="">Elegir…</option>
                      {catalog.customer_accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                ) : (
                  <label className="flex flex-col gap-1 text-xs font-medium text-ink-subtle">
                    Referencia {m?.requires_reference ? "" : "(opcional)"}
                    <Input value={l.reference} onChange={(e) => update(l.key, { reference: e.target.value })} placeholder={m?.kind === "transferencia" ? "N° de operación" : ""} />
                  </label>
                )}
                <label className="flex flex-col gap-1 text-xs font-medium text-ink-subtle">
                  Importe
                  <Input value={l.amount} onChange={(e) => update(l.key, { amount: e.target.value })} inputMode="decimal" className="num text-right font-medium" />
                </label>
                <Button
                  variant="ghost"
                  size="md"
                  onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  aria-label={`Quitar ${m?.name ?? "medio"}`}
                  className="justify-self-end px-2"
                  icon={<Trash2 className="size-4" />}
                />
              </li>
            );
          })}
        </ul>
      )}

      {error && <Alert tone="bad">{error}</Alert>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {lines.length > 0 && lines.length < 4 ? (
          <Button
            variant="quiet"
            icon={<Plus className="size-4" />}
            onClick={() => setLines((ls) => [...ls, newLine(methods.find((m) => !ls.some((l) => l.method_id === m.id))?.id ?? methods[0]!.id, Math.max(0, remaining))])}
          >
            Agregar otro medio
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" size="lg" onClick={confirm} loading={pending} disabled={lines.length === 0}>
          Cobrar y emitir documentación
        </Button>
      </div>
    </div>
  );
}
