@AGENTS.md

# VTV Córdoba — contexto para agentes

Sistema de gestión de una planta VTV en Córdoba (una sola planta, sin multitenant). Respuestas en español rioplatense y concisas.

## Reglas del proyecto

- **Independiente de VTV Control.** No modificar ese proyecto, no leer su `.env.local` y no reutilizar sus datos, credenciales ni conexiones.
- No conectar bases de datos externas ni aplicar migraciones en servicios externos sin verificar que sean exclusivas de este proyecto. No hacer deploy a producción. No enviar mensajes reales.
- No fijar en el código tarifas, plazos, meses, años ni reglas de negocio: van en `app_settings`, `tariffs` o catálogos. Lo no definido se marca como pendiente.
- Commit y push solo a pedido del usuario.

## Cómo está armado (leer docs/arquitectura.md antes de cambios grandes)

- Toda la lógica de negocio vive en RPC Postgres `public.<fn>(p jsonb)` dentro de `supabase/migrations/`. La app llama `rpc(fn, params)` desde `src/server/rpc.ts`. Para agregar una RPC: escribirla en SQL con `private.require_permission`, sumarla a `RpcName` y escribir su prueba en `tests/db/`.
- **Las migraciones 0100–2400 ya están aplicadas en Supabase (proyecto `fcgafwhqrryqqmuiiyby`): nunca editar una migración aplicada.** Cada cambio va en una migración nueva. Para aplicarla (con OK del usuario): `env -u SUPABASE_ACCESS_TOKEN npx supabase db push --remote --dry-run`, revisar, y luego sin `--dry-run` con `--yes`. Hay que quitar `SUPABASE_ACCESS_TOKEN`: en las variables de Windows del usuario hay un token de otra cuenta.
- Para probar la UI sin tocar la base real: configuración `vtv-cordoba-demo` de `.claude/launch.json` (fuerza el modo demo, puerto 3001, compila en `.next-demo` y puede correr junto a la app real en el 3000).
- Errores de negocio: `private.fail('CODIGO', 'mensaje')`. El código llega como `AppError.code`.
- Permisos: `modulo.accion` en `src/lib/auth/permissions.ts` **y** en `20261212001000_base_catalog.sql`. Una prueba verifica que coincidan.
- Modo demo: sin env de Supabase se usa PGlite con migraciones + `supabase/seed/demo.sql`. Reiniciar `npm run dev` para recargar cambios de SQL.
- UI: tokens en `src/app/globals.css`, componentes en `src/components/ui/`. Los estados de módulo (real/parcial/prototipo) están en `src/lib/navigation.ts`.

## Verificación

`npm run typecheck` · `npm run lint` · `npm test` · `npm run build` · `npm run test:e2e` (recorridos en Edge contra una demo propia en el puerto 3100; nunca usa Supabase). Para la UI: `npm run dev` (configuración `vtv-cordoba` en `.claude/launch.json`, conectada a Supabase vía `.env.local`).

Pendientes y decisiones: `docs/pendientes.md`, `docs/decisiones.md`.
