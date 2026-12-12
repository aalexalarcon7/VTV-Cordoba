import { requireSession } from "@/server/auth/session";
import { ToastProvider } from "@/components/ui/toast";

/** Layout sin navegación para previsualizar e imprimir documentos. */
export default async function PrintLayout({ children }: LayoutProps<"/">) {
  await requireSession();
  return (
    <ToastProvider>
      <div className="min-h-dvh bg-[#e9e9e4] print:bg-white">{children}</div>
    </ToastProvider>
  );
}
