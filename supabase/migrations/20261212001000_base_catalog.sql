-- =============================================================================
-- 1000 · Catálogo base (necesario también en producción)
-- =============================================================================
-- Solo datos definidos por la planta. Lo que todavía no está definido se
-- carga como parámetro pendiente (is_pending = true) y sin valores inventados.
-- Datos de demostración: supabase/seed/demo.sql (nunca en producción).

insert into public.roles (code, name, description, sort) values
  ('jefe', 'Jefe', 'Administración y supervisión general', 1),
  ('gerente', 'Gerente', 'Gestión operativa y administrativa', 2),
  ('trabajador', 'Trabajador', 'Verificaciones, cobros y operaciones autorizadas', 3);

-- Debe coincidir con src/lib/auth/permissions.ts (verificado por test).
insert into public.permissions (code, module, name)
select code, split_part(code, '.', 1), name from (values
  ('dashboard.ver', 'Ver el panel principal'),
  ('dashboard.finanzas', 'Ver indicadores financieros'),
  ('verificaciones.crear', 'Registrar verificaciones'),
  ('verificaciones.ver_dia', 'Ver los autos del día'),
  ('verificaciones.ver_propias', 'Ver verificaciones propias'),
  ('verificaciones.ver_todas', 'Ver el historial completo'),
  ('verificaciones.corregir', 'Corregir verificaciones de otros usuarios'),
  ('verificaciones.anular', 'Anular verificaciones'),
  ('reinspecciones.gestionar', 'Gestionar reinspecciones'),
  ('cobros.registrar', 'Registrar cobros'),
  ('cobros.corregir_medio', 'Corregir medios de pago'),
  ('caja.ver', 'Ver la caja'),
  ('caja.operar', 'Registrar movimientos de caja'),
  ('caja.cerrar', 'Cerrar caja y registrar ajustes'),
  ('caja.entregas_confirmar', 'Confirmar entregas de efectivo'),
  ('caja.conciliar', 'Conciliar acreditaciones bancarias'),
  ('gastos.ver', 'Ver gastos'),
  ('gastos.registrar', 'Registrar gastos'),
  ('gastos.anular', 'Anular gastos'),
  ('cuentas.ver', 'Ver cuentas corrientes'),
  ('cuentas.gestionar', 'Gestionar cuentas corrientes'),
  ('obligaciones.ver', 'Ver pagos y vencimientos'),
  ('obligaciones.gestionar', 'Gestionar pagos y vencimientos'),
  ('documentos.ver', 'Ver documentación emitida'),
  ('documentos.emitir', 'Imprimir documentación'),
  ('documentos.reimprimir', 'Reimprimir documentación'),
  ('documentos.anular', 'Anular documentación'),
  ('documentos.configurar', 'Configurar formatos y series'),
  ('tarifas.ver', 'Ver tarifas'),
  ('tarifas.gestionar', 'Modificar tarifas'),
  ('reportes.ver', 'Ver reportes'),
  ('historico.ver', 'Ver el histórico'),
  ('periodos.cerrar', 'Cerrar períodos mensuales'),
  ('empleados.ver', 'Ver empleados'),
  ('empleados.gestionar', 'Gestionar empleados'),
  ('asistencia.registrar_propia', 'Registrar la asistencia propia'),
  ('asistencia.gestionar', 'Gestionar la asistencia'),
  ('sueldos.ver', 'Ver sueldos'),
  ('sueldos.gestionar', 'Gestionar sueldos'),
  ('usuarios.gestionar', 'Administrar usuarios'),
  ('configuracion.ver', 'Ver la configuración'),
  ('configuracion.gestionar', 'Modificar la configuración'),
  ('comunicaciones.ver', 'Ver recordatorios'),
  ('comunicaciones.gestionar', 'Gestionar recordatorios'),
  ('auditoria.ver', 'Ver la auditoría')
) as v(code, name);

insert into public.role_permissions (role_code, permission_code)
select 'jefe', code from public.permissions;

insert into public.role_permissions (role_code, permission_code)
select 'gerente', code from public.permissions
where code not in ('usuarios.gestionar', 'tarifas.gestionar', 'sueldos.ver', 'sueldos.gestionar',
                   'configuracion.gestionar', 'documentos.configurar', 'periodos.cerrar',
                   'caja.entregas_confirmar', 'auditoria.ver');

insert into public.role_permissions (role_code, permission_code)
select 'trabajador', code from public.permissions
where code in ('dashboard.ver', 'verificaciones.crear', 'verificaciones.ver_dia', 'verificaciones.ver_propias',
               'reinspecciones.gestionar', 'cobros.registrar', 'documentos.ver', 'documentos.emitir',
               'asistencia.registrar_propia');

-- Parámetros de la planta. Los pendientes aparecen como alerta en el panel.
insert into public.app_settings (key, value, description, is_pending) values
  ('planta.zona_horaria', '"America/Argentina/Cordoba"', 'Zona horaria para la fecha operativa', false),
  ('planta.datos', '{"nombre": null, "direccion": null, "cuit": null, "telefono": null}',
     'Datos de la planta que se imprimen en la documentación', true),
  ('reinspeccion.condicional', '{"plazo_dias": null, "cobra": null}',
     'Plazo (días) y cobro de la reinspección de un resultado condicional', true),
  ('reinspeccion.rechazado', '{"plazo_dias": null, "cobra": null}',
     'Plazo (días) y cobro de la reinspección de un resultado rechazado', true),
  ('documentos.alerta_stock_minimo', '50', 'Aviso cuando a una serie le quedan menos números', false),
  ('comunicaciones.proveedor', 'null', 'Proveedor de WhatsApp (Meta Cloud API, Kapso u otro)', true);

-- Medios de pago y modalidades definidos por la planta.
-- Recargos y plazos de acreditación: pendientes (null).
insert into public.payment_methods (code, name, kind, affects_physical_cash, requires_settlement, requires_reference, sort) values
  ('efectivo', 'Efectivo', 'efectivo', true, false, false, 1),
  ('transferencia', 'Transferencia', 'transferencia', false, true, false, 2),
  ('tarjeta', 'Tarjeta', 'tarjeta', false, true, false, 3),
  ('cuenta_corriente', 'Cuenta corriente', 'cuenta_corriente', false, false, false, 4);

insert into public.financing_plans (method_id, code, name, installments, sort)
select m.id, v.code, v.name, v.installments, v.sort
from public.payment_methods m,
     (values ('debito', 'Contado / débito', 1, 1), ('cuota_1', 'Crédito 1 cuota', 1, 2), ('cuotas_3', 'Crédito 3 cuotas', 3, 3))
       as v(code, name, installments, sort)
where m.code = 'tarjeta';

insert into public.cash_boxes (code, name, kind) values
  ('principal', 'Caja principal', 'principal'),
  ('caja_chica', 'Caja chica', 'caja_chica');

insert into public.document_kinds (code, name) values
  ('oblea', 'Oblea'),
  ('formulario', 'Formulario');

-- Reglas de recordatorio de referencia (30/15/7 días), inactivas hasta
-- definir proveedor y plantillas.
insert into public.reminder_rules (channel, days_before, active) values
  ('whatsapp', 30, false), ('whatsapp', 15, false), ('whatsapp', 7, false);
