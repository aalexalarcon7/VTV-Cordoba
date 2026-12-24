"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { parseMoneyToCents } from "@/lib/format";
import { createTariffAction, updateSettingAction, updateUserAction } from "./actions";

function useSubmit() {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, done: () => void) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) return setError(res.error ?? "Error");
      toast.success(ok);
      done();
      router.refresh();
    });
  };
  return { error, pending, run };
}

export function NewTariffButton({ categoryId, categoryName, today }: { categoryId: string; categoryName: string; today: string }) {
  const [open, setOpen] = useState(false);
  const [concept, setConcept] = useState<"inspeccion" | "reinspeccion">("inspeccion");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(today);
  const [notes, setNotes] = useState("");
  const { error, pending, run } = useSubmit();

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Nuevo valor
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={`Nuevo valor · ${categoryName}`}
        description="Las tarifas no se editan: se carga un valor nuevo con fecha de vigencia. Las verificaciones registradas conservan su importe."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={pending}
              onClick={() => {
                const cents = parseMoneyToCents(amount);
                if (cents === null) return;
                run(() => createTariffAction({ category_id: categoryId, concept, amount_cents: cents, valid_from: from, notes: notes || undefined }), "Tarifa registrada", () => setOpen(false));
              }}
            >
              Guardar
            </Button>
          </>
        }
      >
        <div className="grid gap-3.5">
          <Field label="Concepto">
            {(p) => (
              <Select {...p} value={concept} onChange={(e) => setConcept(e.target.value as typeof concept)}>
                <option value="inspeccion">Verificación</option>
                <option value="reinspeccion">Reinspección (si se cobra)</option>
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Importe">
              {(p) => <Input {...p} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className="num text-right" autoFocus />}
            </Field>
            <Field label="Vigente desde">
              {(p) => <Input {...p} type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} />}
            </Field>
          </div>
          <Field label="Nota">
            {(p) => <Input {...p} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej.: resolución, aumento semestral" />}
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

export function EditSettingButton({ settingKey, value, description }: { settingKey: string; value: unknown; description: string | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(JSON.stringify(value, null, 2) ?? "null");
  const [parseError, setParseError] = useState<string | null>(null);
  const { error, pending, run } = useSubmit();

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Editar
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={settingKey}
        description={description ?? undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={pending}
              onClick={() => {
                let parsed: unknown;
                try {
                  parsed = JSON.parse(text);
                } catch {
                  return setParseError("El valor no es JSON válido.");
                }
                setParseError(null);
                run(() => updateSettingAction({ key: settingKey, value: parsed }), "Configuración guardada", () => setOpen(false));
              }}
            >
              Guardar
            </Button>
          </>
        }
      >
        <Textarea aria-label="Valor (JSON)" value={text} onChange={(e) => setText(e.target.value)} rows={6} className="font-mono text-[13px]" spellCheck={false} />
        <p className="mt-1.5 text-xs text-ink-subtle">Editor técnico provisorio. Los formularios específicos por parámetro llegan en la próxima etapa.</p>
        {(parseError || error) && (
          <div className="mt-3">
            <Alert tone="bad">{parseError ?? error}</Alert>
          </div>
        )}
      </Dialog>
    </>
  );
}

export function UserRoleControl({ id, role, active, self }: { id: string; role: string; active: boolean; self: boolean }) {
  const { error, pending, run } = useSubmit();
  if (self) return <span className="text-xs text-ink-subtle">Tu usuario</span>;
  return (
    <div className="flex items-center justify-end gap-2">
      <label className="sr-only" htmlFor={`role-${id}`}>
        Rol
      </label>
      <div className="w-32 shrink-0">
        <Select
          id={`role-${id}`}
          value={role}
          disabled={pending}
          className="h-8 text-[13px]"
          onChange={(e) => run(() => updateUserAction({ id, role_code: e.target.value, active }), "Rol actualizado", () => {})}
        >
          <option value="jefe">Jefe</option>
          <option value="gerente">Gerente</option>
          <option value="trabajador">Trabajador</option>
        </Select>
      </div>
      <Button variant={active ? "ghost" : "secondary"} size="sm" loading={pending} onClick={() => run(() => updateUserAction({ id, role_code: role, active: !active }), active ? "Usuario desactivado" : "Usuario activado", () => {})}>
        {active ? "Desactivar" : "Activar"}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-bad">
          {error}
        </span>
      )}
    </div>
  );
}
