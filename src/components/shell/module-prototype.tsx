import { Check, CircleDashed } from "lucide-react";
import { Card, CardHeader, PageHeader, PrototypeNotice } from "@/components/ui/display";

/** Pantalla honesta para módulos aún no construidos: qué ya existe en la base y qué falta. */
export function ModulePrototype({ title, description, modeled, planned, notice }: { title: string; description: string; modeled: string[]; planned: string[]; notice?: string }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <PrototypeNotice>{notice}</PrototypeNotice>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Ya modelado en la base de datos" description="Tablas, restricciones y permisos creados en las migraciones" />
          <ul className="flex flex-col gap-2.5 p-4">
            {modeled.map((m) => (
              <li key={m} className="flex gap-2.5 text-sm text-ink-soft">
                <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden /> {m}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Próxima etapa" description="Interfaz y reglas pendientes" />
          <ul className="flex flex-col gap-2.5 p-4">
            {planned.map((m) => (
              <li key={m} className="flex gap-2.5 text-sm text-ink-soft">
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-ink-faint" aria-hidden /> {m}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
