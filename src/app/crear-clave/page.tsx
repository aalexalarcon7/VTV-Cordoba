import type { Metadata } from "next";
import Link from "next/link";
import { dataMode } from "@/lib/mode";
import { isAccessLinkType } from "@/server/auth/access-links";
import { BrandMark } from "@/components/shell/brand-mark";
import { Alert } from "@/components/ui/display";
import { SetPasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Crear contraseña", referrer: "no-referrer", robots: { index: false } };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { tipo, token } = await searchParams;
  const valid = isAccessLinkType(tipo) && typeof token === "string" && token.length > 0;

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <div className="w-full max-w-[380px]">
        <div className="mb-8">
          <BrandMark />
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.015em] text-ink">{tipo === "recovery" ? "Elegí una contraseña nueva" : "Creá tu contraseña"}</h1>
        {valid ? (
          <>
            <p className="mt-1.5 text-sm text-ink-muted">Después vas a ingresar con tu correo y esta contraseña.</p>
            {dataMode() === "demo" && (
              <p className="mt-4 rounded-md border border-dashed border-line-strong px-3 py-2.5 text-xs text-ink-subtle">Demostración: la contraseña no se guarda. No uses una real.</p>
            )}
            <SetPasswordForm tipo={tipo} token={token} />
          </>
        ) : (
          <div className="mt-6 flex flex-col gap-4">
            <Alert tone="bad">El enlace está incompleto. Copialo entero o pedí uno nuevo a quien administra los usuarios.</Alert>
            <Link href="/login" className="text-sm font-medium text-brand hover:underline">
              Ir a Ingresar
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
