import { SectionTabs } from "@/components/shell/section-tabs";

export function ObligationTabs() {
  return (
    <SectionTabs
      label="Secciones de pagos"
      tabs={[
        { href: "/pagos-vencimientos", label: "Pendientes" },
        { href: "/pagos-vencimientos/historial", label: "Historial" },
      ]}
    />
  );
}
