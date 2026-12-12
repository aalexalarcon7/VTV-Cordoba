"use client";

import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/format";

type Toast = { id: number; tone: "ok" | "bad"; title: string; description?: string };
type ToastApi = { success: (title: string, description?: string) => void; error: (title: string, description?: string) => void };

const Ctx = createContext<ToastApi | null>(null);

/** Confirmaciones visuales de operaciones, anunciadas a lectores de pantalla. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (tone: Toast["tone"], title: string, description?: string) => {
      const id = ++seq.current;
      setToasts((t) => [...t.slice(-2), { id, tone, title, description }]);
      setTimeout(() => dismiss(id), tone === "bad" ? 8000 : 4500);
    },
    [dismiss],
  );
  const api = useMemo<ToastApi>(() => ({ success: (t, d) => push("ok", t, d), error: (t, d) => push("bad", t, d) }), [push]);

  return (
    <Ctx value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "bad" ? "alert" : "status"}
            className="pointer-events-auto flex items-start gap-3 rounded-lg border border-line bg-surface px-3.5 py-3 shadow-[var(--shadow-pop)] animate-[toast-in_180ms_cubic-bezier(0.2,0.9,0.3,1)]"
          >
            {t.tone === "ok" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-bad" />}
            <div className="min-w-0 flex-1">
              <p className={cn("text-sm font-medium", t.tone === "bad" ? "text-bad" : "text-ink")}>{t.title}</p>
              {t.description && <p className="mt-0.5 text-sm text-ink-muted">{t.description}</p>}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} className="-mr-1 cursor-pointer rounded p-0.5 text-ink-faint hover:text-ink" aria-label="Cerrar aviso">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast requiere ToastProvider");
  return ctx;
}
