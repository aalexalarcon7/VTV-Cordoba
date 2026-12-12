import { NAVIGATION } from "@/lib/navigation";
import { hasPermission } from "@/lib/auth/permissions";
import { dataMode } from "@/lib/mode";
import { requireSession } from "@/server/auth/session";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { ToastProvider } from "@/components/ui/toast";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await requireSession();
  // La navegación se filtra por permisos en el servidor: el cliente nunca
  // recibe accesos a módulos que no le corresponden.
  const groups = NAVIGATION.map((g) => ({ ...g, items: g.items.filter((i) => hasPermission(session.permissions, i.permission)) })).filter(
    (g) => g.items.length > 0,
  );
  const searchHref = hasPermission(session.permissions, "verificaciones.ver_todas")
    ? "/verificaciones/historial"
    : hasPermission(session.permissions, "verificaciones.ver_dia")
      ? "/verificaciones"
      : null;

  return (
    <ToastProvider>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow">
        Saltar al contenido
      </a>
      <div className="flex min-h-dvh">
        <Sidebar groups={groups} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar
            groups={groups}
            user={{ full_name: session.full_name, role_name: session.role_name, email: session.email }}
            businessDate={session.business_date}
            demo={dataMode() === "demo"}
            canCreate={hasPermission(session.permissions, "verificaciones.crear")}
            searchHref={searchHref}
          />
          <main id="contenido" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8 lg:py-7">
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
