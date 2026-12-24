"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert, Badge } from "@/components/ui/display";
import { DataTable, type Column } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { displayPlate, formatDate, formatMoney } from "@/lib/format";
import { settlementsAction } from "../actions";

export type Status = "pendiente" | "acreditado" | "rechazado";
export type SettlementRow = {
  id: string;
  business_date: string;
  method: string;
  plan: string | null;
  reference: string | null;
  amount_cents: number;
  expected_on: string | null;
  late: boolean;
  settled_on: string | null;
  settled_by: string | null;
  bank_account: string | null;
  inspection_id: string | null;
  inspection_number: number | null;
  plate: string | null;
  account_id: string | null;
  account: string | null;
};

const COPY: Record<Status, { title: string; confirm: string; done: string }> = {
  acreditado: { title: "Marcar como acreditado", confirm: "Acreditar", done: "acreditado" },
  rechazado: { title: "Marcar como rechazado", confirm: "Rechazar", done: "rechazado" },
  pendiente: { title: "Volver a pendiente", confirm: "Volver a pendiente", done: "vuelto a pendiente" },
};

export function SettlementTable({ rows, status, banks, today, manage }: { rows: SettlementRow[]; status: Status; banks: { id: string; name: string }[]; today: string; manage: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<Status | null>(null);
  const [date, setDate] = useState(today);
  const [bank, setBank] = useState(banks.length === 1 ? banks[0]!.id : "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Solo cuentan las filas visibles: tras actualizar, las que ya no están se ignoran.
  const chosen = rows.filter((r) => selected.has(r.id));
  const sum = chosen.reduce((s, r) => s + r.amount_cents, 0);

  function toggle(ids: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const i of ids) if (on) next.add(i); else next.delete(i);
      return next;
    });
  }

  function open(next: Status) {
    setTarget(next);
    setReason("");
    setError(null);
  }

  function submit() {
    if (!target) return;
    setError(null);
    start(async () => {
      const res = await settlementsAction({
        line_ids: chosen.map((r) => r.id),
        settlement_status: target,
        settled_on: target === "acreditado" ? date : undefined,
        bank_account_id: target === "acreditado" && bank ? bank : undefined,
        reason: target === "acreditado" ? undefined : reason,
      });
      if (!res.ok) return setError(res.error);
      toast.success(`${res.data.count} ${res.data.count === 1 ? `cobro ${COPY[target].done}` : `cobros ${COPY[target].done.replace(/^(\w+)/, "$1s")}`}`, formatMoney(res.data.sum_cents));
      setTarget(null);
      setSelected(new Set());
      router.refresh();
    });
  }

  const columns: Column<SettlementRow>[] = [
    { key: "date", header: "Cobro", cell: (r) => <span className="num text-ink-soft">{formatDate(r.business_date)}</span> },
    {
      key: "detail",
      header: "Detalle",
      cell: (r) => (
        <div className="min-w-0 max-w-[220px] py-1.5">
          <Link href={r.inspection_id ? `/verificaciones/${r.inspection_id}` : `/cuentas-corrientes/${r.account_id}`} className="block truncate text-brand hover:underline">
            {r.inspection_id ? `N° ${r.inspection_number} · ${displayPlate(r.plate)}` : `Cuenta ${r.account ?? "—"}`}
          </Link>
          <p className="truncate text-xs text-ink-subtle">{[r.method, r.plan, r.reference].filter(Boolean).join(" · ")}</p>
        </div>
      ),
    },
    status === "pendiente"
      ? {
          key: "expected",
          header: "Se espera",
          cell: (r) => (r.late ? <Badge tone="warn">Desde el {formatDate(r.expected_on)}</Badge> : <span className="num text-ink-subtle">{formatDate(r.expected_on)}</span>),
          hideBelow: "sm",
        }
      : {
          key: "settled",
          header: status === "acreditado" ? "Acreditado" : "Rechazó",
          cell: (r) => (
            <div>
              {status === "acreditado" && <p className="num">{formatDate(r.settled_on)}</p>}
              <p className="text-xs text-ink-subtle">{[r.bank_account, r.settled_by].filter(Boolean).join(" · ") || "—"}</p>
            </div>
          ),
          hideBelow: "sm",
        },
    { key: "amount", header: "Importe", align: "right", cell: (r) => <span className="num font-medium">{formatMoney(r.amount_cents)}</span> },
  ];
  const box = "size-4 cursor-pointer accent-[var(--color-brand)]";
  if (manage) {
    const all = rows.length > 0 && chosen.length === rows.length;
    columns.unshift({
      key: "select",
      header: <input type="checkbox" className={box} aria-label="Elegir todos los de esta página" checked={all} onChange={(e) => toggle(rows.map((r) => r.id), e.target.checked)} />,
      cell: (r) => <input type="checkbox" className={box} aria-label={`Elegir ${r.inspection_number ? `verificación ${r.inspection_number}` : (r.account ?? "cobro")}`} checked={selected.has(r.id)} onChange={(e) => toggle([r.id], e.target.checked)} />,
    });
  }

  return (
    <>
      {manage && (
        <div className="flex min-h-13 flex-wrap items-center gap-2 border-b border-line-soft px-4 py-2 text-sm">
          <p className="flex-1 text-ink-subtle" aria-live="polite">
            {chosen.length === 0 ? "Elegí los cobros a actualizar" : `${chosen.length} ${chosen.length === 1 ? "elegido" : "elegidos"} · ${formatMoney(sum)}`}
          </p>
          {status === "pendiente" ? (
            <>
              <Button variant="ghost" size="sm" disabled={chosen.length === 0} onClick={() => open("rechazado")}>
                Rechazar
              </Button>
              <Button variant="primary" size="sm" disabled={chosen.length === 0} onClick={() => open("acreditado")}>
                Acreditar
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" disabled={chosen.length === 0} onClick={() => open("pendiente")}>
              Volver a pendiente
            </Button>
          )}
        </div>
      )}
      <DataTable caption="Cobros electrónicos" rows={rows} rowKey={(r) => r.id} columns={columns} />
      {target && (
        <Dialog
          open
          onOpenChange={(o) => !o && setTarget(null)}
          size="sm"
          title={COPY[target].title}
          description={`${chosen.length} ${chosen.length === 1 ? "cobro" : "cobros"} por ${formatMoney(sum)}`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setTarget(null)}>
                Cancelar
              </Button>
              <Button variant="primary" loading={pending} disabled={target !== "acreditado" && reason.trim().length < 5} onClick={submit}>
                {COPY[target].confirm}
              </Button>
            </>
          }
        >
          {target === "acreditado" ? (
            <div className="grid gap-3.5">
              <Field label="Fecha de acreditación" required>
                {(p) => <Input {...p} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />}
              </Field>
              <Field label="Cuenta bancaria">
                {(p) => (
                  <Select {...p} value={bank} onChange={(e) => setBank(e.target.value)}>
                    <option value="">Sin especificar</option>
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
          ) : (
            <Field label="Motivo" required>
              {(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} />}
            </Field>
          )}
          {error && (
            <div className="mt-3">
              <Alert tone="bad">{error}</Alert>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
