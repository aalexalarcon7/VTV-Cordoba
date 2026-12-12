# VTV Córdoba — Sistema de gestión de planta

Sistema interno para una planta de Verificación Técnica Vehicular en Córdoba: ingreso, inspección, cobro, documentación (obleas y formularios), caja y administración. Proyecto independiente: no comparte código, datos, credenciales ni conexiones con VTV Control.

**Estado:** etapa 1 (base funcional). Ver [docs/pendientes.md](docs/pendientes.md).

## Ejecutar en local

Requisitos: Node 20.9+ (probado con Node 24) y npm.

```powershell
npm install
```

```powershell
npm run dev
```

Abrir http://localhost:3000. Sin variables de Supabase la app arranca en **modo demostración**:

- Base Postgres en memoria (PGlite) con **las mismas migraciones** que producción y datos **ficticios** (`supabase/seed/demo.sql`).
- La pantalla de ingreso ofrece cuatro perfiles: Jefe, Gerente y dos Trabajadores, para evaluar los permisos de cada rol.
- Los datos se reinician al reiniciar el servidor. La primera carga tarda unos 3 s.
- La interfaz muestra la etiqueta "Modo demostración".

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (Turbopack) |
| `npm run build` / `npm start` | Build y servidor de producción |
| `npm run typecheck` | TypeScript estricto |
| `npm run lint` | ESLint |
| `npm test` | Pruebas de base de datos (reglas de negocio y seguridad) contra PGlite |

## Conectar Supabase

> Usar un proyecto **nuevo** y exclusivo de VTV Córdoba. Nunca una base de otro sistema.

1. Crear el proyecto en supabase.com (región sugerida: São Paulo) y guardar la contraseña de la base en un gestor de contraseñas.
2. En **Authentication → Sign In / Providers**, desactivar *Allow new users to sign up*. Los usuarios los da de alta la planta.
3. Aplicar las migraciones con la CLI (incluida en el proyecto):

   ```powershell
   npx supabase login
   ```

   ```powershell
   npx supabase link --project-ref <REF_DEL_PROYECTO>
   ```

   ```powershell
   npx supabase db push --remote
   ```

   `db push --remote` aplica solo `supabase/migrations/`. El seed de demostración **no** se carga.
4. Crear el primer usuario en **Authentication → Users → Add user** (con *Auto Confirm User*) y ejecutar `supabase/admin/primer-jefe.sql` en el **SQL Editor**, con su correo.
5. Copiar `.env.example` a `.env.local` y completar `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (**Project Settings → API Keys**). Reiniciar `npm run dev`: la pantalla de ingreso pasa a pedir correo y contraseña.
6. Cargar la configuración pendiente desde **Configuración** y **Tarifas**.

## Estructura

```
supabase/migrations/   Esquema, reglas de negocio (RPC), seguridad (RLS) y catálogo base
supabase/seed/         Datos ficticios para demostración
supabase/local/        Stub de auth para ejecutar las migraciones en PGlite
supabase/admin/        Scripts manuales (alta del primer Jefe)
src/app/(app)/         Pantallas autenticadas (una carpeta por módulo)
src/app/(print)/       Previsualización e impresión de documentos
src/app/login/         Ingreso
src/components/        UI reutilizable (ui/, charts/, shell/)
src/server/            Acceso a datos: gateway RPC, sesión, Supabase, PGlite
src/lib/               Formato, permisos, navegación, validación, render de documentos
tests/db/              Pruebas de reglas de negocio y seguridad
docs/                  Arquitectura, decisiones y pendientes
```

Más detalle en [docs/arquitectura.md](docs/arquitectura.md) y [docs/decisiones.md](docs/decisiones.md).
