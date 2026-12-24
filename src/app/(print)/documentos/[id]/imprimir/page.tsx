import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/server/auth/session";
import { AppError, rpc } from "@/server/rpc";
import { Alert } from "@/components/ui/display";
import { DocumentRender, FALLBACK_LAYOUT, missingFields, punchDate, PunchGuide, type PrintOffset, type TemplateLayout } from "@/lib/documents/render";
import { PrintToolbar } from "./print-toolbar";

export const metadata: Metadata = { title: "Imprimir documento" };

type Doc = {
  id: string;
  kind: string;
  kind_name: string;
  full_number: string;
  status: string;
  print_count: number;
  back_print_count: number;
  outdated: boolean;
  inspection_id: string | null;
  photo: { id: string } | null;
  print_offset: PrintOffset | null;
  data: Record<string, unknown>;
  layout: TemplateLayout | null;
  template_name: string | null;
  template_version: number | null;
};

export default async function PrintPage({ params }: PageProps<"/documentos/[id]/imprimir">) {
  const session = await requirePermission("documentos.ver");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let doc: Doc;
  try {
    doc = await rpc<Doc>("document_get", { id });
  } catch (e) {
    if (e instanceof AppError && e.code === "NO_ENCONTRADO") notFound();
    throw e;
  }
  const layout = doc.layout ?? FALLBACK_LAYOUT;
  const { width_mm, height_mm, mode } = layout.page;
  const voided = doc.status !== "emitido";
  const hasBack = Boolean(layout.back?.length);
  const needsPhoto = Boolean(layout.back?.some((el) => el.type === "photo"));
  const missing = mode === "preprinted" ? missingFields(layout.elements, doc.data) : [];
  const photoUrl = doc.photo ? `/verificaciones/${doc.inspection_id}/foto?v=${doc.photo.id}` : null;
  const render = { layout, data: doc.data, fullNumber: doc.full_number, voided };

  const toolbar = (
    <PrintToolbar
      id={doc.id}
      title={`${doc.kind_name} ${doc.full_number}`}
      subtitle={mode === "punch" ? "No se imprime: se perfora el mes y el año de vencimiento" : doc.layout ? `Formato: ${doc.template_name} v${doc.template_version} · ${width_mm} × ${height_mm} mm` : "Sin formato activo: se usa una plantilla de respaldo"}
      mode={mode ?? "normal"}
      hasBack={hasBack}
      printCount={doc.print_count}
      backPrintCount={doc.back_print_count}
      voided={voided}
      canPrint={can(session, "documentos.emitir")}
      canReprint={can(session, "documentos.reimprimir")}
    />
  );
  if (mode === "punch") {
    const due = punchDate(doc.data);
    return (
      <>
        {toolbar}
        <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-8">
          {voided ? (
            <Alert tone="bad">Esta oblea está anulada: no la entregues.</Alert>
          ) : due ? (
            <p className="text-center text-lg text-ink">
              Perforá el mes <strong>{due.month}</strong> y el año <strong>{due.year}</strong>
            </p>
          ) : (
            <Alert tone="warn">La verificación no tiene fecha de vencimiento. Revisá la vigencia de la categoría en Configuración.</Alert>
          )}
          <PunchGuide data={doc.data} fullNumber={doc.full_number} />
        </div>
      </>
    );
  }

  return (
    <>
      {/* Tamaño de página exacto del formato configurado */}
      <style>{`@page { size: ${width_mm}mm ${height_mm}mm; margin: 0; }`}</style>
      {toolbar}
      {!voided && (doc.outdated || missing.length > 0 || (needsPhoto && !photoUrl) || mode === "preprinted") && (
        <div className="no-print mx-auto flex max-w-4xl flex-col gap-3 px-4 pt-6">
          {doc.outdated && <Alert tone="warn" title="Los datos se corrigieron después de imprimir">Este documento conserva los anteriores. Anulalo y emití el reemplazo en un papel nuevo.</Alert>}
          {mode === "preprinted" && (
            <Alert tone="info">
              Poné en la impresora el papel <strong className="font-mono">N° {doc.full_number}</strong>. Lo gris es el papel y no se imprime.
            </Alert>
          )}
          {missing.length > 0 && <Alert tone="warn" title="Hay datos sin cargar: esos casilleros salen en blanco">{missing.join(", ")}.</Alert>}
          {needsPhoto && !photoUrl && <Alert tone="warn">Falta la foto del vehículo. Cargala desde la verificación antes de imprimir el dorso.</Alert>}
        </div>
      )}
      <div className="flex flex-col items-start gap-8 overflow-x-auto px-4 py-8 print:block print:p-0">
        <figure className="doc-front mx-auto print:m-0">
          {hasBack && <figcaption className="no-print mb-2 text-xs font-medium text-ink-subtle">Frente</figcaption>}
          <div className="shadow-[0_2px_10px_rgb(0_0_0/0.12)] print:shadow-none">
            <DocumentRender {...render} offset={mode === "preprinted" ? (doc.print_offset ?? undefined) : undefined} />
          </div>
        </figure>
        {hasBack && (
          <figure className="doc-back mx-auto print:m-0">
            <figcaption className="no-print mb-2 text-xs font-medium text-ink-subtle">Dorso</figcaption>
            <div className="shadow-[0_2px_10px_rgb(0_0_0/0.12)] print:shadow-none">
              <DocumentRender {...render} side="back" photoUrl={photoUrl} />
            </div>
          </figure>
        )}
      </div>
    </>
  );
}
