# Estado y pendientes (etapa 1)

## Estado por módulo

| Módulo | Estado | Notas |
|---|---|---|
| Ingreso / roles / permisos | Real | Demo con 4 perfiles. Con Supabase: correo y contraseña. |
| Panel | Real | Alertas, indicadores, gráficos. El bloque financiero solo se muestra con `dashboard.finanzas`. |
| Nueva verificación | Real | Búsqueda por dominio, autocompletado, reinspección, consentimiento de WhatsApp. |
| Detalle de verificación | Real | Resultado (atajos 1/2/3), defectos, cobro simple o mixto, documentos, anulación, trazabilidad. |
| Autos del día / Mis pendientes / Historial / Reinspecciones | Real | Paginación y filtros en el servidor. |
| Obleas y formularios | Parcial | Emisión, impresión, reimpresión con motivo y anulación con reemisión. Falta el editor visual de formatos y el alta de series. |
| Caja | Parcial | Saldo esperado, movimientos, cierre con arqueo y arrastre. Faltan el resumen semanal, la conciliación bancaria, las rendiciones de caja chica y la confirmación de entregas en la interfaz. |
| Gastos | Real | Alta, anulación con reverso de caja y filtros. |
| Tarifas | Parcial | Consulta y alta de valores con vigencia futura. Falta el ABM de categorías. |
| Usuarios | Parcial | Cambio de rol y activación. El alta con invitación requiere Supabase (servicio en el servidor). |
| Configuración | Parcial | Edición técnica (JSON). Faltan formularios específicos por parámetro. |
| Cuentas corrientes, Pagos y vencimientos, Reportes, Histórico, Empleados, Asistencia, Sueldos, Recordatorios | Prototipo | Modelo de datos y permisos listos. Falta la interfaz. |

## Datos de negocio a definir por la planta

Hoy figuran como **pendientes** en Configuración o usan valores de demostración identificados:

- Datos de la planta (razón social, CUIT, dirección) para documentos.
- Tarifas reales por categoría y concepto (verificación y reinspección).
- Plazo y cobro de la reinspección para Condicional y Rechazado (`reinspeccion.condicional`, `reinspeccion.rechazado`).
- Meses de vigencia por categoría.
- Qué documento se emite para cada resultado (`document_rules`).
- Formatos de oblea y formulario (medidas, campos, posiciones). Las plantillas actuales son provisorias.
- Series y rangos de numeración reales.
- Recargos y días de acreditación por modalidad de tarjeta.
- Categorías de gastos y cuentas bancarias reales.
- Proveedor de WhatsApp (Meta Cloud API o Kapso), plantillas aprobadas y reglas de recordatorio.
- Requisitos de facturación electrónica ARCA (no implementado).

## Pendientes técnicos

- Crear el proyecto Supabase exclusivo, aplicar las migraciones y crear el primer usuario jefe.
- Alta de usuarios desde la app (ruta de servidor con service role, nunca en el cliente).
- Supabase Storage para fotos de inspección y comprobantes de transferencias.
- Editor visual de plantillas de documentos.
- Pruebas end-to-end con Playwright del flujo completo (hoy: 23 pruebas de base de datos y una verificación manual en el navegador).
- Despliegue en Vercel (no realizado por indicación).
