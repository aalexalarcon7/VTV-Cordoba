import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/server/auth/session";
import { AppError, rpc } from "@/server/rpc";
import { DocumentRender, FALLBACK_LAYOUT, type TemplateLayout } from "@/lib/documents/render";
import { PrintToolbar } from "./print-toolbar";

export const metadata: Metadata = { title: "Imprimir documento" };

type Doc = {
  id: string;
  kind: string;
  kind_name: string;
  full_number: string;
  status: string;
  print_count: number;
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
  const { width_mm, height_mm } = layout.page;

  return (
    <>
      {/* Tamaño de página exacto del formato configurado */}
      <style>{`@page { size: ${width_mm}mm ${height_mm}mm; margin: 0; } @media print { .doc-page { border-radius: 0 !important; box-shadow: none !important; } }`}</style>
      <PrintToolbar
        id={doc.id}
        title={`${doc.kind_name} ${doc.full_number}`}
        subtitle={doc.layout ? `Formato: ${doc.template_name} v${doc.template_version} · ${width_mm} × ${height_mm} mm` : "Sin formato activo: se usa una plantilla de respaldo"}
        printCount={doc.print_count}
        voided={doc.status !== "emitido"}
        canPrint={can(session, "documentos.emitir")}
        canReprint={can(session, "documentos.reimprimir")}
      />
      <div className="flex justify-center px-4 py-10 print:p-0">
        <div className="shadow-[0_2px_10px_rgb(0_0_0/0.12)] print:shadow-none">
          <DocumentRender layout={layout} data={doc.data} fullNumber={doc.full_number} voided={doc.status !== "emitido"} />
        </div>
      </div>
    </>
  );
}
