# Registro de decisiones

| # | Decisión | Motivo |
|---|---|---|
| D-01 | Toda la lógica de negocio en RPC Postgres (`SECURITY DEFINER`) y sin escritura directa a tablas | Consistencia y permisos garantizados en la base, aunque se llame desde fuera de la app. Transacciones atómicas. |
| D-02 | Modo demostración con PGlite ejecutando las mismas migraciones | Permite evaluar y probar sin conectar servicios externos (requisito de la etapa 1). Las pruebas ejercitan el SQL real, RLS incluido. |
| D-03 | Importes en centavos `bigint` | Evita errores de redondeo. |
| D-04 | `cacheComponents` desactivado en `next.config.ts` | La app es interna y casi todo depende de la sesión. El renderizado dinámico es más simple y predecible. Se puede revisar más adelante. |
| D-05 | Estados como `text` + `CHECK` en lugar de enums de Postgres | Se pueden agregar estados con una migración simple, sin el `ALTER TYPE` bloqueante. |
| D-06 | Libros inmutables con asientos compensatorios | Trazabilidad completa. Nunca se modifica un importe sin dejar registro. |
| D-07 | Tarifas versionadas de solo inserción + snapshot en la verificación | Los cambios de precio no alteran operaciones pasadas, y no se permite crear tarifas retroactivas. |
| D-08 | Reglas de negocio en `app_settings` con marca `is_pending` | No hay plazos, costos ni condiciones fijados en el código. Lo no definido queda visible como pendiente. |
| D-09 | Plantillas de documentos como layout JSON en mm, versionadas | La planta aún no definió sus formatos. Se incorporan sin desarrollo y queda historial de versiones. |
| D-10 | Cobro posterior a la inspección en un único paso "Cobrar y emitir" | Así está definido el flujo. Una sola operación atómica minimiza clics y estados inconsistentes. |
| D-11 | Sin librería de gráficos ni de componentes pesada | Menos dependencias y bundle chico. Los gráficos necesarios son simples. Se usa Radix (unificado) solo para diálogos y menús accesibles. |
| D-12 | Fecha operativa (`business_date`) calculada en la base con la zona horaria configurada | Evita desfasajes de medianoche y depender del reloj del cliente. |
| D-13 | Sesión demo con cookie firmada (HMAC) y modo demo bloqueado en producción de Vercel | Evita que la demo quede expuesta por accidente en un despliegue real. |
| D-14 | Cada verificación tiene como máximo una reinspección (índice único parcial) | Trazabilidad clara: origen → reinspección. Para otra instancia se ingresa una verificación nueva. |
| D-15 | Una verificación en cuenta corriente es ingreso el día del servicio; el pago posterior cancela deuda | Evita contar dos veces el mismo servicio. Del pago solo suma como ingreso el recargo por financiación (`private.income_lines`). |
| D-16 | Los pagos de cuenta corriente cancelan primero los cargos más antiguos, sin guardar imputaciones | La mora se deduce del saldo y nunca queda desincronizada del libro. |
| D-17 | Una rendición de caja chica congela su detalle; si se observa, libera los gastos y se presenta otra | Se corrige sin editar lo presentado y queda historial de cada intento. |
| D-18 | El alta genera un enlace de un solo uso que comparte el jefe, sin enviar correos; el rol lo asigna la sesión del jefe, no la clave de servicio | El correo incluido en Supabase es solo para pruebas. La cuenta nace inactiva y cada paso queda auditado a nombre de quien lo hizo. El enlace se consume al guardar la contraseña, no al abrirlo, para que las vistas previas no lo gasten. |
| D-19 | Los reportes usan `private.period_summary`, igual que el cierre mensual; resultado = ingresos − gastos de categorías que afectan el resultado | Panel, reportes y cierre nunca muestran totales distintos. El mes en curso se compara con los mismos días del mes anterior, no con el mes completo. |
| D-20 | Un pago a vencer se paga con `expense_create` y se deshace anulando ese gasto; los que se repiten se calculan desde el primer vencimiento y se crean al abrir la pantalla | Caja, Gastos y Reportes salen de un único registro. Calcular desde el primero evita que un pago del día 31 se corra al 28. No hace falta una tarea programada: la anticipación (`obligaciones.anticipacion_dias`) cubre los días sin uso. |
| D-21 | Solo una caja abierta impide cerrar el mes; lo demás avisa. Un mes cerrado se puede reabrir con motivo y muestra los totales guardados al cerrar | Cobros sin acreditar o entregas sin confirmar se resuelven después sin cambiar los totales. Reabrir evita correcciones por fuera del sistema, y cada cierre queda en la auditoría. |
| D-22 | Las funciones de Empleados nunca devuelven el sueldo base, y la baja no desactiva el usuario: solo avisa | El gerente gestiona empleados pero no ve sueldos ni administra usuarios. Cada permiso se mantiene separado y el acceso pendiente de cortar queda a la vista. |
| D-23 | Cada empleado tiene su forma de pago con vigencia por mes (`salary_rates`); el gasto de un sueldo se registra como "Pago al personal", sin nombre ni concepto | La planta todavía no definió una única forma de pago, y un aumento no debe alterar meses anteriores. El gerente ve Gastos y Caja pero no tiene permiso para ver sueldos: el importe del movimiento sí queda a la vista porque forma parte de la caja. |
