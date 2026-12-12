import type { Metadata } from "next";
import { requirePermission } from "@/server/auth/session";
import { ModulePrototype } from "@/components/shell/module-prototype";

export const metadata: Metadata = { title: "Recordatorios WhatsApp" };

export default async function Page() {
  await requirePermission("comunicaciones.ver");
  return (
    <ModulePrototype
      title={"Recordatorios WhatsApp"}
      description={"Avisos de vencimiento de la verificación a los titulares que lo consintieron."}
      modeled={["Consentimientos inmutables con fecha, canal y usuario", "Reglas de recordatorio (30/15/7 días, inactivas hasta configurar)", "Cola programada con prevención de duplicados por verificación y regla", "Historial de envíos, estados de entrega y bajas (opt-out)", "Recordatorios generados automáticamente al finalizar una verificación"]}
      planned={["Conexión con proveedor (Meta Cloud API o Kapso) y plantillas aprobadas", "Envío y webhooks de estado", "Panel de la cola y reintentos", "Gestión de bajas"]}
      notice={"Sin conexión a proveedor: no se envían mensajes reales en esta etapa."}
    />
  );
}
