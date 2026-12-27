# Publicar en Vercel

El proyecto ya está configurado: `vercel.json` ubica el servidor en São Paulo (`gru1`), la misma ciudad que la base, y `package.json` fija Node 24.

El plan gratis de Vercel es solo para uso personal o de prueba. Antes de atender clientes hay que pasar al plan pago, y conviene lo mismo en Supabase (copias de seguridad y sin pausas por inactividad).

## Primera publicación

1. Entrar a [vercel.com](https://vercel.com) con la cuenta de GitHub dueña del repositorio.
2. **Add New → Project**. Al conectar GitHub, dar acceso **solo** a `VTV-Cordoba`, e importarlo.
3. No cambiar nada de la configuración de compilación.
4. En **Environment Variables**, cargar estas tres para el entorno **Production**, con los valores de `.env.local`:

   | Nombre | Cuidado |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Pública |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Pública |
   | `SUPABASE_SERVICE_ROLE_KEY` | **Secreta**: marcarla como *Sensitive*. No va en capturas ni mensajes |

   No agregar `ALLOW_DEMO_MODE`.
5. **Deploy**.

Si faltan las dos primeras, la publicación falla con "Producción sin Supabase configurado". Es a propósito: evita que la demo quede a la vista. Sin la tercera, la página funciona pero no se pueden invitar usuarios ni subir fotos.

## Controles después de publicar

- La página pide correo y contraseña, y no dice "Modo demostración".
- El jefe puede entrar.
- Desde el celular: ingresar un auto y subir una foto.
- **Usuarios → Nuevo usuario**: el enlace lleva la dirección publicada, no `localhost`.

## Cambios posteriores

Cada `push` a `main` publica la versión nueva. Si el cambio trae una migración, aplicarla **antes** de hacer push. Si algo sale mal, en Vercel → **Deployments** se vuelve a la versión anterior con **Instant Rollback**; eso no deshace migraciones.

Las ramas que no son `main` generan una vista previa. Como las claves son solo de Production, muestra la demo con datos ficticios y nunca toca la base real.
