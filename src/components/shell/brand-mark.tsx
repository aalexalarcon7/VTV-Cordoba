import Image from "next/image";
import { BRAND } from "@/config/brand";

/** Monograma provisorio con forma de chapa (reemplazable por el logo real). */
export function BrandMark({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      {BRAND.logoSrc ? (
        <Image src={BRAND.logoSrc} alt="" width={28} height={28} className="size-7 rounded" />
      ) : (
        <span className="flex h-7 w-9 flex-col overflow-hidden rounded-[4px] border border-ink-2 bg-white" aria-hidden>
          <span className="h-[4px] bg-brand" />
          <span className="flex flex-1 items-center justify-center font-mono text-[10px] font-semibold tracking-[0.08em] text-ink">{BRAND.shortName}</span>
        </span>
      )}
      {!compact && (
        <span className="flex flex-col leading-tight">
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-ink">{BRAND.name}</span>
          <span className="text-[11px] text-ink-subtle">{BRAND.descriptor}</span>
        </span>
      )}
    </span>
  );
}
