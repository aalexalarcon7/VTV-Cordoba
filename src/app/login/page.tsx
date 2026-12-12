import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { dataMode } from "@/lib/mode";
import { getSession } from "@/server/auth/session";
import { DEMO_USERS } from "@/server/db/demo";
import { BrandMark } from "@/components/shell/brand-mark";
import { BRAND } from "@/config/brand";
import { demoLoginAction } from "./actions";
import { PasswordLoginForm } from "./password-form";

export const metadata: Metadata = { title: "Ingresar" };

export default async function LoginPage() {
  if (await getSession()) redirect("/");
  const demo = dataMode() === "demo";

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-surface p-10 lg:flex">
        <BrandMark />
        <div className="max-w-md">
          <p className="text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-ink text-balance">
            La operación de la planta, de la recepción al cierre de caja.
          </p>
          <p className="mt-3 text-sm text-ink-muted text-pretty">
            Verificaciones, cobros, documentación y finanzas en un solo registro consistente y auditado.
          </p>
        </div>
        {/* Motivo de chapa: recurso gráfico provisorio de la identidad */}
        <div className="pointer-events-none absolute -bottom-10 -right-16 rotate-[-8deg] opacity-[0.07]" aria-hidden>
          <div className="flex flex-col overflow-hidden rounded-xl border-4 border-ink">
            <div className="h-6 bg-ink" />
            <div className="px-10 py-6 font-mono text-[120px] font-semibold leading-none whitespace-nowrap tracking-[0.06em] text-ink">AB 123 CD</div>
          </div>
        </div>
        <p className="text-xs text-ink-faint">{BRAND.provisional ? "Identidad visual provisoria" : BRAND.name}</p>
      </section>

      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-[380px]">
          <div className="mb-8 lg:hidden">
            <BrandMark />
          </div>
          <h1 className="text-xl font-semibold tracking-[-0.015em] text-ink">Ingresar</h1>

          {demo ? (
            <>
              <p className="mt-1.5 text-sm text-ink-muted">
                Modo demostración: base local con datos ficticios. Elegí un perfil para evaluar los permisos de cada rol.
              </p>
              <ul className="mt-6 flex flex-col gap-2">
                {DEMO_USERS.map((u) => (
                  <li key={u.id}>
                    <form action={demoLoginAction}>
                      <input type="hidden" name="user_id" value={u.id} />
                      <button
                        type="submit"
                        className="group flex w-full cursor-pointer items-center gap-3 rounded-lg border border-line-strong bg-surface px-3.5 py-3 text-left transition-[border-color,box-shadow] duration-150 hover:border-brand hover:shadow-[0_0_0_3px_rgb(14_90_115/0.08)]"
                      >
                        <span className="flex size-9 items-center justify-center rounded-full bg-line-soft text-xs font-semibold text-ink-soft">
                          {u.name.split(" ").map((p) => p[0]).join("")}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-ink">{u.name}</span>
                          <span className="block text-xs text-ink-subtle">{u.role}</span>
                        </span>
                        <ArrowRight className="size-4 text-ink-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
              <p className="mt-6 rounded-md border border-dashed border-line-strong px-3 py-2.5 text-xs text-ink-subtle">
                Al configurar Supabase (ver README) esta pantalla pasa a pedir correo y contraseña.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1.5 text-sm text-ink-muted">Usá las credenciales que te asignó la administración.</p>
              <PasswordLoginForm />
            </>
          )}
        </div>
      </section>
    </main>
  );
}
