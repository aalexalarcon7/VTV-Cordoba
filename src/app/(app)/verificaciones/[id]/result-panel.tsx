"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/format";
import { INSPECTION_RESULT, type InspectionResult } from "@/lib/domain/labels";
import { recordResultAction } from "../actions";
import type { Catalog, InspectionDetail } from "../types";

type Defect = { catalog_id?: string; description: string; code?: string };

const RESULT_STYLE: Record<InspectionResult, string> = {
  aprobado: "data-[on=true]:border-ok data-[on=true]:bg-ok-soft data-[on=true]:text-ok data-[on=true]:shadow-[inset_0_0_0_1px_var(--color-ok)]",
  condicional: "data-[on=true]:border-warn data-[on=true]:bg-warn-soft data-[on=true]:text-warn data-[on=true]:shadow-[inset_0_0_0_1px_var(--color-warn)]",
  rechazado: "data-[on=true]:border-bad data-[on=true]:bg-bad-soft data-[on=true]:text-bad data-[on=true]:shadow-[inset_0_0_0_1px_var(--color-bad)]",
};

export function ResultPanel({
  detail,
  defectCatalog,
  parentDefects,
  onDone,
}: {
  detail: InspectionDetail;
  defectCatalog: Catalog["defects"];
  parentDefects: { id: string; description: string; resolved_by_inspection_id: string | null }[];
  onDone?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const insp = detail.inspection;
  const [result, setResult] = useState<InspectionResult | null>(insp.result);
  const [defects, setDefects] = useState<Defect[]>(detail.defects.map((d) => ({ description: d.description })));
  const [resolved, setResolved] = useState<string[]>(parentDefects.filter((d) => d.resolved_by_inspection_id === insp.id).map((d) => d.id));
  const [observations, setObservations] = useState(insp.observations ?? "");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return defectCatalog
      .filter((d) => !defects.some((x) => x.catalog_id === d.id) && (d.code.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)))
      .slice(0, 6);
  }, [query, defectCatalog, defects]);

  // Atajos 1 / 2 / 3 para el resultado (fuera de campos de texto).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const found = (Object.keys(INSPECTION_RESULT) as InspectionResult[]).find((r) => INSPECTION_RESULT[r].key === e.key);
      if (found) setResult(found);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function addFree() {
    const text = query.trim();
    if (text.length < 3) return;
    setDefects((d) => [...d, { description: text }]);
    setQuery("");
  }

  function save() {
    if (!result) return setError("Seleccioná el resultado de la inspección.");
    setError(null);
    start(async () => {
      const res = await recordResultAction({
        id: insp.id,
        result,
        observations,
        defects: result === "aprobado" ? [] : defects.map((d) => ({ catalog_id: d.catalog_id, description: d.catalog_id ? undefined : d.description })),
        resolved_defect_ids: resolved,
      });
      if (!res.ok) return setError(res.error);
      toast.success("Resultado registrado", "La verificación quedó pendiente de cobro.");
      onDone?.();
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div role="radiogroup" aria-label="Resultado de la inspección" className="grid gap-2.5 sm:grid-cols-3">
        {(Object.keys(INSPECTION_RESULT) as InspectionResult[]).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={result === r}
            data-on={result === r}
            onClick={() => setResult(r)}
            className={cn(
              "flex h-[68px] cursor-pointer items-center justify-between rounded-lg border border-line-strong bg-surface px-4 text-left text-[15px] font-semibold text-ink transition-[border-color,background-color,box-shadow] duration-150 hover:border-ink-faint",
              RESULT_STYLE[r],
            )}
          >
            <span className="flex items-center gap-2.5">
              <span className={cn("flex size-5 items-center justify-center rounded-full border-2 border-current", result !== r && "border-line-strong")}>
                {result === r && <Check className="size-3" strokeWidth={3} />}
              </span>
              {INSPECTION_RESULT[r].label}
            </span>
            <span className="kbd">{INSPECTION_RESULT[r].key}</span>
          </button>
        ))}
      </div>

      {parentDefects.length > 0 && (
        <fieldset className="rounded-md border border-line p-3.5">
          <legend className="px-1 text-[13px] font-medium text-ink-soft">Defectos de la verificación de origen</legend>
          <p className="mb-2.5 text-xs text-ink-subtle">Marcá los que fueron corregidos en esta reinspección.</p>
          <ul className="flex flex-col gap-1.5">
            {parentDefects.map((d) => (
              <li key={d.id}>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 cursor-pointer accent-[var(--color-ok)]"
                    checked={resolved.includes(d.id)}
                    onChange={(e) => setResolved((r) => (e.target.checked ? [...r, d.id] : r.filter((x) => x !== d.id)))}
                  />
                  <span className={cn(resolved.includes(d.id) && "text-ink-subtle line-through")}>{d.description}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {result && result !== "aprobado" && (
        <div>
          <label htmlFor="defect-search" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
            Defectos detectados
          </label>
          <div className="relative">
            <input
              id="defect-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (matches[0]) {
                    setDefects((d) => [...d, { catalog_id: matches[0]!.id, description: matches[0]!.description, code: matches[0]!.code }]);
                    setQuery("");
                  } else addFree();
                }
              }}
              placeholder="Buscar por código o descripción · Enter agrega"
              autoComplete="off"
              className="h-9 w-full rounded-md border border-line-strong bg-surface px-3 text-sm placeholder:text-ink-faint hover:border-ink-faint focus:border-brand focus:outline-none focus:ring-[3px] focus:ring-brand/15"
            />
            {query.trim() && (
              <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-md border border-line bg-surface shadow-[var(--shadow-pop)]" role="listbox">
                {matches.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-sm hover:bg-canvas"
                      onClick={() => {
                        setDefects((d) => [...d, { catalog_id: m.id, description: m.description, code: m.code }]);
                        setQuery("");
                      }}
                    >
                      <span className="num w-14 shrink-0 font-mono text-xs text-ink-subtle">{m.code}</span>
                      <span className="min-w-0 flex-1 truncate">{m.description}</span>
                      {m.group_name && <span className="text-xs text-ink-faint">{m.group_name}</span>}
                    </button>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={addFree} className="flex w-full cursor-pointer items-center gap-2 border-t border-line-soft px-3 py-2 text-left text-sm text-brand hover:bg-canvas">
                    <Plus className="size-4" /> Agregar “{query.trim()}” como defecto libre
                  </button>
                </li>
              </ul>
            )}
          </div>
          {defects.length > 0 && (
            <ul className="mt-2.5 flex flex-col gap-1.5">
              {defects.map((d, i) => (
                <li key={`${d.catalog_id ?? d.description}-${i}`} className="flex items-center gap-3 rounded-md border border-line bg-canvas/60 px-3 py-2 text-sm">
                  {d.code && <span className="font-mono text-xs text-ink-subtle">{d.code}</span>}
                  <span className="min-w-0 flex-1">{d.description}</span>
                  <button type="button" onClick={() => setDefects((all) => all.filter((_, j) => j !== i))} className="cursor-pointer rounded p-0.5 text-ink-faint hover:text-bad" aria-label={`Quitar ${d.description}`}>
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div>
        <label htmlFor="observations" className="mb-1.5 block text-[13px] font-medium text-ink-soft">
          Observaciones
        </label>
        <Textarea id="observations" value={observations} onChange={(e) => setObservations(e.target.value)} rows={2} maxLength={1000} />
      </div>

      {error && <Alert tone="bad">{error}</Alert>}
      <div className="flex justify-end gap-2">
        {onDone && (
          <Button variant="ghost" onClick={onDone}>
            Cancelar
          </Button>
        )}
        <Button variant="primary" size="lg" onClick={save} loading={pending} disabled={!result}>
          Registrar resultado
        </Button>
      </div>
    </div>
  );
}
