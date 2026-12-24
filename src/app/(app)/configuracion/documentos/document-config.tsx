"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/format";
import { DocumentRender, type TemplateElement, type TemplateLayout } from "@/lib/documents/render";
import { LAYOUT_PRESETS, SAMPLE_DOCUMENT_DATA } from "@/lib/documents/presets";
import { activateTemplateAction, createTemplateAction, setRuleAction, setSeriesActiveAction } from "../actions";

const RESULTS = [
  { value: "aprobado", label: "Aprobado" },
  { value: "condicional", label: "Condicional" },
  { value: "rechazado", label: "Rechazado" },
] as const;

function useRun() {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, onError?: (e: string) => void, onSuccess?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        if (onError) onError(res.error ?? "Error");
        else toast.error("No se pudo guardar", res.error);
        return;
      }
      toast.success(ok);
      onSuccess?.();
      router.refresh();
    });
  return { pending, run };
}

export function RuleToggles({ kindCode, kindName, active, canEdit }: { kindCode: string; kindName: string; active: string[]; canEdit: boolean }) {
  const { pending, run } = useRun();
  return (
    <fieldset disabled={!canEdit || pending} className="flex flex-wrap gap-2">
      <legend className="sr-only">Resultados que emiten {kindName}</legend>
      {RESULTS.map((r) => {
        const on = active.includes(r.value);
        return (
          <button
            key={r.value}
            type="button"
            aria-pressed={on}
            onClick={() => run(() => setRuleAction({ kind_code: kindCode, result: r.value, enabled: !on }), on ? `${kindName}: ya no se emite con ${r.label}` : `${kindName}: se emite con ${r.label}`)}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              on ? "border-brand bg-brand-soft text-brand-deep" : "border-line-strong bg-surface text-ink-muted hover:border-ink-faint",
            )}
          >
            {on && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
            {r.label}
          </button>
        );
      })}
    </fieldset>
  );
}

export function SeriesActiveButton({ id, active }: { id: string; active: boolean }) {
  const { pending, run } = useRun();
  return (
    <Button variant="ghost" size="sm" loading={pending} onClick={() => run(() => setSeriesActiveAction({ id, active: !active }), active ? "Lote desactivado" : "Lote activado")}>
      {active ? "Desactivar" : "Activar"}
    </Button>
  );
}

export function TemplateActivateButton({ id }: { id: string }) {
  const { pending, run } = useRun();
  return (
    <Button variant="ghost" size="sm" loading={pending} onClick={() => run(() => activateTemplateAction({ id }), "Formato activado")}>
      Activar
    </Button>
  );
}

/** Vista previa a escala con datos ficticios. */
export function TemplatePreview({ layout, width = 240, side }: { layout: TemplateLayout; width?: number; side?: "front" | "back" }) {
  const pxPerMm = 96 / 25.4;
  const scale = width / (layout.page.width_mm * pxPerMm);
  return (
    <div className="overflow-hidden rounded border border-line bg-canvas p-2" style={{ width: width + 18 }}>
      <div style={{ width, height: layout.page.height_mm * pxPerMm * scale }}>
        <div className="origin-top-left shadow-[0_1px_4px_rgb(0_0_0/0.12)]" style={{ transform: `scale(${scale})`, width: `${layout.page.width_mm}mm` }}>
          <DocumentRender layout={layout} data={SAMPLE_DOCUMENT_DATA} fullNumber="EJ-000001" side={side} />
        </div>
      </div>
    </div>
  );
}

const elementName = (el: TemplateElement) => el.name ?? (el.type === "field" ? (el.label ?? el.path) : el.type === "text" ? el.text : { number: "Número", list: "Lista", box: "Línea", photo: "Foto" }[el.type]);

