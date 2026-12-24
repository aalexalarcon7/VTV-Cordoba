"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { setPasswordAction, type SetPasswordState } from "./actions";

export function SetPasswordForm({ tipo, token }: { tipo: string; token: string }) {
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(setPasswordAction, undefined);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4" noValidate>
      {state?.error && <Alert tone="bad">{state.error}</Alert>}
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="token" value={token} />
      <Field label="Contraseña nueva" required hint="Al menos 10 caracteres.">
        {(p) => <Input {...p} name="password" type="password" autoComplete="new-password" autoFocus required />}
      </Field>
      <Field label="Repetir contraseña" required>
        {(p) => <Input {...p} name="repeat" type="password" autoComplete="new-password" required />}
      </Field>
      <Button type="submit" variant="primary" size="lg" loading={pending} className="mt-1 w-full">
        Guardar e ingresar
      </Button>
    </form>
  );
}
