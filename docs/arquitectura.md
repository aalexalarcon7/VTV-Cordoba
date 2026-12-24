# Arquitectura

## Principio central: la base de datos es la fuente de verdad

Toda lectura y escritura de negocio pasa por funciones Postgres `public.<fn>(p jsonb) returns jsonb`:

- `SECURITY DEFINER` con `search_path = ''`, y cada una verifica el permiso con `private.require_permission('modulo.accion')`.
- El rol `authenticated` **no tiene permisos de escritura sobre ninguna tabla**. Solo puede leer directamente algunos catálogos, mediante políticas RLS.
- Las operaciones compuestas son **atómicas**: finalizar una verificación registra en una sola transacción el pago, las líneas de pago, los movimientos de caja, la cuenta corriente, la numeración de documentos y los recordatorios. Si algo falla no queda nada a medias.
- Los errores de negocio se lanzan con un código estable en `HINT` (por ejemplo `IMPORTE_NO_COINCIDE`, `PERIODO_CERRADO`). El servidor lo traduce a un mensaje sin exponer detalles internos.

```
Navegador ──► Server Action / Server Component ──► rpc(fn, params) ──► Postgres (RPC + RLS)
               (zod valida la forma)                 │
                                                     ├─ Supabase (supabase.rpc, JWT del usuario)
                                                     └─ PGlite en memoria (modo demo, mismas migraciones)
```

El gateway (`src/server/rpc.ts`) es el único punto de acceso. En modo demo, `callRpcAs` fija los claims del usuario y ejecuta con `set local role authenticated`, así que las pruebas y la demo ejercitan **los mismos permisos** que producción.

## Seguridad en capas

1. **Proxy** (`src/proxy.ts`): redirección optimista a `/login` y refresco de la sesión de Supabase.
2. **Servidor**: `requireSession` y `requirePermission` en cada página y acción. La navegación se filtra por permisos en el servidor.
3. **Base de datos**: permisos verificados dentro de cada RPC, RLS en todas las tablas y sin grants de escritura. Un usuario desactivado pierde el acceso de inmediato porque `session_me` y `has_permission` consultan `profiles.active`.
4. **Anti-escalada**: nadie modifica su propio rol, siempre queda al menos un jefe activo, y solo `usuarios.gestionar` (Jefe) cambia roles.

Los permisos (`modulo.accion`) están duplicados en TS (`src/lib/auth/permissions.ts`) y SQL. Una prueba verifica que coincidan.

## Integridad financiera

- Importes en centavos (`bigint`). No se usan decimales de punto flotante.
- **Medio de pago, modalidad de financiación y acreditación bancaria están separados**: `payment_methods` → `financing_plans` → `payment_lines.settlement_status`.
- `cash_movements` registra **solo efectivo físico**. Los cobros electrónicos no alteran la caja.
- Libros inmutables (`cash_movements`, `account_entries`, `audit_log`, `inspection_events`, `document_events`, `contact_consents`): las correcciones se hacen con asientos compensatorios y nunca con UPDATE o DELETE.
- Tarifas versionadas y de solo inserción. Cada verificación guarda el importe vigente (snapshot).
- Corrección de medio de pago: se reemplaza la línea y se revierten los efectos de la línea original.
- Meses cerrados (`period_closures`) bloquean escrituras monetarias mediante un trigger.
- Idempotencia: `payments.idempotency_key` evita cobros duplicados por doble clic o reintento.
- Auditoría por trigger en las tablas sensibles.

## Documentos

- `document_kinds` → `document_templates` (layout JSON versionado, una plantilla activa por tipo) → `document_series` (prefijo, relleno, rango, próximo número, una serie activa por tipo) → `document_rules` (resultado → tipo a emitir).
- La numeración usa `SELECT … FOR UPDATE` sobre la serie activa más un índice único (serie, número): no puede haber números duplicados ni saltos por concurrencia.
- Anulación con motivo y reemisión opcional. Una reimpresión requiere permiso y motivo. Todo queda en `document_events`.
- El render (`src/lib/documents/render.tsx`) dibuja el layout en milímetros con `@page` del tamaño exacto. Los formatos definitivos se cargan como una nueva versión de la plantilla, sin tocar código.

## Comunicaciones (WhatsApp)

Modelo listo, sin proveedor conectado: `contact_consents` (inmutable), `reminder_rules`, `reminder_queue` (único por verificación + regla), `message_events` y `opt_out_requests`. Al finalizar una verificación se encolan recordatorios **solo si hay consentimiento vigente**. No se envía nada en esta etapa.

## Frontend

- Next.js 16 App Router. Server Components para leer y Server Actions con zod para escribir.
- Sin estado global en el cliente: después de cada acción, `revalidatePath` + `router.refresh()`.
- Listados paginados en el servidor (máximo 100 por página) con filtros por URL (`?q=&from=&page=`), así que se pueden compartir y volver atrás.
- Sistema de diseño en `src/app/globals.css` (tokens) y `src/components/ui/`. La identidad provisoria se cambia en `src/config/brand.ts` y en los tokens `--brand-*`.
- Gráficos propios en HTML/CSS (sin librería), con tabla alternativa para lectores de pantalla y una paleta validada para daltonismo.

## Preparado, no implementado

- **Facturación electrónica ARCA**: los pagos y sus líneas tienen identificadores estables para asociar comprobantes. No se asumió ningún requisito fiscal.
- **Fotos y adjuntos**: la foto del vehículo se guarda en el bucket privado `verificaciones` (`src/server/photos.ts`) y se registra en `inspection_attachments`. Falta la interfaz para otros documentos.