/** Mueve cada dato en milímetros sin tocar el JSON. */
function PositionEditor({ layout, onChange }: { layout: TemplateLayout; onChange: (next: TemplateLayout) => void }) {
  const sides = [
    { key: "elements" as const, label: "Frente", list: layout.elements },
    { key: "back" as const, label: "Dorso", list: layout.back ?? [] },
  ];
  if (sides.every((s) => s.list.every((el) => el.guide))) return null;
  const columns = [
    { key: "x", label: "Izquierda" },
    { key: "y", label: "Arriba" },
    { key: "w", label: "Ancho" },
    { key: "size", label: "Letra" },
  ] as const;

  return (
    <div className="max-h-80 overflow-y-auto rounded-md border border-line">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-canvas text-xs text-ink-subtle">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Dato</th>
            {columns.map((c) => (
              <th key={c.key} className="px-1 py-1.5 text-right font-medium">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        {sides.map((s) => (
          <tbody key={s.key} className="divide-y divide-line-soft">
            {layout.back?.length ? (
              <tr>
                <th colSpan={5} className="px-2 pb-1 pt-2.5 text-left text-xs font-semibold text-ink">
                  {s.label}
                </th>
              </tr>
            ) : null}
            {s.list.map(
              (el, i) =>
                !el.guide && (
                  <tr key={i}>
                    <td className="max-w-40 truncate px-2 py-1">{elementName(el)}</td>
                    {columns.map((c) => {
                      const value = (el as Record<string, unknown>)[c.key];
                      return (
                        <td key={c.key} className="px-1 py-1 text-right">
                          {typeof value === "number" && (
                            <input
                              type="number"
                              step={0.5}
                              defaultValue={value}
                              aria-label={`${elementName(el)}: ${c.label.toLowerCase()}`}
                              className="num h-7 w-14 rounded border border-line-strong bg-surface px-1 text-right"
                              onChange={(e) => {
                                const n = e.target.valueAsNumber;
                                if (!Number.isNaN(n)) onChange({ ...layout, [s.key]: s.list.map((x, j) => (j === i ? { ...x, [c.key]: n } : x)) });
                              }}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ),
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export function NewTemplateButton({ kindCode, kindName, base }: { kindCode: string; kindName: string; base: TemplateLayout | null }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const initial = JSON.stringify(base ?? (LAYOUT_PRESETS.find((x) => x.kind === kindCode) ?? LAYOUT_PRESETS[0]!).layout, null, 2);
  const [name, setName] = useState("");
  const [text, setText] = useState(initial);
  const [preset, setPreset] = useState("");
  const [activate, setActivate] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo((): { layout: TemplateLayout | null; problem: string | null } => {
    try {
      const value = JSON.parse(text) as TemplateLayout;
      if (!value?.page?.width_mm || !value?.page?.height_mm || !Array.isArray(value.elements)) {
        return { layout: null, problem: "Falta page.width_mm, page.height_mm o la lista elements." };
      }
      return { layout: value, problem: null };
    } catch {
      return { layout: null, problem: "El JSON no es válido." };
    }
  }, [text]);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={<FilePlus2 className="size-3.5" />}
        onClick={() => {
          setText(initial);
          setName("");
          setError(null);
          setOpen(true);
        }}
      >
        Nueva versión
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="lg"
        title={`Nueva versión de formato · ${kindName}`}
        description="Medidas en milímetros. Las versiones no se editan: cada cambio crea una nueva y los documentos ya emitidos conservan la suya."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={pending}
              disabled={!parsed.layout}
              onClick={() => {
                setError(null);
                run(
                  () => createTemplateAction({ kind_code: kindCode, name, layout: parsed.layout, activate }),
                  activate ? "Formato creado y activado" : "Formato guardado como borrador",
                  setError,
                  () => setOpen(false),
                );
              }}
            >
              Guardar versión
            </Button>
          </>
        }
      >
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_258px]">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre" required>
                {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Oblea 2027" />}
              </Field>
              <Field label="Partir de un formato base">
                {(p) => (
                  <Select {...p} defaultValue="" onChange={(e) => { const found = LAYOUT_PRESETS.find((x) => x.key === e.target.value); if (found) { setText(JSON.stringify(found.layout, null, 2)); setPreset(found.key); } }}>
                    <option value="">{base ? "Versión actual" : "Elegir…"}</option>
                    {LAYOUT_PRESETS.filter((x) => x.kind === kindCode).map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            {parsed.layout && <PositionEditor key={preset} layout={parsed.layout} onChange={(next) => setText(JSON.stringify(next, null, 2))} />}
            <details>
              <summary className="cursor-pointer text-[13px] font-medium text-ink-soft">Edición avanzada (JSON)</summary>
              <Textarea aria-label="Formato (JSON)" value={text} onChange={(e) => setText(e.target.value)} rows={14} spellCheck={false} className="mt-2 font-mono text-[12px] leading-relaxed" />
            </details>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={activate} onChange={(e) => setActivate(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
              Activar al guardar (los próximos documentos usan esta versión)
            </label>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-subtle">Vista previa con datos ficticios</p>
            {parsed.layout ? <div className="flex flex-col gap-2"><TemplatePreview layout={parsed.layout} />{parsed.layout.back?.length ? <TemplatePreview layout={parsed.layout} side="back" /> : null}</div> : <Alert tone="warn">{parsed.problem}</Alert>}
          </div>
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
