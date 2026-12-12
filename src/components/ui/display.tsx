import type { ReactNode } from "react";
import { AlertTriangle, CircleAlert, Info, FlaskConical } from "lucide-react";
import { cn, displayPlate } from "@/lib/format";
import { INSPECTION_RESULT, INSPECTION_STATUS, type Tone } from "@/lib/domain/labels";

export function Card({ className, children, as: As = "section" }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" }) {
  return <As className={cn("rounded-lg border border-line bg-surface shadow-[var(--shadow-card)]", className)}>{children}</As>;
}

export function CardHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={cn("flex items-start justify-between gap-4 border-b border-line-soft px-4 py-3", className)}>
      <div className="min-w-0">
        <h2 className="text-[13px] font-semibold tracking-[-0.005em] text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-ink-subtle">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-medium text-ink-subtle">{eyebrow}</div>}
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.015em] text-ink text-balance">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-muted text-pretty">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const toneClass: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok ring-ok/20",
  warn: "bg-warn-soft text-warn ring-warn/20",
  bad: "bg-bad-soft text-bad ring-bad/20",
  info: "bg-info-soft text-info ring-info/20",
  brand: "bg-brand-soft text-brand-deep ring-brand/20",
  neutral: "bg-line-soft text-ink-soft ring-ink/10",
  muted: "bg-transparent text-ink-subtle ring-line-strong line-through decoration-ink-faint",
};

export function Badge({ tone = "neutral", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-[4px] px-2 text-xs font-medium ring-1 ring-inset", toneClass[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export function ResultBadge({ result }: { result: string | null | undefined }) {
  if (!result) return <span className="text-ink-faint">—</span>;
  const r = INSPECTION_RESULT[result as keyof typeof INSPECTION_RESULT];
  return r ? <Badge tone={r.tone} dot>{r.label}</Badge> : <Badge>{result}</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  const s = INSPECTION_STATUS[status as keyof typeof INSPECTION_STATUS];
  return s ? <Badge tone={s.tone}>{s.label}</Badge> : <Badge>{status}</Badge>;
}

/** Dominio con estética de chapa Mercosur (banda superior). */
export function Plate({ plate, size = "md", className }: { plate: string | null | undefined; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex flex-col overflow-hidden rounded-[4px] border border-ink-2/80 bg-white align-middle font-mono font-semibold leading-none text-ink shadow-[0_1px_0_rgb(0_0_0/0.04)]",
        size === "sm" && "text-[12px]",
        size === "md" && "text-[13.5px]",
        size === "lg" && "rounded-[6px] text-[26px]",
        className,
      )}
    >
      <span className={cn("block bg-[#1f4fa3]", size === "lg" ? "h-[7px]" : "h-[3px]")} aria-hidden />
      <span className={cn("block whitespace-nowrap tracking-[0.06em]", size === "lg" ? "px-4 py-2" : "px-1.5 py-[3px]")}>{displayPlate(plate)}</span>
    </span>
  );
}

export function StatTile({
  label,
  value,
  detail,
  tone,
  className,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: "ok" | "warn" | "bad";
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 px-4 py-3.5", className)}>
      <span className="flex items-center gap-1.5 text-xs font-medium text-ink-subtle">
        {tone && <span className={cn("size-2 rounded-[2px]", tone === "ok" && "bg-ok", tone === "warn" && "bg-warn", tone === "bad" && "bg-bad")} aria-hidden />}
        {label}
      </span>
      <span className="num truncate text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">{value}</span>
      {detail && <span className="truncate text-xs text-ink-subtle">{detail}</span>}
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && <div className="mb-3 text-ink-faint">{icon}</div>}
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-subtle text-pretty">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "info", title, children, action }: { tone?: "info" | "warn" | "bad"; title?: string; children?: ReactNode; action?: ReactNode }) {
  const Icon = tone === "bad" ? CircleAlert : tone === "warn" ? AlertTriangle : Info;
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-md border px-3.5 py-3 text-sm",
        tone === "info" && "border-info/20 bg-info-soft text-info",
        tone === "warn" && "border-warn/25 bg-warn-soft text-warn",
        tone === "bad" && "border-bad/25 bg-bad-soft text-bad",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-ink-soft">
        {title && <p className={cn("font-medium", tone === "info" && "text-info", tone === "warn" && "text-warn", tone === "bad" && "text-bad")}>{title}</p>}
        {children && <div className={cn(title && "mt-0.5")}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** Marca explícita de módulos que todavía son prototipo (sin lógica real). */
export function PrototypeNotice({ children }: { children?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start gap-3 rounded-md border border-dashed border-ink-faint/60 bg-surface px-3.5 py-3 text-sm">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />
      <div className="text-ink-muted">
        <span className="font-medium text-ink">Prototipo.</span> {children ?? "Estructura visual del módulo; la lógica se implementa en una próxima etapa."}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-line-soft", className)} aria-hidden />;
}

export function DefinitionList({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(0,9rem)_1fr] gap-x-4 gap-y-2.5 text-sm", className)}>
      {items.map((it) => (
        <div key={it.label} className="contents">
          <dt className="text-ink-subtle">{it.label}</dt>
          <dd className="min-w-0 break-words text-ink">{it.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
