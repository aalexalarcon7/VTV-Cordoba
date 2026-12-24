"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { endEmployeeAction, rehireEmployeeAction, saveEmployeeAction } from "./actions";

export type Employee = {
  id: string;
  full_name: string;
  doc_number: string | null;
  position: string | null;
  phone: string | null;
  hired_on: string | null;
  notes: string | null;
  active: boolean;
  ended_on: string | null;
  end_reason: string | null;
  profile_id: string | null;
  user_name: string | null;
  user_role: string | null;
  user_active: boolean | null;
};
export type FreeUser = { id: string; name: string; role: string };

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
  const submit = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, message: string) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) return setError(res.error);
      toast.success(message);
      setOpen(false);
      router.refresh();
    });
  };
  return { open, setOpen, show, error, pending, submit };
}

function FormDialog({ d, title, description, confirm, size, onConfirm, children }: { d: ReturnType<typeof useDialog>; title: string; description?: ReactNode; confirm: string; size?: "sm"; onConfirm: () => void; children: ReactNode }) {
  return (
    <Dialog
      open={d.open}
      onOpenChange={d.setOpen}
      size={size}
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

const values = (e?: Employee) => ({
  full_name: e?.full_name ?? "",
  doc_number: e?.doc_number ?? "",
  position: e?.position ?? "",
  phone: e?.phone ?? "",
  hired_on: e?.hired_on ?? "",
  profile_id: e?.profile_id ?? "",
  notes: e?.notes ?? "",
});

export function EmployeeButton({ employee, positions, freeUsers }: { employee?: Employee; positions: string[]; freeUsers: FreeUser[] }) {
  const d = useDialog();
  const [form, setForm] = useState(values(employee));
  const bind = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })) });
  const users = employee?.profile_id ? [{ id: employee.profile_id, name: employee.user_name ?? "", role: employee.user_role ?? "Sin rol" }, ...freeUsers] : freeUsers;

  function show() {
    setForm(values(employee));
    d.show();
  }

  return (
    <>
      {employee ? (
        <Button variant="ghost" size="sm" onClick={show}>
          Editar<span className="sr-only"> {employee.full_name}</span>
        </Button>
      ) : (
        <Button variant="primary" icon={<Plus className="size-4" />} onClick={show}>
          Nuevo empleado
        </Button>
      )}
      <FormDialog
        d={d}
        title={employee ? `Editar · ${employee.full_name}` : "Nuevo empleado"}
        confirm={employee ? "Guardar" : "Cargar"}
        onConfirm={() => d.submit(() => saveEmployeeAction({ ...form, id: employee?.id }), employee ? "Ficha actualizada" : "Empleado cargado")}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Nombre y apellido" required className="sm:col-span-2">
            {(p) => <Input {...p} {...bind("full_name")} maxLength={120} autoComplete="off" />}
          </Field>
          <Field label="DNI">{(p) => <Input {...p} {...bind("doc_number")} inputMode="numeric" maxLength={20} autoComplete="off" />}</Field>
          <Field label="Teléfono" hint="Con código de área">
            {(p) => <Input {...p} {...bind("phone")} type="tel" maxLength={30} autoComplete="off" />}
          </Field>
          <Field label="Puesto">
            {(p) => (
              <>
                <Input {...p} {...bind("position")} list={`${p.id}-puestos`} maxLength={80} autoComplete="off" />
                <datalist id={`${p.id}-puestos`}>
                  {positions.map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="Fecha de ingreso">{(p) => <Input {...p} {...bind("hired_on")} type="date" />}</Field>
          <Field label="Usuario del sistema" hint="Solo si entra al sistema con su propia cuenta" className="sm:col-span-2">
            {(p) => (
              <Select {...p} {...bind("profile_id")}>
                <option value="">Sin usuario</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.role}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Notas" className="sm:col-span-2">
            {(p) => <Input {...p} {...bind("notes")} maxLength={500} />}
          </Field>
        </div>
      </FormDialog>
    </>
  );
}

export function EndEmployeeButton({ employee, today }: { employee: Employee; today: string }) {
  const d = useDialog();
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState("");
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setDate(today);
          setReason("");
          d.show();
        }}
      >
        Dar de baja<span className="sr-only"> a {employee.full_name}</span>
      </Button>
      <FormDialog
        d={d}
        size="sm"
        title={`Dar de baja a ${employee.full_name}`}
        description="Su ficha y su historial se conservan."
        confirm="Dar de baja"
        onConfirm={() => d.submit(() => endEmployeeAction({ id: employee.id, ended_on: date, reason }), "Baja registrada")}
      >
        <div className="grid gap-3.5">
          <Field label="Fecha de baja" required>
            {(p) => <Input {...p} type="date" value={date} min={employee.hired_on ?? undefined} max={today} onChange={(e) => setDate(e.target.value)} />}
          </Field>
          <Field label="Motivo">{(p) => <Input {...p} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />}</Field>
          {employee.user_active && <Alert tone="warn">Su usuario va a seguir pudiendo entrar al sistema hasta que el jefe lo desactive en Usuarios.</Alert>}
        </div>
      </FormDialog>
    </>
  );
}

export function RehireButton({ employee, today }: { employee: Employee; today: string }) {
  const d = useDialog();
  const [date, setDate] = useState(today);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          setDate(today);
          d.show();
        }}
      >
        Reingresar<span className="sr-only"> a {employee.full_name}</span>
      </Button>
      <FormDialog
        d={d}
        size="sm"
        title={`Reingresar a ${employee.full_name}`}
        description="Vuelve a la lista de activos con los datos que ya tenía."
        confirm="Reingresar"
        onConfirm={() => d.submit(() => rehireEmployeeAction({ id: employee.id, hired_on: date }), "Reingreso registrado")}
      >
        <Field label="Nueva fecha de ingreso" required>
          {(p) => <Input {...p} type="date" value={date} min={employee.ended_on ?? undefined} onChange={(e) => setDate(e.target.value)} />}
        </Field>
      </FormDialog>
    </>
  );
}
