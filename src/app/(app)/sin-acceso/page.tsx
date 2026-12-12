import type { Metadata } from "next";
import { ShieldOff } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/display";

export const metadata: Metadata = { title: "Sin acceso" };

export default function NoAccessPage() {
  return (
    <div className="pt-16">
      <EmptyState
        icon={<ShieldOff className="size-6" />}
        title="No tenés acceso a esta sección"
        description="Tu rol no incluye este permiso. Si lo necesitás, pedíselo al jefe de planta."
        action={<ButtonLink href="/" variant="secondary">Volver al panel</ButtonLink>}
      />
    </div>
  );
}
