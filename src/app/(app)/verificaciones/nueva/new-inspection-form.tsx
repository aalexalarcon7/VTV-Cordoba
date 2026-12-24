"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, History, Info, Repeat, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Segmented, Select } from "@/components/ui/form";
import { Alert, Badge, Card, Plate, ResultBadge } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { cn, formatDate, formatMoney, isValidPlate, normalizePlate } from "@/lib/format";
import { createInspectionAction, lookupVehicleAction } from "../actions";
import type { Catalog, VehicleLookup } from "../types";

type Vehicle = { brand: string; model: string; year: string; chassis_number: string; engine_number: string; engine_brand: string; body_brand: string; body_type: string; fuel: string };
type Owner = { doc_type: string; doc_number: string; full_name: string; phone: string; email: string; address: string; city: string; province: string; postal_code: string };
type Driver = { full_name: string; doc_number: string };

const emptyVehicle: Vehicle = { brand: "", model: "", year: "", chassis_number: "", engine_number: "", engine_brand: "", body_brand: "", body_type: "", fuel: "" };
const emptyOwner: Owner = { doc_type: "DNI", doc_number: "", full_name: "", phone: "", email: "", address: "", city: "", province: "", postal_code: "" };

/** Sugerencias para escribir más rápido; se acepta cualquier otro valor. */
const FUELS = ["Nafta", "Diésel", "Nafta / GNC", "GNC", "Híbrido", "Eléctrico"];
const BODY_TYPES = ["Sedán 3 puertas", "Sedán 4 puertas", "Sedán 5 puertas", "Rural 5 puertas", "Pick-up", "Furgón", "Todo terreno", "Motocicleta"];

function Section({ n, title, children, aside }: { n: number; title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <Card>
      <header className="flex items-center gap-3 border-b border-line-soft px-4 py-3">
        <span className="num flex size-6 items-center justify-center rounded-full bg-ink-2 text-[11px] font-semibold text-white">{n}</span>
        <h2 className="flex-1 text-[13px] font-semibold text-ink">{title}</h2>
        {aside}
      </header>
      <div className="p-4">{children}</div>
    </Card>
  );
}

