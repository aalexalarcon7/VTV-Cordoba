# Estado y pendientes (etapa 1)

## Estado por módulo

| Módulo | Estado | Notas |
|---|---|---|
| Ingreso / roles / permisos | Real | Demo con 4 perfiles. Con Supabase: correo y contraseña. |
| Panel | Real | Alertas, indicadores, gráficos. El bloque financiero solo se muestra con `dashboard.finanzas`. |
| Nueva verificación | Real | Búsqueda por dominio, autocompletado, reinspección, consentimiento de WhatsApp. |
| Detalle de verificación | Real | Resultado (atajos 1/2/3), defectos, cobro simple o mixto, documentos, anulación, trazabilidad. |
| Autos del día / Mis pendientes / Historial / Reinspecciones | Real | Paginación y filtros en el servidor. |
| Obleas y formularios | Real | Emisión, impresión, reimpresión con motivo y anulación con reemisión. Los formatos se editan como JSON con vista previa (falta un editor visual de arrastrar y soltar). |
| Caja | Real | Jornada con cierre y arqueo, resumen semanal, acreditación manual de transferencias y tarjetas, entregas de efectivo y rendiciones de caja chica. Falta importar el extracto bancario (depende del formato del banco). |
| Gastos | Real | Alta, anulación con reverso de caja y filtros. |
| Tarifas | Real | Consulta y alta de valores con vigencia futura. Las categorías se administran en Configuración. |
| Usuarios | Parcial | Cambio de rol y activación. El alta con invitación requiere Supabase (servicio en el servidor). |
| Configuración | Real | Categorías, líneas, defectos, lotes de numeración, reglas de emisión, formatos versionados con vista previa, categorías de gasto y cuentas bancarias. Los parámetros generales se editan como JSON técnico (faltan formularios específicos). |
| Cuentas corrientes | Real | Cuentas con límite de crédito, pagos (con anulación), estado de cuenta por período imprimible y deuda vencida. |
| Pagos y vencimientos, Reportes, Histórico, Empleados, Asistencia, Sueldos, Recordatorios | Prototipo | Modelo de datos y permisos listos. Falta la interfaz. |

## Datos de negocio a definir por la planta

Hoy figuran como **pendientes** en Configuración o usan valores de demostración identificados:

- Datos de la planta (razón social, CUIT, dirección) para documentos.
- Tarifas reales por categoría y concepto (verificación y reinspección).
- Plazo y cobro de la reinspección para Condicional y Rechazado (`reinspeccion.condicional`, `reinspeccion.rechazado`).
- Meses de vigencia por categoría.
- Plazo de pago de las cuentas corrientes (`cuentas.plazo_pago_dias`); sin él no se calcula la mora.
- Qué documento se emite para cada resultado (`document_rules`).
- Formatos de oblea y formulario (medidas, campos, posiciones). Las plantillas actuales son provisorias.
- Series y rangos de numeración reales.
- Recargos y días de acreditación por modalidad de tarjeta.
- Categorías de gastos y cuentas bancarias reales.
- Proveedor de WhatsApp (Meta Cloud API o Kapso), plantillas aprobadas y reglas de recordatorio.
- Requisitos de facturación electrónica ARCA (no implementado).

## Pendientes técnicos

- Alta de usuarios desde la app (ruta de servidor con service role, nunca en el cliente).
- Supabase Storage para fotos de inspección y comprobantes de transferencias.
- Editor visual (arrastrar y soltar) de formatos de documentos.
- Pruebas end-to-end con Playwright del flujo completo (hoy: 53 pruebas de base de datos y verificación manual en el navegador).
- Despliegue en Vercel (no realizado por indicación).
