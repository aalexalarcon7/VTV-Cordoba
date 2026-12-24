import type { Permission } from "./auth/permissions";

/**
 * Mapa de navegación. `status` diferencia lo implementado de lo prototipado:
 *  - real: funcionalidad operativa contra la base.
 *  - parcial: lectura real, operaciones en próxima etapa.
 *  - prototipo: estructura visual sin lógica.
 */
export type NavStatus = "real" | "parcial" | "prototipo";
export type NavItem = { href: string; label: string; icon: string; permission: Permission | Permission[]; status: NavStatus };
export type NavGroup = { label: string; items: NavItem[] };

export const NAVIGATION: NavGroup[] = [
  {
    label: "Operación",
    items: [
      { href: "/", label: "Panel", icon: "gauge", permission: "dashboard.ver", status: "real" },
      { href: "/verificaciones/nueva", label: "Nueva verificación", icon: "plus", permission: "verificaciones.crear", status: "real" },
      { href: "/verificaciones", label: "Autos del día", icon: "car", permission: "verificaciones.ver_dia", status: "real" },
      { href: "/pendientes", label: "Mis pendientes", icon: "clock", permission: "verificaciones.ver_propias", status: "real" },
      { href: "/reinspecciones", label: "Reinspecciones", icon: "repeat", permission: "reinspecciones.gestionar", status: "real" },
      { href: "/documentos", label: "Obleas y formularios", icon: "stamp", permission: "documentos.ver", status: "real" },
    ],
  },
  {
    label: "Finanzas",
    items: [
      { href: "/caja", label: "Caja", icon: "wallet", permission: "caja.ver", status: "real" },
      { href: "/gastos", label: "Gastos", icon: "receipt", permission: "gastos.ver", status: "real" },
      { href: "/cuentas-corrientes", label: "Cuentas corrientes", icon: "book", permission: "cuentas.ver", status: "real" },
      { href: "/pagos-vencimientos", label: "Pagos y vencimientos", icon: "calendar", permission: "obligaciones.ver", status: "real" },
      { href: "/cierre-mes", label: "Cierre de mes", icon: "lock", permission: "periodos.cerrar", status: "real" },
    ],
  },
  {
    label: "Análisis",
    items: [
      { href: "/verificaciones/historial", label: "Historial", icon: "history", permission: "verificaciones.ver_todas", status: "real" },
      { href: "/reportes", label: "Reportes", icon: "chart", permission: "reportes.ver", status: "real" },
      { href: "/historico", label: "Histórico", icon: "archive", permission: "historico.ver", status: "prototipo" },
    ],
  },
  {
    label: "Personal",
    items: [
      { href: "/empleados", label: "Empleados", icon: "users", permission: "empleados.ver", status: "prototipo" },
      { href: "/asistencia", label: "Asistencia", icon: "check", permission: ["asistencia.gestionar", "asistencia.registrar_propia"], status: "prototipo" },
      { href: "/sueldos", label: "Sueldos", icon: "banknote", permission: "sueldos.ver", status: "prototipo" },
    ],
  },
  {
    label: "Administración",
    items: [
      { href: "/tarifas", label: "Tarifas", icon: "tag", permission: "tarifas.ver", status: "parcial" },
      { href: "/usuarios", label: "Usuarios", icon: "shield", permission: "usuarios.gestionar", status: "real" },
      { href: "/recordatorios", label: "Recordatorios WhatsApp", icon: "message", permission: "comunicaciones.ver", status: "prototipo" },
      { href: "/configuracion", label: "Configuración", icon: "settings", permission: "configuracion.ver", status: "real" },
    ],
  },
];
