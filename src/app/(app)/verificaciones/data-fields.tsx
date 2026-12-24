"use client";

import { Field, Input, Select } from "@/components/ui/form";

/** Campos del vehículo, el titular y quien lo trae: los comparten el alta y la corrección. */
export type Vehicle = { brand: string; model: string; year: string; chassis_number: string; engine_number: string; engine_brand: string; body_brand: string; body_type: string; fuel: string };
export type Owner = { doc_type: string; doc_number: string; full_name: string; phone: string; email: string; address: string; city: string; province: string; postal_code: string };
export type Driver = { full_name: string; doc_number: string };

export const emptyVehicle: Vehicle = { brand: "", model: "", year: "", chassis_number: "", engine_number: "", engine_brand: "", body_brand: "", body_type: "", fuel: "" };
export const emptyOwner: Owner = { doc_type: "DNI", doc_number: "", full_name: "", phone: "", email: "", address: "", city: "", province: "", postal_code: "" };

/** Sugerencias para escribir más rápido; se acepta cualquier otro valor. */
const FUELS = ["Nafta", "Diésel", "Nafta / GNC", "GNC", "Híbrido", "Eléctrico"];
const BODY_TYPES = ["Sedán 3 puertas", "Sedán 4 puertas", "Sedán 5 puertas", "Rural 5 puertas", "Pick-up", "Furgón", "Todo terreno", "Motocicleta"];

type Props<T> = { value: T; onChange: (value: T) => void; errors: Record<string, string> };

export function VehicleFields({ value, onChange, errors }: Props<Vehicle>) {
  const setV = (k: keyof Vehicle) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Marca" className="lg:col-span-2" error={errors["vehicle.brand"]}>
          {(p) => <Input {...p} value={value.brand} onChange={setV("brand")} autoComplete="off" />}
        </Field>
        <Field label="Modelo" className="lg:col-span-3" error={errors["vehicle.model"]}>
          {(p) => <Input {...p} value={value.model} onChange={setV("model")} autoComplete="off" />}
        </Field>
        <Field label="Año" error={errors["vehicle.year"]}>
          {(p) => <Input {...p} value={value.year} onChange={setV("year")} inputMode="numeric" maxLength={4} />}
        </Field>
        <Field label="N° de chasis" className="lg:col-span-3" error={errors["vehicle.chassis_number"]}>
          {(p) => <Input {...p} value={value.chassis_number} onChange={setV("chassis_number")} className="font-mono uppercase" autoComplete="off" />}
        </Field>
        <Field label="N° de motor" className="lg:col-span-3" error={errors["vehicle.engine_number"]}>
          {(p) => <Input {...p} value={value.engine_number} onChange={setV("engine_number")} className="font-mono uppercase" autoComplete="off" />}
        </Field>
        <Field label="Combustible" className="lg:col-span-3" error={errors["vehicle.fuel"]}>
          {(p) => <Input {...p} value={value.fuel} onChange={setV("fuel")} list="fuels" autoComplete="off" />}
        </Field>
        <Field label="Tipo de carrocería" className="lg:col-span-3" error={errors["vehicle.body_type"]}>
          {(p) => <Input {...p} value={value.body_type} onChange={setV("body_type")} list="body-types" autoComplete="off" />}
        </Field>
        <Field label="Marca del motor" className="lg:col-span-3" hint="Vacío: la misma del vehículo" error={errors["vehicle.engine_brand"]}>
          {(p) => <Input {...p} value={value.engine_brand} onChange={setV("engine_brand")} autoComplete="off" />}
        </Field>
        <Field label="Marca de la carrocería" className="lg:col-span-3" hint="Vacío: la misma del vehículo" error={errors["vehicle.body_brand"]}>
          {(p) => <Input {...p} value={value.body_brand} onChange={setV("body_brand")} autoComplete="off" />}
        </Field>
      </div>
      <datalist id="fuels">
        {FUELS.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <datalist id="body-types">
        {BODY_TYPES.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </>
  );
}

export function OwnerFields({ value, onChange, errors }: Props<Owner>) {
  const setO = (k: keyof Owner) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
      <Field label="Tipo" error={errors["owner.doc_type"]}>
        {(p) => (
          <Select {...p} value={value.doc_type} onChange={setO("doc_type")}>
            {["DNI", "CUIT", "CUIL", "PASAPORTE", "OTRO"].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Número de documento" required className="lg:col-span-2" error={errors["owner.doc_number"]}>
        {(p) => <Input {...p} value={value.doc_number} onChange={setO("doc_number")} inputMode="numeric" autoComplete="off" />}
      </Field>
      <Field label="Nombre y apellido / razón social" required className="sm:col-span-2 lg:col-span-3" error={errors["owner.full_name"]}>
        {(p) => <Input {...p} value={value.full_name} onChange={setO("full_name")} autoComplete="off" />}
      </Field>
      <Field label="Teléfono" className="lg:col-span-2" hint="Con característica, sin 0 ni 15" error={errors["owner.phone"]}>
        {(p) => <Input {...p} value={value.phone} onChange={setO("phone")} inputMode="tel" autoComplete="off" />}
      </Field>
      <Field label="Correo electrónico" className="lg:col-span-2" error={errors["owner.email"]}>
        {(p) => <Input {...p} value={value.email} onChange={setO("email")} type="email" autoComplete="off" />}
      </Field>
      <Field label="Domicilio" className="sm:col-span-2 lg:col-span-2" error={errors["owner.address"]}>
        {(p) => <Input {...p} value={value.address} onChange={setO("address")} autoComplete="off" />}
      </Field>
      <Field label="Localidad" className="lg:col-span-2" error={errors["owner.city"]}>
        {(p) => <Input {...p} value={value.city} onChange={setO("city")} autoComplete="off" />}
      </Field>
      <Field label="Provincia" className="lg:col-span-2" error={errors["owner.province"]}>
        {(p) => <Input {...p} value={value.province} onChange={setO("province")} autoComplete="off" />}
      </Field>
      <Field label="Código postal" className="lg:col-span-2" error={errors["owner.postal_code"]}>
        {(p) => <Input {...p} value={value.postal_code} onChange={setO("postal_code")} maxLength={10} autoComplete="off" />}
      </Field>
    </div>
  );
}

export function DriverFields({ value, onChange, errors }: Props<Driver | null>) {
  return (
    <div className="mt-3">
      <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-line px-3 py-2.5 text-sm">
        <input
          type="checkbox"
          className="size-4 cursor-pointer accent-[var(--color-brand)]"
          checked={value !== null}
          onChange={(e) => onChange(e.target.checked ? { full_name: "", doc_number: "" } : null)}
        />
        <span className="font-medium text-ink">Lo trae otra persona</span>
      </label>
      {value && (
        <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
          <Field label="Nombre y apellido de quien lo trae" required error={errors["driver.full_name"]}>
            {(p) => <Input {...p} value={value.full_name} onChange={(e) => onChange({ ...value, full_name: e.target.value })} autoComplete="off" />}
          </Field>
          <Field label="Documento de quien lo trae" required error={errors["driver.doc_number"]}>
            {(p) => <Input {...p} value={value.doc_number} onChange={(e) => onChange({ ...value, doc_number: e.target.value })} inputMode="numeric" autoComplete="off" />}
          </Field>
        </div>
      )}
    </div>
  );
}
