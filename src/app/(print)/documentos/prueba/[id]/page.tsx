import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { DocumentRender, type PrintOffset, type TemplateLayout } from "@/lib/documents/render";
import { SAMPLE_DOCUMENT_DATA } from "@/lib/documents/presets";
import { TestToolbar } from "./test-toolbar";

export const metadata: Metadata = { title: "Hoja de prueba" };

type Config = { print_offset: PrintOffset | null; kinds: { templates: { id: string; version: number; name: string; layout: TemplateLayout }[] }[] };

/** Prueba de impresión con datos ficticios: no emite ni gasta numeración. */
export default async function PrintTestPage({ params }: PageProps<"/documentos/prueba/[id]">) {
  const session = await requirePermission("documentos.ver");
  const { id } = await params;
  const config = await rpc<Config>("document_config_get");
  const template = config.kinds.flatMap((k) => k.templates).find((t) => t.id === id);
  if (!template) notFound();
  const { layout } = template;
  const offset = config.print_offset ?? { x: 0, y: 0 };
  const preprinted = layout.page.mode === "preprinted";

  return (
    <>
      <style>{`@page { size: ${layout.page.width_mm}mm ${layout.page.height_mm}mm; margin: 0; }`}</style>
      <TestToolbar
        key={`${offset.x}/${offset.y}`}
        subtitle={`${template.name} v${template.version} · ${layout.page.width_mm} × ${layout.page.height_mm} mm · datos ficticios`}
        hasBack={Boolean(layout.back?.length)}
        offset={offset}
        canAdjust={preprinted && can(session, "documentos.configurar")}
      />
      <div className="flex flex-col items-start gap-8 overflow-x-auto px-4 py-8 print:block print:p-0">
        <div className="doc-front mx-auto print:m-0 shadow-[0_2px_10px_rgb(0_0_0/0.12)] print:shadow-none">
          <DocumentRender layout={layout} data={SAMPLE_DOCUMENT_DATA} fullNumber="PRUEBA" offset={preprinted ? offset : undefined} />
        </div>
        {layout.back?.length ? (
          <div className="doc-back mx-auto print:m-0 shadow-[0_2px_10px_rgb(0_0_0/0.12)] print:shadow-none">
            <DocumentRender layout={layout} data={SAMPLE_DOCUMENT_DATA} fullNumber="PRUEBA" side="back" />
          </div>
        ) : null}
      </div>
    </>
  );
}
