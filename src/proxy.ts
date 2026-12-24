import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { DEMO_SESSION_COOKIE, supabaseConfig } from "@/lib/mode";

/**
 * Chequeo optimista: sin cookie de sesión → /login. La validación real
 * ocurre en el servidor (getSession) y en la base (cada RPC).
 * En modo Supabase además refresca el token de sesión.
 */
export async function proxy(request: NextRequest) {
  // Únicas pantallas sin sesión: ingreso y creación de contraseña con enlace.
  const isPublic = ["/login", "/crear-clave"].includes(request.nextUrl.pathname);
  const config = supabaseConfig();
  let response = NextResponse.next({ request });
  let hasSession: boolean;

  if (config) {
    const supabase = createServerClient(config.url, config.key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await supabase.auth.getClaims();
    hasSession = Boolean(data?.claims);
  } else {
    hasSession = request.cookies.has(DEMO_SESSION_COOKIE);
  }

  if (!hasSession && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
