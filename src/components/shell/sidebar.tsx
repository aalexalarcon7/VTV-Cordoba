"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Archive, Banknote, BookOpen, CalendarClock, Car, ChartColumn, CircleCheck, Clock, Gauge, History, MessageCircle,
  Plus, Receipt, Repeat, Settings, ShieldCheck, Stamp, Tag, Users, Wallet, type LucideIcon,
  Lock,
} from "lucide-react";
import type { NavGroup } from "@/lib/navigation";
import { cn } from "@/lib/format";
import { BrandMark } from "./brand-mark";

const ICONS: Record<string, LucideIcon> = {
  gauge: Gauge, plus: Plus, car: Car, clock: Clock, repeat: Repeat, stamp: Stamp, wallet: Wallet, receipt: Receipt,
  book: BookOpen, calendar: CalendarClock, history: History, chart: ChartColumn, archive: Archive, users: Users,
  check: CircleCheck, banknote: Banknote, tag: Tag, shield: ShieldCheck, message: MessageCircle, settings: Settings, lock: Lock,
};

function activeHref(pathname: string, groups: NavGroup[]) {
  let best = "";
  for (const g of groups)
    for (const it of g.items) {
      const match = it.href === "/" ? pathname === "/" : pathname === it.href || pathname.startsWith(it.href + "/");
      if (match && it.href.length > best.length) best = it.href;
    }
  return best;
}

export function SidebarNav({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const current = activeHref(pathname, groups);
  return (
    <nav aria-label="Principal" className="flex flex-col gap-5 px-3 pb-6 pt-1">
      {groups.map((g) => (
        <div key={g.label}>
          <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-faint">{g.label}</p>
          <ul className="flex flex-col gap-px">
            {g.items.map((it) => {
              const Icon = ICONS[it.icon] ?? Gauge;
              const active = it.href === current;
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] transition-colors duration-100",
                      active ? "bg-brand-soft font-medium text-brand-deep" : "text-ink-soft hover:bg-line-soft hover:text-ink",
                    )}
                  >
                    {active && <span className="absolute -left-3 top-1.5 h-5 w-[3px] rounded-r bg-brand" aria-hidden />}
                    <Icon className={cn("size-4 shrink-0", active ? "text-brand" : "text-ink-subtle group-hover:text-ink-soft")} strokeWidth={1.9} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{it.label}</span>
                    {it.status === "prototipo" && (
                      <span className="rounded-[3px] border border-dashed border-ink-faint/70 px-1 text-[10px] font-medium leading-4 text-ink-faint" title="Módulo en etapa de prototipo">
                        Proto
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ groups }: { groups: NavGroup[] }) {
  return (
    <aside className="no-print sticky top-0 hidden h-dvh w-[244px] shrink-0 flex-col border-r border-line bg-surface lg:flex">
      <div className="flex h-14 shrink-0 items-center px-5">
        <BrandMark />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <SidebarNav groups={groups} />
      </div>
    </aside>
  );
}
