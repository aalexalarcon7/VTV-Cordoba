"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Dialog as D, DropdownMenu as M } from "radix-ui";
import { ChevronDown, LogOut, Menu, Plus, Search, X } from "lucide-react";
import type { NavGroup } from "@/lib/navigation";
import { formatDate, normalizePlate } from "@/lib/format";
import { buttonClass } from "@/components/ui/button";
import { BrandMark } from "./brand-mark";
import { SidebarNav } from "./sidebar";
import { logoutAction } from "@/app/login/actions";

type Props = {
  groups: NavGroup[];
  user: { full_name: string; role_name: string; email: string | null };
  businessDate: string;
  demo: boolean;
  canCreate: boolean;
  searchHref: string | null;
};

export function Topbar({ groups, user, businessDate, demo, canCreate, searchHref }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loggingOut, startLogout] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);

  // Atajos: "/" busca un dominio · Alt+N nueva verificación.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
      if (e.key === "/" && !typing && searchRef.current) {
        e.preventDefault();
        searchRef.current.focus();
      } else if (e.altKey && (e.key === "n" || e.key === "N") && canCreate) {
        e.preventDefault();
        router.push("/verificaciones/nueva");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, canCreate]);

  const initials = user.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-[2px] lg:px-6">
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Trigger className="-ml-1 inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-ink-soft hover:bg-line-soft lg:hidden" aria-label="Abrir menú">
          <Menu className="size-5" />
        </D.Trigger>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-ink/35 lg:hidden" />
          <D.Content className="fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col bg-surface shadow-[var(--shadow-pop)] focus:outline-none lg:hidden">
            <D.Title className="sr-only">Menú principal</D.Title>
            <D.Description className="sr-only">Navegación entre módulos</D.Description>
            <div className="flex h-14 shrink-0 items-center justify-between px-5">
              <BrandMark />
              <D.Close className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-line-soft" aria-label="Cerrar menú">
                <X className="size-5" />
              </D.Close>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SidebarNav groups={groups} onNavigate={() => setOpen(false)} />
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
      <span className="lg:hidden">
        <BrandMark compact />
      </span>

      {searchHref && (
        <form
          role="search"
          className="relative hidden max-w-xs flex-1 md:block"
          onSubmit={(e) => {
            e.preventDefault();
            const q = normalizePlate(searchRef.current?.value ?? "");
            if (q) router.push(`${searchHref}?q=${encodeURIComponent(q)}`);
          }}
        >
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            ref={searchRef}
            name="q"
            aria-label="Buscar por dominio"
            placeholder="Buscar dominio"
            autoComplete="off"
            className="h-9 w-full rounded-md border border-line bg-canvas pl-8 pr-9 font-mono text-[13px] uppercase tracking-wide text-ink placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-faint hover:border-line-strong focus:border-brand focus:bg-surface focus:outline-none focus:ring-[3px] focus:ring-brand/15"
          />
          <span className="kbd absolute right-2 top-1/2 -translate-y-1/2" aria-hidden>
            /
          </span>
        </form>
      )}

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {demo && (
          <span className="hidden items-center gap-1.5 rounded-[4px] border border-warn/30 bg-warn-soft px-2 py-1 text-xs font-medium text-warn sm:inline-flex" title="Base de datos local de demostración: los datos son ficticios y se reinician con el servidor">
            <span className="size-1.5 rounded-full bg-warn" aria-hidden />
            Modo demostración
          </span>
        )}
        <span className="num hidden text-xs text-ink-subtle xl:inline" title="Fecha operativa de la planta">
          Jornada {formatDate(businessDate)}
        </span>
        {canCreate && (
          <Link href="/verificaciones/nueva" className={buttonClass("primary", "md")} title="Nueva verificación (Alt+N)">
            <Plus className="size-4" aria-hidden />
            <span className="hidden sm:inline">Nueva verificación</span>
          </Link>
        )}
        <M.Root>
          <M.Trigger className="flex h-9 cursor-pointer items-center gap-2 rounded-md pl-1 pr-1.5 hover:bg-line-soft" aria-label="Menú de usuario">
            <span className="flex size-7 items-center justify-center rounded-full bg-ink-2 text-[11px] font-semibold text-white">{initials}</span>
            <span className="hidden flex-col items-start leading-tight md:flex">
              <span className="text-[13px] font-medium text-ink">{user.full_name}</span>
              <span className="text-[11px] text-ink-subtle">{user.role_name}</span>
            </span>
            <ChevronDown className="size-3.5 text-ink-faint" aria-hidden />
          </M.Trigger>
          <M.Portal>
            <M.Content align="end" sideOffset={6} className="z-50 min-w-56 rounded-lg border border-line bg-surface p-1 shadow-[var(--shadow-pop)]">
              <div className="px-2.5 py-2">
                <p className="text-sm font-medium text-ink">{user.full_name}</p>
                <p className="text-xs text-ink-subtle">{user.email ?? user.role_name}</p>
              </div>
              <M.Separator className="my-1 h-px bg-line-soft" />
              {/* El ítem del menú se desmonta al seleccionarse: la acción se invoca directamente, no con un <form>. */}
              <M.Item
                onSelect={() => startLogout(() => logoutAction())}
                disabled={loggingOut}
                className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm text-ink-soft outline-none hover:bg-line-soft data-[highlighted]:bg-line-soft"
              >
                <LogOut className="size-4" aria-hidden /> {loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
              </M.Item>
            </M.Content>
          </M.Portal>
        </M.Root>
      </div>
    </header>
  );
}
