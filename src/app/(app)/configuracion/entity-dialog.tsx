"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/format";

export type FieldDef = {
  name: string;
  label: string;
  type?: "text" | "number" | "money" | "textarea" | "checkbox";
  required?: boolean;
  hint?: string;
  placeholder?: string;
  mono?: boolean;
  span?: 1 | 2;
};

type Result = { ok: true } | { ok: false; error: string };

/** Alta/edición genérica para catálogos simples. La validación real ocurre en el servidor y en la base. */
export function EntityDialog({
  title,
  description,
  trigger,
  triggerVariant = "secondary",
  triggerSize = "md",
  fields,
  initial = {},
  hidden = {},
  action,
  success,
}: {
  title: string;
  description?: ReactNode;
  trigger: ReactNode;
  triggerVariant?: "primary" | "secondary" | "ghost";
  triggerSize?: "sm" | "md";
  fields: FieldDef[];
  initial?: Record<string, unknown>;
  hidden?: Record<string, unknown>;
  action: (values: Record<string, unknown>) => Promise<Result>;
  success: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  // Todo campo arranca con un valor: uno sin tocar llega vacío, no ausente.
  const blankValues = () => ({ ...Object.fromEntries(fields.map((f) => [f.name, f.type === "checkbox" ? false : ""])), ...initial });
  const [values, setValues] = useState<Record<string, unknown>>(blankValues);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function openDialog() {
    setValues(blankValues());
    setError(null);
    setOpen(true);
  }

  function submit() {
    setError(null);
    start(async () => {
      const res = await action({ ...hidden, ...values });
      if (!res.ok) return setError(res.error);
      toast.success(success);
      setOpen(false);
      router.refresh();
    });
  }

  const set = (name: string, v: unknown) => setValues((s) => ({ ...s, [name]: v }));

  return (
    <>
      <Button variant={triggerVariant} size={triggerSize} onClick={openDialog}>
        {trigger}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={description}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} onClick={submit}>
              Guardar
            </Button>
          </>
        }
      >
        <form
          className="grid gap-3.5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {fields.map((f) =>
            f.type === "checkbox" ? (
              <label key={f.name} className="flex cursor-pointer items-center gap-2 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  className="size-4 cursor-pointer accent-[var(--color-brand)]"
                  checked={Boolean(values[f.name])}
                  onChange={(e) => set(f.name, e.target.checked)}
                />
                {f.label}
              </label>
            ) : (
              <Field key={f.name} label={f.label} required={f.required} hint={f.hint} className={cn(f.span === 2 && "sm:col-span-2")}>
                {(p) =>
                  f.type === "textarea" ? (
                    <Textarea {...p} rows={3} value={String(values[f.name] ?? "")} onChange={(e) => set(f.name, e.target.value)} placeholder={f.placeholder} />
                  ) : (
                    <Input
                      {...p}
                      value={String(values[f.name] ?? "")}
                      onChange={(e) => set(f.name, e.target.value)}
                      inputMode={f.type === "number" ? "numeric" : f.type === "money" ? "decimal" : undefined}
                      placeholder={f.placeholder}
                      autoComplete="off"
                      className={cn(f.mono && "font-mono uppercase", f.type === "number" && "num", f.type === "money" && "num text-right")}
                    />
                  )
                }
              </Field>
            ),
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
