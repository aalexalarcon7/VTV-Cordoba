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

### Alta de usuarios

Desde **Usuarios → Nuevo usuario** el jefe crea la cuenta y obtiene un enlace de un solo uso para que la persona elija su contraseña. La app no envía correos. Para habilitarlo:

1. En Supabase, **Project Settings → API Keys**, copiar la clave secreta (`sb_secret_...`, o la `service_role` anterior).
2. Pegarla en `.env.local` como `SUPABASE_SERVICE_ROLE_KEY=...` y reiniciar el servidor.

Esa clave da acceso total a la base: no va en el repositorio, en capturas ni en mensajes, y nunca lleva el prefijo `NEXT_PUBLIC_`. Solo la usa `src/server/auth/access-links.ts`. La duración del enlace es la que tenga configurada Supabase para los enlaces por correo (**Authentication → Sign In / Providers → Email**).

## Estructura

```
supabase/migrations/   Esquema, reglas de negocio (RPC), seguridad (RLS) y catálogo base
supabase/seed/         Datos ficticios para demostración
supabase/local/        Stub de auth para ejecutar las migraciones en PGlite
supabase/admin/        Scripts manuales (alta del primer Jefe)
src/app/(app)/         Pantallas autenticadas (una carpeta por módulo)
src/app/(print)/       Previsualización e impresión de documentos
src/app/login/         Ingreso
src/app/crear-clave/   Creación de contraseña con enlace
src/components/        UI reutilizable (ui/, charts/, shell/)
src/server/            Acceso a datos: gateway RPC, sesión, Supabase, PGlite
src/lib/               Formato, permisos, navegación, validación, render de documentos
tests/db/              Pruebas de reglas de negocio y seguridad
docs/                  Arquitectura, decisiones y pendientes
```

Más detalle en [docs/arquitectura.md](docs/arquitectura.md) y [docs/decisiones.md](docs/decisiones.md).
