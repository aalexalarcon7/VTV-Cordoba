"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card, CardHeader } from "@/components/ui/display";
import { useToast } from "@/components/ui/toast";
import { uploadPhotoAction } from "../actions";

const MAX_SIDE = 1280;
const MAX_BYTES = 800_000;

/** Achica la foto en el dispositivo: alcanza para imprimir y sube rápido. */
async function toJpeg(file: File): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  for (const quality of [0.82, 0.65, 0.45]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("too-large");
}

export function PhotoCard({ inspectionId, photoId, canEdit }: { inspectionId: string; photoId: string | null; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function upload(file: File) {
    setError(null);
    start(async () => {
      let blob: Blob;
      try {
        blob = await toJpeg(file);
      } catch {
        return setError("No se pudo leer la imagen. Probá con una foto JPG o PNG.");
      }
      const form = new FormData();
      form.set("id", inspectionId);
      form.set("photo", blob, "foto.jpg");
      const res = await uploadPhotoAction(form);
      if (!res.ok) return setError(res.error);
      toast.success("Foto guardada");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader title="Foto del vehículo" description="Sale en el dorso del certificado" />
      <div className="flex flex-col gap-3 p-4">
        {photoId ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto privada servida con la sesión
          <img src={`/verificaciones/${inspectionId}/foto?v=${photoId}`} alt="Foto del vehículo" className="aspect-[3/2] w-full rounded-md border border-line object-cover" />
        ) : (
          <div className="flex aspect-[3/2] w-full items-center justify-center rounded-md border border-dashed border-line-strong text-sm text-ink-subtle">Sin foto</div>
        )}
        {canEdit && (
          <>
            <input
              ref={input}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-label="Foto del vehículo"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) upload(file);
              }}
            />
            <Button variant="secondary" icon={<Camera className="size-4" />} loading={pending} onClick={() => input.current?.click()}>
              {photoId ? "Cambiar foto" : "Sacar o elegir foto"}
            </Button>
          </>
        )}
        {error && <Alert tone="bad">{error}</Alert>}
      </div>
    </Card>
  );
}
