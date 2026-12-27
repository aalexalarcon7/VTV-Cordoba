# Estado y pendientes (etapa 1)

## Estado por módulo

| Módulo | Estado | Notas |
|---|---|---|
| Ingreso / roles / permisos | Real | Demo con 4 perfiles. Con Supabase: correo y contraseña. |
| Panel | Real | Alertas, indicadores, gráficos. El bloque financiero solo se muestra con `dashboard.finanzas`. |
| Nueva verificación | Real | Búsqueda por dominio, autocompletado, reinspección, consentimiento de WhatsApp. |
| Detalle de verificación | Real | Resultado (atajos 1/2/3), defectos, cobro simple o mixto, documentos, anulación, trazabilidad. |
| Autos del día / Mis pendientes / Historial / Reinspecciones | Real | Paginación y filtros en el servidor. |
| Obleas y formularios | Real | Certificado preimpreso (frente con los datos, dorso con la foto), hoja de prueba y ajuste de la impresora; oblea preimpresa que se perfora. Reimpresión con motivo y anulación con reemisión. Si se corrigen los datos después de imprimir, avisa que hay que reemplazar el papel. Falta: medir el papel real y confirmar el texto legal del dorso. |
| Caja | Real | Jornada con cierre y arqueo, resumen semanal, acreditación manual de transferencias y tarjetas, entregas de efectivo y rendiciones de caja chica. Falta importar el extracto bancario (depende del formato del banco). |
| Gastos | Real | Alta, anulación con reverso de caja y filtros. |
| Tarifas | Real | Consulta y alta de valores con vigencia futura. Las categorías se administran en Configuración. |
| Usuarios | Real | Alta con enlace de un solo uso para elegir la contraseña, enlace para cambiarla, rol y activación. Con Supabase requiere `SUPABASE_SERVICE_ROLE_KEY` en el servidor. |
| Configuración | Real | Categorías, líneas, defectos, lotes de numeración, reglas de emisión, formatos versionados con vista previa, categorías de gasto y cuentas bancarias. Datos de la planta, reglas de reinspección, plazos y avisos con formularios validados. El proveedor de WhatsApp se define cuando se conecte. |
| Cuentas corrientes | Real | Cuentas con límite de crédito, pagos (con anulación), estado de cuenta por período imprimible y deuda vencida. |
| Reportes | Real | Ingresos, gastos y resultado comparados con el período anterior o el año pasado; verificaciones por categoría, resultado y línea; ingresos por medio de pago; exportación CSV. |
| Cierre de mes | Real | Totales, avisos de lo pendiente, cierre y reapertura con motivo. Solo el jefe. |
| Pagos y vencimientos | Real | Pagos únicos y que se repiten, pago con gasto automático, deshacer e historial. Falta adjuntar comprobantes (Storage). |
| Empleados | Real | Ficha, vínculo con usuario, baja y reingreso. El sueldo se carga desde Sueldos. Falta la documentación adjunta (Storage). |
| Sueldos | Real | Forma de pago por empleado (mes, quincena o jornal), pagos con gasto automático, adelantos y saldo del mes. No calcula aportes, recibos ni proporcionales. |
| Asistencia | Prototipo | Postergada: probablemente se integre a un lector de huella. Falta definir el equipo y cómo entrega los registros. |
| Recordatorios | Prototipo | Modelo de datos y permisos listos. Falta la interfaz. |
| Histórico | Descartado | La planta usa el sistema desde su apertura: no hay datos anteriores para importar. El permiso `historico.ver` queda en el catálogo sin uso. |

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

- Envío automático de invitaciones por correo (requiere un servidor SMTP propio; hoy el jefe comparte el enlace).
- Supabase Storage para fotos de inspección y comprobantes de transferencias.
- Editor visual (arrastrar y soltar) de formatos de documentos.
- Ampliar los recorridos en el navegador (`tests/e2e`, 4 hoy: aprobado, condicional con reinspección, corrección con reemplazo del certificado y accesos del trabajador). Sin cubrir: caja y rendiciones, gastos, cuentas corrientes, sueldos y cierre de mes, que tienen pruebas de base de datos (102).
- Publicación en Vercel: proyecto preparado, falta que el dueño de la cuenta lo importe ([guía](publicacion.md)).
