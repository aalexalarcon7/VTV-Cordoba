/**
 * Catálogo de permisos. Debe coincidir con la migración
 * supabase/migrations/20261212001000_base_catalog.sql (lo verifica un test).
 * La interfaz los usa para mostrar u ocultar; la autorización real ocurre
 * en la base de datos (RLS + require_permission en cada RPC).
 */
export const PERMISSIONS = {
  "dashboard.ver": "Ver el panel principal",
  "dashboard.finanzas": "Ver indicadores financieros",
  "verificaciones.crear": "Registrar verificaciones",
  "verificaciones.ver_dia": "Ver los autos del día",
  "verificaciones.ver_propias": "Ver verificaciones propias",
  "verificaciones.ver_todas": "Ver el historial completo",
  "verificaciones.corregir": "Corregir verificaciones de otros usuarios",
  "verificaciones.anular": "Anular verificaciones",
  "reinspecciones.gestionar": "Gestionar reinspecciones",
  "cobros.registrar": "Registrar cobros",
  "cobros.corregir_medio": "Corregir medios de pago",
  "caja.ver": "Ver la caja",
  "caja.operar": "Registrar movimientos de caja",
  "caja.cerrar": "Cerrar caja y registrar ajustes",
  "caja.entregas_confirmar": "Confirmar entregas de efectivo",
  "caja.conciliar": "Conciliar acreditaciones bancarias",
  "gastos.ver": "Ver gastos",
  "gastos.registrar": "Registrar gastos",
  "gastos.anular": "Anular gastos",
  "cuentas.ver": "Ver cuentas corrientes",
  "cuentas.gestionar": "Gestionar cuentas corrientes",
  "obligaciones.ver": "Ver pagos y vencimientos",
  "obligaciones.gestionar": "Gestionar pagos y vencimientos",
  "documentos.ver": "Ver documentación emitida",
  "documentos.emitir": "Imprimir documentación",
  "documentos.reimprimir": "Reimprimir documentación",
  "documentos.anular": "Anular documentación",
  "documentos.configurar": "Configurar formatos y series",
  "tarifas.ver": "Ver tarifas",
  "tarifas.gestionar": "Modificar tarifas",
  "reportes.ver": "Ver reportes",
  "historico.ver": "Ver el histórico",
  "periodos.cerrar": "Cerrar períodos mensuales",
  "empleados.ver": "Ver empleados",
  "empleados.gestionar": "Gestionar empleados",
  "asistencia.registrar_propia": "Registrar la asistencia propia",
  "asistencia.gestionar": "Gestionar la asistencia",
  "sueldos.ver": "Ver sueldos",
  "sueldos.gestionar": "Gestionar sueldos",
  "usuarios.gestionar": "Administrar usuarios",
  "configuracion.ver": "Ver la configuración",
  "configuracion.gestionar": "Modificar la configuración",
  "comunicaciones.ver": "Ver recordatorios",
  "comunicaciones.gestionar": "Gestionar recordatorios",
  "auditoria.ver": "Ver la auditoría",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ROLES = {
  jefe: "Jefe",
  gerente: "Gerente",
  trabajador: "Trabajador",
} as const;

export type RoleCode = keyof typeof ROLES;

const ALL = Object.keys(PERMISSIONS) as Permission[];

const GERENTE_EXCLUDED: Permission[] = [
  "usuarios.gestionar",
  "tarifas.gestionar",
  "sueldos.ver",
  "sueldos.gestionar",
  "configuracion.gestionar",
  "documentos.configurar",
  "periodos.cerrar",
  "caja.entregas_confirmar",
  "auditoria.ver",
];

/** Asignación inicial. En producción se administra desde la base. */
export const DEFAULT_ROLE_PERMISSIONS: Record<RoleCode, Permission[]> = {
  jefe: ALL,
  gerente: ALL.filter((p) => !GERENTE_EXCLUDED.includes(p)),
  trabajador: [
    "dashboard.ver",
    "verificaciones.crear",
    "verificaciones.ver_dia",
    "verificaciones.ver_propias",
    "reinspecciones.gestionar",
    "cobros.registrar",
    "documentos.ver",
    "documentos.emitir",
    "asistencia.registrar_propia",
  ],
};

export function hasPermission(granted: readonly string[], required: Permission | Permission[] | undefined): boolean {
  if (!required) return true;
  const list = Array.isArray(required) ? required : [required];
  return list.some((p) => granted.includes(p));
}
