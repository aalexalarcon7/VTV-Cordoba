import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { dataMode, supabaseConfig } from "@/lib/mode";
import { AppError, rpc } from "./rpc";

/**
 * Fotos de vehículos en un bucket privado de Supabase Storage. Se usa la clave
 * de servicio solo después de que una RPC, con la sesión de quien lo pide,
 * autorizó la operación. En la demo quedan en memoria.
 */
const BUCKET = "verificaciones";
const g = globalThis as typeof globalThis & { __vtvDemoPhotos?: Map<string, Uint8Array> };
const demoPhotos = () => (g.__vtvDemoPhotos ??= new Map());

function bucket() {
  const config = supabaseConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !key) throw new AppError("FALTA_CONFIGURACION", "Falta cargar la clave de servicio de Supabase en el servidor.");
  return createClient(config.url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(BUCKET);
}

export async function saveInspectionPhoto(id: string, bytes: Uint8Array): Promise<void> {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new AppError("PARAMETRO_INVALIDO", "El archivo no es una foto JPG.");
  await rpc("inspection_photo_authorize", { id });
  const path = `${id}/${randomUUID()}.jpg`;
  const demo = dataMode() === "demo";
  if (demo) demoPhotos().set(path, bytes);
  else {
    const { error } = await bucket().upload(path, bytes, { contentType: "image/jpeg" });
    if (error) {
      console.error("[fotos] subida", error.message);
      throw new AppError("ERROR_PROVEEDOR", "No se pudo guardar la foto. Intentá de nuevo.");
    }
  }
  try {
    await rpc("inspection_photo_add", { id, path, size: bytes.length });
  } catch (e) {
    // Sin registro en la base el archivo quedaría huérfano.
    if (demo) demoPhotos().delete(path);
    else await bucket().remove([path]);
    throw e;
  }
}

export async function readInspectionPhoto(id: string): Promise<Uint8Array | null> {
  const { path } = await rpc<{ path: string }>("inspection_photo_get", { id });
  if (dataMode() === "demo") return demoPhotos().get(path) ?? null;
  const { data, error } = await bucket().download(path);
  if (error) {
    console.error("[fotos] lectura", error.message);
    return null;
  }
  return new Uint8Array(await data.arrayBuffer());
}
