"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";

type Result = { ok: true } | { ok: false; error: string };

/** Confirmación con nota, opcional u obligatoria. */
export function ReviewDialog({
  trigger,
  variant = "secondary",
  size = "sm",
  title,
  description,
  noteLabel,
  noteRequired = false,
  confirm,
  success,
  action,
  values,
  noteName = "notes",
}: {
  trigger: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
  title: string;
  description?: ReactNode;
  noteLabel: string;
  noteRequired?: boolean;
  confirm: string;
  success: string;
  action: (input: unknown) => Promise<Result>;
  values: Record<string, unknown>;
  noteName?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    setError(null);
    start(async () => {
      const res = await action({ ...values, [noteName]: note });
      if (!res.ok) return setError(res.error);
      toast.success(success);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => {
          setNote("");
          setError(null);
          setOpen(true);
        }}
      >
        {trigger}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title={title}
        description={description}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} disabled={noteRequired && note.trim().length < 5} onClick={submit}>
              {confirm}
            </Button>
          </>
        }
      >
        <Field label={noteLabel} required={noteRequired}>
          {(p) => <Textarea {...p} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={300} />}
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
