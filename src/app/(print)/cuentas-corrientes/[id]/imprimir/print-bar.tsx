"use client";

import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintBar({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="no-print sticky top-0 z-10 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="text-xs text-ink-subtle">{subtitle}</p>
        </div>
        <Button variant="primary" icon={<Printer className="size-4" />} onClick={() => window.print()}>
          Imprimir o guardar PDF
        </Button>
        <Button variant="ghost" icon={<X className="size-4" />} onClick={() => window.close()}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}
