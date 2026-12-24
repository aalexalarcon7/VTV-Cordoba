import { SectionTabs } from "@/components/shell/section-tabs";

const TABS = [
  { href: "/configuracion", label: "Planta y reglas" },
  { href: "/configuracion/categorias", label: "Categorías" },
  { href: "/configuracion/lineas", label: "Líneas" },
  { href: "/configuracion/defectos", label: "Defectos" },
  { href: "/configuracion/documentos", label: "Documentación" },
  { href: "/configuracion/finanzas", label: "Finanzas" },
];

export function ConfigTabs() {
  return <SectionTabs label="Secciones de configuración" tabs={TABS} />;
}
