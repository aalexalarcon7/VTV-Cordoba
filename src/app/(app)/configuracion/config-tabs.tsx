"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/format";

const TABS = [
  { href: "/configuracion", label: "Parámetros" },
  { href: "/configuracion/categorias", label: "Categorías" },
  { href: "/configuracion/lineas", label: "Líneas" },
  { href: "/configuracion/defectos", label: "Defectos" },
  { href: "/configuracion/documentos", label: "Documentación" },
  { href: "/configuracion/finanzas", label: "Finanzas" },
];

export function ConfigTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Secciones de configuración" className="-mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-line px-1">
      {TABS.map((t) => {
        const active = t.href === "/configuracion" ? path === t.href : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium",
              active ? "border-brand text-brand-deep" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
