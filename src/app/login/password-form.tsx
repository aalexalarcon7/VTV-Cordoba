"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { loginAction, type LoginState } from "./actions";

export function PasswordLoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, undefined);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4" noValidate>
      {state?.error && <Alert tone="bad">{state.error}</Alert>}
      <Field label="Correo electrónico" required>
        {(p) => <Input {...p} name="email" type="email" autoComplete="username" autoFocus required />}
      </Field>
      <Field label="Contraseña" required>
        {(p) => <Input {...p} name="password" type="password" autoComplete="current-password" required />}
      </Field>
      <Button type="submit" variant="primary" size="lg" loading={pending} className="mt-1 w-full">
        Ingresar
      </Button>
    </form>
  );
}
