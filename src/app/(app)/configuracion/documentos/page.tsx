import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { can, requireSession } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader } from "@/components/ui/display";
import { formatDate, formatInt } from "@/lib/format";
import type { TemplateLayout } from "@/lib/documents/render";
import { createSeriesAction } from "../actions";
import { EntityDialog, type FieldDef } from "../entity-dialog";
import { NewTemplateButton, RuleToggles, SeriesActiveButton, TemplateActivateButton, TemplatePreview } from "./document-config";

export const metadata: Metadata = { title: "Configuración · Documentación" };

type Series = { id: string; code: string; prefix: string; pad_length: number; range_start: number; range_end: number | null; next_number: number; active: boolean; remaining: number | null; issued: number; created_at: string };
type Template = { id: string; version: number; name: string; status: string; layout: TemplateLayout; created_at: string };
type Kind = { id: string; code: string; name: string; active: boolean; rules: string[]; series: Series[]; templates: Template[] };

const SERIES_FIELDS: FieldDef[] = [
  { name: "code", label: "Código del lote", required: true, hint: "Ej.: 2027-A, o el número de pedido a la imprenta" },
  { name: "prefix", label: "Prefijo", mono: true, hint: "Ej.: OB- (opcional)" },
  { name: "range_start", label: "Número inicial", type: "number", required: true },
  { name: "range_end", label: "Número final", type: "number", hint: "Vacío = sin límite" },
  { name: "pad_length", label: "Dígitos", type: "number", hint: "Se completa con ceros: 6 → 000123" },
  { name: "activate", label: "Usar este lote desde ahora (desactiva el lote activo)", type: "checkbox" },
];

const fmt = (s: Pick<Series, "prefix" | "pad_length">, n: number) => `${s.prefix}${String(n).padStart(s.pad_length, "0")}`;

export default async function DocumentConfigPage() {
  const session = await requireSession();
  const { kinds } = await rpc<{ kinds: Kind[] }>("document_config_get");
  const manage = can(session, "documentos.configurar");

  return (
    <div className="flex flex-col gap-5">
      <Alert tone="info">
        Para que un resultado emita un documento hacen falta tres cosas: un <strong>lote de numeración activo</strong>, la <strong>regla</strong> que lo asocia al resultado y, opcionalmente, un <strong>formato activo</strong>. Si no hay formato, se imprime una plantilla mínima de respaldo.
      </Alert>

      {kinds.map((k) => {
        const activeSeries = k.series.find((s) => s.active);
        const activeTemplate = k.templates.find((t) => t.status === "activa");
        return (
          <Card key={k.id}>
            <CardHeader
              title={k.name}
              description={
                k.rules.length === 0
                  ? "No se emite con ningún resultado."
                  : activeSeries
                    ? `Próximo número: ${fmt(activeSeries, activeSeries.next_number)}`
                    : "Sin lote activo."
              }
              actions={!activeSeries && k.rules.length > 0 ? <Badge tone="bad">Falta lote activo</Badge> : undefined}
            />
            <div className="grid gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_280px]">
              <div className="flex min-w-0 flex-col gap-6">
                <section>
                  <h3 className="mb-2 text-[13px] font-semibold text-ink">Se emite cuando el resultado es</h3>
                  <RuleToggles kindCode={k.code} kindName={k.name} active={k.rules} canEdit={manage} />
                  {manage && !activeSeries && <p className="mt-2 text-xs text-ink-subtle">Cargá un lote antes de asignarlo a un resultado.</p>}
                </section>

                <section>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-ink">Lotes de numeración</h3>
                    {manage && (
                      <EntityDialog
                        title={`Cargar lote · ${k.name}`}
                        description="Un lote es un rango de números (por ejemplo, las obleas recibidas de la imprenta). No puede superponerse con otro del mismo prefijo."
                        trigger={<><Plus className="size-3.5" aria-hidden /> Cargar lote</>}
                        triggerSize="sm"
                        fields={SERIES_FIELDS}
                        initial={{ pad_length: 6, activate: !activeSeries }}
                        hidden={{ kind_code: k.code }}
                        action={createSeriesAction}
                        success="Lote cargado"
                      />
                    )}
                  </div>
                  {k.series.length === 0 ? (
                    <p className="rounded-md border border-dashed border-line-strong px-3 py-4 text-center text-sm text-ink-subtle">Sin lotes cargados.</p>
                  ) : (
                    <ul className="divide-y divide-line-soft rounded-md border border-line">
                      {k.series.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-sm">
                          <span className="min-w-0 flex-1 basis-60">
                            <span className="font-medium text-ink">{s.code}</span>
                            <span className="ml-2 font-mono text-xs text-ink-subtle">
                              {fmt(s, s.range_start)} → {s.range_end ? fmt(s, s.range_end) : "sin límite"}
                            </span>
                          </span>
                          <span className="num text-xs text-ink-subtle">
                            {formatInt(s.issued)} emitidos{s.remaining !== null && ` · ${formatInt(s.remaining)} disponibles`}
                          </span>
                          {s.active ? <Badge tone="ok">Activo</Badge> : s.remaining === 0 ? <Badge tone="muted">Agotado</Badge> : <Badge>Inactivo</Badge>}
                          {manage && s.remaining !== 0 && <SeriesActiveButton id={s.id} active={s.active} />}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-ink">Formatos</h3>
                    {manage && <NewTemplateButton kindCode={k.code} kindName={k.name} base={activeTemplate?.layout ?? k.templates[0]?.layout ?? null} />}
                  </div>
                  {k.templates.length === 0 ? (
                    <p className="rounded-md border border-dashed border-line-strong px-3 py-4 text-center text-sm text-ink-subtle">Sin formatos. Se usa la plantilla mínima de respaldo.</p>
                  ) : (
                    <ul className="divide-y divide-line-soft rounded-md border border-line">
                      {k.templates.map((t) => (
                        <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-sm">
                          <span className="min-w-0 flex-1 basis-60">
                            <span className="font-medium text-ink">{t.name}</span>
                            <span className="ml-2 text-xs text-ink-subtle">
                              v{t.version} · {t.layout.page.width_mm} × {t.layout.page.height_mm} mm · {formatDate(t.created_at)}
                            </span>
                          </span>
                          <Badge tone={t.status === "activa" ? "ok" : t.status === "borrador" ? "warn" : "muted"}>
                            {t.status === "activa" ? "Activo" : t.status === "borrador" ? "Borrador" : "Archivado"}
                          </Badge>
                          {t.layout.page.mode !== "punch" && (
                            <a href={`/documentos/prueba/${t.id}`} target="_blank" rel="noopener" className="text-[13px] font-medium text-brand hover:underline">
                              Hoja de prueba
                            </a>
                          )}
                          {manage && t.status !== "activa" && <TemplateActivateButton id={t.id} />}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <aside>
                <p className="mb-1.5 text-xs font-medium text-ink-subtle">{activeTemplate ? `Formato activo · v${activeTemplate.version}` : "Sin formato activo"}</p>
                {activeTemplate ? (
                  <TemplatePreview layout={activeTemplate.layout} width={260} />
                ) : (
                  <div className="flex aspect-square items-center justify-center rounded border border-dashed border-line-strong text-center text-xs text-ink-subtle">Vista previa no disponible</div>
                )}
                <p className="mt-1.5 text-[11px] text-ink-faint">Datos ficticios de ejemplo.</p>
              </aside>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
