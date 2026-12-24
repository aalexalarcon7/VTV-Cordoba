import type { Metadata } from "next";
import Link from "next/link";
import { can, requirePermission } from "@/server/auth/session";
import { rpc } from "@/server/rpc";
import { Alert, Badge, Card, CardHeader } from "@/components/ui/display";
import { NumberSettingForm, PlantForm, ReinspectionForm, type Plant, type ReinspectionRule } from "./setting-forms";

export const metadata: Metadata = { title: "Configuración · Planta y reglas" };

type Setting = { key: string; value: unknown; is_pending: boolean };
type Catalog = { categories: { name: string; reinspection_tariff_cents: number | null }[] };

const PENDING_LABEL: Record<string, string> = {
  "planta.datos": "datos de la planta",
  "reinspeccion.condicional": "reinspección de condicionales",
  "reinspeccion.rechazado": "reinspección de rechazados",
  "cuentas.plazo_pago_dias": "plazo de pago de las cuentas corrientes",
  "comunicaciones.proveedor": "proveedor de WhatsApp",
};

export default async function SettingsPage() {
  const session = await requirePermission("configuracion.ver");
  const [settings, catalog] = await Promise.all([rpc<Setting[]>("settings_list"), rpc<Catalog>("inspection_catalog")]);
  const canEdit = can(session, "configuracion.gestionar");
  const byKey = new Map(settings.map((s) => [s.key, s]));
  const value = (key: string) => byKey.get(key)?.value ?? null;
  const common = (key: string) => ({ pending: byKey.get(key)?.is_pending ?? false, canEdit });
  const pending = settings.filter((s) => s.is_pending).map((s) => PENDING_LABEL[s.key] ?? s.key);

  const conditional = value("reinspeccion.condicional") as ReinspectionRule;
  const rejected = value("reinspeccion.rechazado") as ReinspectionRule;
  const charges = conditional?.cobra === true || rejected?.cobra === true;
  const withoutTariff = charges ? catalog.categories.filter((c) => c.reinspection_tariff_cents === null).map((c) => c.name) : [];

  return (
    <>
      {pending.length > 0 && (
        <div className="mb-5">
          <Alert tone="warn" title={pending.length === 1 ? "Falta definir un dato" : `Faltan definir ${pending.length} datos`}>
            {`${pending.join(", ")}.`.replace(/^./, (c) => c.toUpperCase())}
          </Alert>
        </div>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader title="Planta" description="Sale en los certificados que se emitan desde ahora y en los estados de cuenta" />
            <PlantForm value={value("planta.datos") as Plant} {...common("planta.datos")} />
          </Card>
          <Card>
            <CardHeader title="Sistema" />
            <dl className="divide-y divide-line-soft text-sm">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-ink-muted">Zona horaria</dt>
                <dd className="text-right text-ink">{String(value("planta.zona_horaria") ?? "—")}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-ink-muted">WhatsApp</dt>
                <dd>
                  <Badge>Sin conectar</Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="text-ink-muted">Ajuste de la impresora</dt>
                <dd>
                  <Link href="/configuracion/documentos" className="font-medium text-brand underline-offset-2 hover:underline">
                    Ver en Documentación
                  </Link>
                </dd>
              </div>
            </dl>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader title="Reinspecciones" description="El plazo rige para los resultados que se carguen desde ahora; el cobro, para las reinspecciones que ingresen desde ahora" />
            <div className="divide-y divide-line-soft">
              <ReinspectionForm result="condicional" value={conditional} {...common("reinspeccion.condicional")} />
              <ReinspectionForm result="rechazado" value={rejected} {...common("reinspeccion.rechazado")} />
            </div>
            {withoutTariff.length > 0 && (
              <div className="px-4 pb-4">
                <Alert
                  tone="warn"
                  title="Falta la tarifa de reinspección"
                  action={
                    <Link href="/tarifas" className="shrink-0 text-sm font-medium text-warn underline-offset-2 hover:underline">
                      Ir a Tarifas
                    </Link>
                  }
                >
                  {withoutTariff.join(", ")}. Sin ella no se puede ingresar una reinspección que se cobra.
                </Alert>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Plazos y avisos" />
            <div className="divide-y divide-line-soft">
              <NumberSettingForm
                settingKey="cuentas.plazo_pago_dias"
                title="Cuentas corrientes"
                label="Plazo de pago (días)"
                hint="Días que tiene un cliente para pagar cada cargo. Sin definir, no se calcula la mora."
                value={value("cuentas.plazo_pago_dias")}
                {...common("cuentas.plazo_pago_dias")}
              />
              <NumberSettingForm
                settingKey="obligaciones.anticipacion_dias"
                title="Pagos que se repiten"
                label="Anticipación (días)"
                hint="Con cuántos días de anticipación aparece el próximo vencimiento."
                value={value("obligaciones.anticipacion_dias")}
                {...common("obligaciones.anticipacion_dias")}
              />
              <NumberSettingForm
                settingKey="documentos.alerta_stock_minimo"
                title="Obleas y formularios"
                label="Avisar cuando queden menos de"
                hint="Cantidad de números disponibles en el lote activo."
                value={value("documentos.alerta_stock_minimo")}
                {...common("documentos.alerta_stock_minimo")}
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
