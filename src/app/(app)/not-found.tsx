import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/display";

export default function NotFound() {
  return (
    <div className="pt-16">
      <EmptyState icon={<SearchX className="size-6" />} title="No encontramos lo que buscás" description="El registro no existe o fue eliminado." action={<ButtonLink href="/" variant="secondary">Volver al panel</ButtonLink>} />
    </div>
  );
}