export function NewInspectionForm({ catalog, currentUserId }: { catalog: Catalog; currentUserId: string }) {
  const router = useRouter();
  const toast = useToast();
  const plateRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [plate, setPlate] = useState("");
  const [lookup, setLookup] = useState<VehicleLookup | null>(null);
  const [looking, startLookup] = useTransition();
  const [kind, setKind] = useState<"inicial" | "reinspeccion">("inicial");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle>(emptyVehicle);
  const [owner, setOwner] = useState<Owner>(emptyOwner);
  const [driver, setDriver] = useState<Driver | null>(null);
  const [consent, setConsent] = useState(false);
  const [lineId, setLineId] = useState(catalog.lines[0]?.id ?? "");
  const [inspectorId, setInspectorId] = useState(currentUserId);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, startSubmit] = useTransition();

  const runLookup = useCallback(
    (value: string) => {
      const p = normalizePlate(value);
      if (!isValidPlate(p) || p === lookup?.plate) return;
      startLookup(async () => {
        const res = await lookupVehicleAction(p);
        if (!res.ok) {
          setErrors((e) => ({ ...e, plate: res.fieldErrors?.plate ?? res.error }));
          return;
        }
        const data = res.data;
        setLookup(data);
        setErrors({});
        setDriver(null);
        if (data.found) {
          const v = data.vehicle!;
          setVehicle({ brand: v.brand ?? "", model: v.model ?? "", year: v.year ? String(v.year) : "", chassis_number: v.chassis_number ?? "", engine_number: v.engine_number ?? "", engine_brand: v.engine_brand ?? "", body_brand: v.body_brand ?? "", body_type: v.body_type ?? "", fuel: v.fuel ?? "" });
          if (v.category_id) setCategoryId(v.category_id);
          const o = data.owner;
          if (o) {
            setOwner({ doc_type: o.doc_type, doc_number: o.doc_number, full_name: o.full_name, phone: o.phone ?? "", email: o.email ?? "", address: o.address ?? "", city: o.city ?? "", province: o.province ?? "", postal_code: o.postal_code ?? "" });
            setConsent(o.whatsapp_consent);
          }
          setKind(data.reinspection && !data.reinspection.expired ? "reinspeccion" : "inicial");
        } else {
          setVehicle(emptyVehicle);
          setOwner(emptyOwner);
          setConsent(false);
          setKind("inicial");
        }
      });
    },
    [lookup?.plate],
  );

  const reinsp = lookup?.reinspection && !lookup.reinspection.expired ? lookup.reinspection : null;
  const category = catalog.categories.find((c) => c.id === categoryId) ?? null;
  const amount = kind === "reinspeccion" ? null : (category?.tariff_cents ?? null);
  const blocked = Boolean(lookup?.open_inspection);
  const plateOk = isValidPlate(plate);

  function submit() {
    setFormError(null);
    startSubmit(async () => {
      const res = await createInspectionAction({
        plate,
        kind,
        parent_inspection_id: kind === "reinspeccion" ? reinsp?.parent_id : undefined,
        category_id: categoryId ?? undefined,
        line_id: lineId || undefined,
        inspector_id: inspectorId || undefined,
        whatsapp_consent: owner.phone ? consent : undefined,
        vehicle,
        owner,
        driver: driver ?? undefined,
      });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        setFormError(res.error);
        return;
      }
      toast.success(`Verificación N° ${res.data.number} ingresada`, "Continuá con el resultado de la inspección.");
      router.push(`/verificaciones/${res.data.id}`);
    });
  }

  // Ctrl/Cmd + Enter confirma desde cualquier campo.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && formRef.current?.contains(document.activeElement)) {
        e.preventDefault();
        formRef.current.requestSubmit();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setV = (k: keyof Vehicle) => (e: React.ChangeEvent<HTMLInputElement>) => setVehicle((v) => ({ ...v, [k]: e.target.value }));
  const setO = (k: keyof Owner) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setOwner((o) => ({ ...o, [k]: e.target.value }));

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) submit();
      }}
      className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]"
    >
      <div className="flex min-w-0 flex-col gap-5">
        <Section n={1} title="Dominio">
          <div className="flex flex-col gap-4 md:flex-row md:items-start">
            <div className="w-full md:max-w-[300px]">
              <label htmlFor="plate" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
                Patente <span className="text-bad" aria-hidden>*</span>
              </label>
              <div className="relative">
                <input
                  id="plate"
                  ref={plateRef}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  inputMode="text"
                  maxLength={10}
                  value={plate}
                  aria-invalid={errors.plate ? true : undefined}
                  aria-describedby="plate-help"
                  onChange={(e) => {
                    const v = normalizePlate(e.target.value);
                    setPlate(v);
                    if (lookup && v !== lookup.plate) setLookup(null);
                  }}
                  onBlur={() => runLookup(plate)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      runLookup(plate);
                    }
                  }}
                  placeholder="AB123CD"
                  className="h-14 w-full rounded-md border border-line-strong bg-surface pl-4 pr-12 font-mono text-[26px] font-semibold uppercase tracking-[0.12em] text-ink placeholder:text-ink-faint/50 hover:border-ink-faint focus:border-brand focus:outline-none focus:ring-[3px] focus:ring-brand/15 aria-[invalid=true]:border-bad"
                />
                <button
                  type="button"
                  onClick={() => runLookup(plate)}
                  disabled={!plateOk || looking}
                  className="absolute right-2 top-1/2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-line-soft disabled:opacity-40"
                  aria-label="Buscar dominio"
                >
                  <Search className={cn("size-4", looking && "animate-pulse")} />
                </button>
              </div>
              <p id="plate-help" className={cn("mt-1.5 text-xs", errors.plate ? "font-medium text-bad" : "text-ink-subtle")}>
                {errors.plate ?? (looking ? "Buscando antecedentes…" : "Enter para buscar antecedentes y autocompletar.")}
              </p>
            </div>

            <div className="min-w-0 flex-1" aria-live="polite">
              {!lookup && !looking && (
                <div className="flex h-full min-h-[86px] items-center gap-3 rounded-md border border-dashed border-line-strong px-4 text-sm text-ink-subtle">
                  <History className="size-4 shrink-0" aria-hidden /> Ingresá el dominio para ver el historial del vehículo.
                </div>
              )}
              {lookup && !lookup.found && (
                <div className="flex min-h-[86px] items-center gap-3 rounded-md border border-line bg-canvas px-4 text-sm text-ink-soft">
                  <Info className="size-4 shrink-0 text-info" aria-hidden /> Vehículo sin antecedentes en la planta. Completá sus datos.
                </div>
              )}
              {lookup?.found && (
                <div className="rounded-md border border-line bg-canvas px-4 py-3">
                  <p className="text-sm font-medium text-ink">
                    {[lookup.vehicle?.brand, lookup.vehicle?.model, lookup.vehicle?.year].filter(Boolean).join(" · ") || "Vehículo registrado"}
                  </p>
                  <p className="text-xs text-ink-subtle">Titular: {lookup.owner?.full_name ?? "—"}</p>
                  {lookup.last_inspections && lookup.last_inspections.length > 0 && (
                    <ul className="mt-2.5 flex flex-wrap gap-1.5">
                      {lookup.last_inspections.slice(0, 4).map((i) => (
                        <li key={i.id} className="flex items-center gap-1.5 rounded border border-line bg-surface px-2 py-1 text-xs text-ink-soft">
                          <span className="num">{formatDate(i.business_date)}</span>
                          {i.status === "anulada" ? <Badge tone="muted">Anulada</Badge> : <ResultBadge result={i.result} />}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {lookup?.open_inspection && (
            <div className="mt-4">
              <Alert
                tone="warn"
                title={`Este dominio tiene la verificación N° ${lookup.open_inspection.number} en curso`}
                action={
                  <Link href={`/verificaciones/${lookup.open_inspection.id}`} className="shrink-0 text-sm font-medium text-warn underline-offset-2 hover:underline">
                    Continuarla
                  </Link>
                }
              >
                No se puede ingresar otra hasta finalizarla o anularla.
              </Alert>
            </div>
          )}
          {lookup?.reinspection && (
            <div className="mt-4 rounded-md border border-brand/25 bg-brand-soft/60 p-3.5">
              <div className="flex flex-wrap items-start gap-3">
                <Repeat className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-brand-deep">
                    {lookup.reinspection.expired ? "Plazo de reinspección vencido" : "Reinspección disponible"}
                  </p>
                  <p className="mt-0.5 text-ink-soft">
                    Verificación N° {lookup.reinspection.parent_number} del {formatDate(lookup.reinspection.parent_date)} ·{" "}
                    <span className="capitalize">{lookup.reinspection.parent_result}</span>
                    {lookup.reinspection.deadline && <> · plazo hasta el {formatDate(lookup.reinspection.deadline)}</>}
                    {lookup.reinspection.pending_defects.length > 0 && <> · {lookup.reinspection.pending_defects.length} defecto(s) a revisar</>}
                  </p>
                </div>
                {!lookup.reinspection.expired && (
                  <Segmented
                    name="Tipo de verificación"
                    className="w-full grid-cols-2 sm:w-auto"
                    value={kind}
                    onChange={setKind}
                    options={[
                      { value: "reinspeccion", label: "Reinspección" },
                      { value: "inicial", label: "Verificación nueva" },
                    ]}
                  />
                )}
              </div>
            </div>
          )}
        </Section>

        <Section n={2} title="Categoría y vehículo">
          {kind === "reinspeccion" ? (
            <p className="mb-4 text-sm text-ink-muted">La reinspección conserva la categoría de la verificación de origen; el importe surge de la regla configurada.</p>
          ) : (
            <div className="mb-4">
              <p className="mb-2 text-[13px] font-medium text-ink-soft">
                Categoría <span className="text-bad" aria-hidden>*</span>
              </p>
              <Segmented
                name="Categoría"
                className="grid-cols-2 md:grid-cols-3 2xl:grid-cols-5"
                value={categoryId}
                onChange={setCategoryId}
                options={catalog.categories.map((c) => ({
                  value: c.id,
                  label: c.name,
                  hint: c.tariff_cents !== null ? formatMoney(c.tariff_cents) : "Sin tarifa vigente",
                }))}
              />
              {errors.category_id && <p className="mt-1.5 text-xs font-medium text-bad">{errors.category_id}</p>}
            </div>
          )}
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
            <Field label="Marca" className="lg:col-span-2" error={errors["vehicle.brand"]}>
              {(p) => <Input {...p} value={vehicle.brand} onChange={setV("brand")} autoComplete="off" />}
            </Field>
            <Field label="Modelo" className="lg:col-span-3" error={errors["vehicle.model"]}>
              {(p) => <Input {...p} value={vehicle.model} onChange={setV("model")} autoComplete="off" />}
            </Field>
            <Field label="Año" error={errors["vehicle.year"]}>
              {(p) => <Input {...p} value={vehicle.year} onChange={setV("year")} inputMode="numeric" maxLength={4} />}
            </Field>
            <Field label="N° de chasis" className="lg:col-span-3" error={errors["vehicle.chassis_number"]}>
              {(p) => <Input {...p} value={vehicle.chassis_number} onChange={setV("chassis_number")} className="font-mono uppercase" autoComplete="off" />}
            </Field>
            <Field label="N° de motor" className="lg:col-span-3" error={errors["vehicle.engine_number"]}>
              {(p) => <Input {...p} value={vehicle.engine_number} onChange={setV("engine_number")} className="font-mono uppercase" autoComplete="off" />}
            </Field>
            <Field label="Combustible" className="lg:col-span-3" error={errors["vehicle.fuel"]}>
              {(p) => <Input {...p} value={vehicle.fuel} onChange={setV("fuel")} list="fuels" autoComplete="off" />}
            </Field>
            <Field label="Tipo de carrocería" className="lg:col-span-3" error={errors["vehicle.body_type"]}>
              {(p) => <Input {...p} value={vehicle.body_type} onChange={setV("body_type")} list="body-types" autoComplete="off" />}
            </Field>
            <Field label="Marca del motor" className="lg:col-span-3" hint="Vacío: la misma del vehículo" error={errors["vehicle.engine_brand"]}>
              {(p) => <Input {...p} value={vehicle.engine_brand} onChange={setV("engine_brand")} autoComplete="off" />}
            </Field>
            <Field label="Marca de la carrocería" className="lg:col-span-3" hint="Vacío: la misma del vehículo" error={errors["vehicle.body_brand"]}>
              {(p) => <Input {...p} value={vehicle.body_brand} onChange={setV("body_brand")} autoComplete="off" />}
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
        </Section>

        <Section n={3} title="Titular">
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-6">
            <Field label="Tipo" error={errors["owner.doc_type"]}>
              {(p) => (
                <Select {...p} value={owner.doc_type} onChange={setO("doc_type")}>
                  {["DNI", "CUIT", "CUIL", "PASAPORTE", "OTRO"].map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Número de documento" required className="lg:col-span-2" error={errors["owner.doc_number"]}>
              {(p) => <Input {...p} value={owner.doc_number} onChange={setO("doc_number")} inputMode="numeric" autoComplete="off" />}
            </Field>
            <Field label="Nombre y apellido / razón social" required className="sm:col-span-2 lg:col-span-3" error={errors["owner.full_name"]}>
              {(p) => <Input {...p} value={owner.full_name} onChange={setO("full_name")} autoComplete="off" />}
            </Field>
            <Field label="Teléfono" className="lg:col-span-2" hint="Con característica, sin 0 ni 15" error={errors["owner.phone"]}>
              {(p) => <Input {...p} value={owner.phone} onChange={setO("phone")} inputMode="tel" autoComplete="off" />}
            </Field>
            <Field label="Correo electrónico" className="lg:col-span-2" error={errors["owner.email"]}>
              {(p) => <Input {...p} value={owner.email} onChange={setO("email")} type="email" autoComplete="off" />}
            </Field>
            <Field label="Domicilio" className="sm:col-span-2 lg:col-span-2" error={errors["owner.address"]}>
              {(p) => <Input {...p} value={owner.address} onChange={setO("address")} autoComplete="off" />}
            </Field>
            <Field label="Localidad" className="lg:col-span-2" error={errors["owner.city"]}>
              {(p) => <Input {...p} value={owner.city} onChange={setO("city")} autoComplete="off" />}
            </Field>
            <Field label="Provincia" className="lg:col-span-2" error={errors["owner.province"]}>
              {(p) => <Input {...p} value={owner.province} onChange={setO("province")} autoComplete="off" />}
            </Field>
            <Field label="Código postal" className="lg:col-span-2" error={errors["owner.postal_code"]}>
              {(p) => <Input {...p} value={owner.postal_code} onChange={setO("postal_code")} maxLength={10} autoComplete="off" />}
            </Field>
          </div>
          <label className={cn("mt-4 flex cursor-pointer items-start gap-2.5 rounded-md border border-line px-3 py-2.5 text-sm", !owner.phone && "opacity-60")}>
            <input
              type="checkbox"
              className="mt-0.5 size-4 cursor-pointer accent-[var(--color-brand)]"
              checked={consent && Boolean(owner.phone)}
              disabled={!owner.phone}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              <span className="font-medium text-ink">Acepta recibir avisos de vencimiento por WhatsApp</span>
              <span className="block text-xs text-ink-subtle">Se registra el consentimiento con fecha y usuario. Puede revocarse en cualquier momento.</span>
            </span>
          </label>
          <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-md border border-line px-3 py-2.5 text-sm">
            <input
              type="checkbox"
              className="size-4 cursor-pointer accent-[var(--color-brand)]"
              checked={driver !== null}
              onChange={(e) => setDriver(e.target.checked ? { full_name: "", doc_number: "" } : null)}
            />
            <span className="font-medium text-ink">Lo trae otra persona</span>
          </label>
          {driver && (
            <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
              <Field label="Nombre y apellido de quien lo trae" required error={errors["driver.full_name"]}>
                {(p) => <Input {...p} value={driver.full_name} onChange={(e) => setDriver({ ...driver, full_name: e.target.value })} autoComplete="off" />}
              </Field>
              <Field label="Documento de quien lo trae" required error={errors["driver.doc_number"]}>
                {(p) => <Input {...p} value={driver.doc_number} onChange={(e) => setDriver({ ...driver, doc_number: e.target.value })} inputMode="numeric" autoComplete="off" />}
              </Field>
            </div>
          )}
        </Section>
      </div>

      <aside className="flex flex-col gap-4 xl:sticky xl:top-[76px]">
        <Card>
          <div className="border-b border-line-soft px-4 py-3">
            <h2 className="text-[13px] font-semibold text-ink">Asignación</h2>
          </div>
          <div className="flex flex-col gap-3.5 p-4">
            {catalog.lines.length > 0 && (
              <Field label="Línea de inspección">
                {(p) => (
                  <Select {...p} value={lineId} onChange={(e) => setLineId(e.target.value)}>
                    {catalog.lines.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
            <Field label="Inspector">
              {(p) => (
                <Select {...p} value={inspectorId} onChange={(e) => setInspectorId(e.target.value)}>
                  {catalog.inspectors.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.full_name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-ink-subtle">Resumen</span>
              <Badge tone={kind === "reinspeccion" ? "brand" : "neutral"}>{kind === "reinspeccion" ? "Reinspección" : "Verificación"}</Badge>
            </div>
            <div className="min-h-9">{plateOk ? <Plate plate={plate} size="md" /> : <span className="text-sm text-ink-faint">Sin dominio</span>}</div>
            <dl className="flex flex-col gap-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-subtle">Categoría</dt>
                <dd className="truncate text-right text-ink">{kind === "reinspeccion" ? "Según origen" : (category?.name ?? "—")}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-t border-line-soft pt-2">
                <dt className="text-ink-subtle">A cobrar</dt>
                <dd className="num text-xl font-semibold tracking-[-0.02em] text-ink">
                  {kind === "reinspeccion" ? <span className="text-sm font-normal text-ink-muted">Según regla</span> : formatMoney(amount)}
                </dd>
              </div>
            </dl>
            <p className="text-xs text-ink-subtle">El cobro se registra después de la inspección.</p>
          </div>
          {formError && (
            <div className="px-4 pb-3">
              <Alert tone="bad">{formError}</Alert>
            </div>
          )}
          <div className="border-t border-line-soft bg-canvas/60 p-3">
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={submitting} disabled={blocked || !plateOk} shortcut="Ctrl ↵">
              Ingresar a inspección <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
        </Card>
      </aside>
    </form>
  );
}
