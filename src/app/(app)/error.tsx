"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/display";

export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="pt-16">
      <EmptyState
        icon={<TriangleAlert className="size-6" />}
        title="No se pudo cargar la pantalla"
        description={error.digest ? `Código de referencia: ${error.digest}` : "Ocurrió un error inesperado."}
        action={<Button variant="secondary" onClick={() => retry()}>Reintentar</Button>}
      />
    </div>
  );
}
