import { SectionTabs } from "@/components/shell/section-tabs";

const TABS = [
  { href: "/caja", label: "Jornada" },
  { href: "/caja/semana", label: "Semana" },
  { href: "/caja/acreditaciones", label: "Acreditaciones" },
  { href: "/caja/entregas", label: "Entregas" },
  { href: "/caja/chica", label: "Caja chica" },
];

export function CashTabs() {
  return <SectionTabs label="Secciones de caja" tabs={TABS} />;
}
