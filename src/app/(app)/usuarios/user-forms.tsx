"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { accessLinkAction, inviteUserAction } from "./actions";

type Link = { path: string; full_name: string; email: string };

function LinkPanel({ link }: { link: Link }) {
  const [copied, setCopied] = useState(false);
  const { origin, hostname } = window.location;
  const url = origin + link.path;
  const local = hostname === "localhost" || hostname === "127.0.0.1";

  return (
    <div className="flex flex-col gap-3">
      <Field label="Enlace de acceso" hint="Sirve una sola vez y vence pronto. Si se vence, generá otro desde la lista.">
        {(p) => (
          <div className="flex gap-2">
            <Input {...p} readOnly value={url} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
            <Button
              variant="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                } catch {
                  document.getElementById(p.id)?.focus();
                }
              }}
            >
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              <span aria-live="polite">{copied ? "Copiado" : "Copiar"}</span>
            </Button>
          </div>
        )}
      </Field>
      <Alert tone="warn">
        Enviáselo solo a {link.full_name}: quien lo abra entra con ese usuario.
        {local && " Por ahora el sistema corre en esta computadora, así que el enlace solo funciona acá."}
      </Alert>
    </div>
  );
}

export function InviteUserButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [link, setLink] = useState<Link | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit() {
    setError(null);
    start(async () => {
      const res = await inviteUserAction({ full_name: name, email, role_code: role });
      if (!res.ok) return setError(res.error);
      setLink(res.data);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          setName("");
          setEmail("");
          setRole("");
          setLink(null);
          setError(null);
          setOpen(true);
        }}
      >
        <UserPlus className="size-4" aria-hidden />
        Nuevo usuario
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={link ? "Usuario creado" : "Nuevo usuario"}
        description={link ? `${link.full_name} tiene que abrir este enlace para elegir su contraseña.` : "Al crearlo vas a recibir un enlace para que la persona elija su contraseña."}
        footer={
          link ? (
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Listo
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button variant="primary" type="submit" form="invite-user" loading={pending}>
                Crear usuario
              </Button>
            </>
          )
        }
      >
        {link ? (
          <LinkPanel link={link} />
        ) : (
          <form
            id="invite-user"
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Field label="Nombre y apellido" required>
              {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" />}
            </Field>
            <Field label="Correo electrónico" required hint="Es el usuario para ingresar.">
              {(p) => <Input {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />}
            </Field>
            <Field label="Rol" required>
              {(p) => (
                <Select {...p} value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="">Elegir…</option>
                  <option value="trabajador">Trabajador</option>
                  <option value="gerente">Gerente</option>
                  <option value="jefe">Jefe</option>
                </Select>
              )}
            </Field>
            {error && <Alert tone="bad">{error}</Alert>}
          </form>
        )}
      </Dialog>
    </>
  );
}

export function AccessLinkButton({ id, name, firstTime }: { id: string; name: string; firstTime: boolean }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<Link | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setLink(null);
          setError(null);
          setOpen(true);
        }}
      >
        Enlace
        <span className="sr-only"> de acceso para {name}</span>
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={`Enlace de acceso · ${name}`}
        description={firstTime ? "Para que elija su contraseña e ingrese por primera vez. Reemplaza al enlace anterior." : "Para que elija una contraseña nueva. La actual sigue sirviendo hasta que lo use."}
        footer={
          link ? (
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Listo
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                loading={pending}
                onClick={() => {
                  setError(null);
                  start(async () => {
                    const res = await accessLinkAction(id);
                    if (!res.ok) return setError(res.error);
                    setLink(res.data);
                  });
                }}
              >
                Generar enlace
              </Button>
            </>
          )
        }
      >
        {link ? <LinkPanel link={link} /> : error ? <Alert tone="bad">{error}</Alert> : <p className="text-sm text-ink-muted">El pedido queda registrado en la auditoría a tu nombre.</p>}
      </Dialog>
    </>
  );
}
