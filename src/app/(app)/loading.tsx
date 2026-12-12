import { Skeleton } from "@/components/ui/display";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Cargando">
      <Skeleton className="mb-2 h-7 w-56" />
      <Skeleton className="mb-6 h-4 w-80" />
      <Skeleton className="mb-5 h-24 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
