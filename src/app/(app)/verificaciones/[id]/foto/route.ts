import { AppError } from "@/server/rpc";
import { readInspectionPhoto } from "@/server/photos";

export async function GET(_request: Request, { params }: RouteContext<"/verificaciones/[id]/foto">) {
  const { id } = await params;
  try {
    const bytes = await readInspectionPhoto(id);
    if (!bytes) return new Response(null, { status: 404 });
    return new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AppError) return new Response(null, { status: 404 });
    throw e;
  }
}
