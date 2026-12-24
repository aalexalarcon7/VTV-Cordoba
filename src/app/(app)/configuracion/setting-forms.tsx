"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/display";
import { Field, Input, Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { saveSettingAction } from "./actions";

type Common = { pending: boolean; canEdit: boolean };

/** Formulario de un parámetro: se guarda solo, sin afectar a los demás. */
function SettingForm<T>({
  settingKey,
  title,
  saved,
  toValue = (draft) => draft,
  pending,
  canEdit,
  children,
}: Common & {
  settingKey: string;
  title: string;
  saved: T;
  toValue?: (draft: T) => unknown;
  children: (draft: T, set: (draft: T) => void) => ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  // Un dato pendiente se puede confirmar aunque ya muestre el valor correcto.
  const showSave = canEdit && (dirty || pending);

  return (
    <form
      className="px-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!showSave) return;
        setError(null);
        start(async () => {
          const res = await saveSettingAction({ key: settingKey, value: toValue(draft) });
          if (!res.ok) return setError(res.error);
          toast.success(`${title}: guardado`);
          router.refresh();
        });
      }}
    >
      <div className="mb-3 flex min-h-[22px] flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium text-ink">{title}</h3>
        {pending && <Badge tone="warn">Falta definir</Badge>}
      </div>
      <fieldset disabled={!canEdit || saving} className="min-w-0">
        {children(draft, setDraft)}
      </fieldset>
      {error && (
        <div className="mt-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {showSave && (
        <div className="mt-3 flex justify-end gap-2">
          {dirty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft(saved);
                setError(null);
              }}
            >
              Descartar
            </Button>
          )}
          <Button type="submit" variant="primary" size="sm" loading={saving}>
            Guardar
          </Button>
        </div>
      )}
    </form>
  );
}

export type Plant = { nombre?: string | null; direccion?: string | null; cuit?: string | null; telefono?: string | null } | null;

export function PlantForm({ value, ...common }: Common & { value: Plant }) {
  const saved = { nombre: value?.nombre ?? "", direccion: value?.direccion ?? "", cuit: value?.cuit ?? "", telefono: value?.telefono ?? "" };
  return (
    <SettingForm key={JSON.stringify(saved)} settingKey="planta.datos" title="Datos de la planta" saved={saved} {...common}>
      {(d, set) => (
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Nombre o razón social" className="sm:col-span-2">
            {(p) => <Input {...p} value={d.nombre} maxLength={160} onChange={(e) => set({ ...d, nombre: e.target.value })} />}
          </Field>
          <Field label="Domicilio" className="sm:col-span-2">
            {(p) => <Input {...p} value={d.direccion} maxLength={160} onChange={(e) => set({ ...d, direccion: e.target.value })} />}
          </Field>
          <Field label="CUIT">
            {(p) => <Input {...p} value={d.cuit} inputMode="numeric" maxLength={20} placeholder="00-00000000-0" className="num" onChange={(e) => set({ ...d, cuit: e.target.value })} />}
          </Field>
          <Field label="Teléfono" hint="Opcional">
            {(p) => <Input {...p} value={d.telefono} inputMode="tel" maxLength={160} onChange={(e) => set({ ...d, telefono: e.target.value })} />}
          </Field>
        </div>
      )}
    </SettingForm>
  );
}

export type ReinspectionRule = { plazo_dias?: number | null; cobra?: boolean | null } | null;

export function ReinspectionForm({ result, value, ...common }: Common & { result: "condicional" | "rechazado"; value: ReinspectionRule }) {
  const saved = { plazo: value?.plazo_dias == null ? "" : String(value.plazo_dias), cobra: value?.cobra == null ? "" : value.cobra ? "si" : "no" };
  return (
    <SettingForm
      key={JSON.stringify(saved)}
      settingKey={`reinspeccion.${result}`}
      title={result === "condicional" ? "Resultado condicional" : "Resultado rechazado"}
      saved={saved}
      toValue={(d) => ({ plazo_dias: d.plazo, cobra: d.cobra === "" ? null : d.cobra === "si" })}
      {...common}
    >
      {(d, set) => (
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Plazo para volver (días)">
            {(p) => <Input {...p} value={d.plazo} inputMode="numeric" maxLength={3} placeholder="Sin definir" className="num" onChange={(e) => set({ ...d, plazo: e.target.value })} />}
          </Field>
          <Field label="¿Se cobra?">
            {(p) => (
              <Select {...p} value={d.cobra} onChange={(e) => set({ ...d, cobra: e.target.value })}>
                <option value="">Sin definir</option>
                <option value="si">Sí, se cobra</option>
                <option value="no">No se cobra</option>
              </Select>
            )}
          </Field>
        </div>
      )}
    </SettingForm>
  );
}

export function NumberSettingForm({ settingKey, title, label, hint, value, ...common }: Common & { settingKey: string; title: string; label: string; hint: string; value: unknown }) {
  const saved = typeof value === "number" ? String(value) : "";
  return (
    <SettingForm key={saved} settingKey={settingKey} title={title} saved={saved} {...common}>
      {(d, set) => (
        <Field label={label} hint={hint}>
          {(p) => <Input {...p} value={d} inputMode="numeric" maxLength={6} placeholder="Sin definir" className="num sm:max-w-40" onChange={(e) => set(e.target.value)} />}
        </Field>
      )}
    </SettingForm>
  );
}
