"use server";

import { revalidatePath } from "next/cache";
import { saveInspectionPhoto } from "@/server/photos";
import { rpc, runAction, type ActionResult } from "@/server/rpc";
import {
  annulSchema,
  correctInspectionSchema,
  createInspectionSchema,
  fieldErrors,
  finalizeSchema,
  plateSchema,
  recordResultSchema,
} from "@/lib/validation/inspection";
import type { VehicleLookup } from "./types";

function invalid(fields: Record<string, string>): ActionResult<never> {
  return { ok: false, code: "VALIDACION", error: "Revisá los datos marcados.", fieldErrors: fields };
}

export async function lookupVehicleAction(plate: string): Promise<ActionResult<VehicleLookup>> {
  const parsed = plateSchema.safeParse(plate);
  if (!parsed.success) return invalid({ plate: parsed.error.issues[0]!.message });
  return runAction(() => rpc<VehicleLookup>("vehicle_lookup", { plate: parsed.data }));
}

export async function createInspectionAction(input: unknown): Promise<ActionResult<{ id: string; number: number }>> {
  const parsed = createInspectionSchema.safeParse(input);
  if (!parsed.success) return invalid(fieldErrors(parsed.error));
  const result = await runAction(() => rpc<{ id: string; number: number }>("inspection_create", parsed.data));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function recordResultAction(input: unknown): Promise<ActionResult<unknown>> {
  const parsed = recordResultSchema.safeParse(input);
  if (!parsed.success) return invalid(fieldErrors(parsed.error));
  const result = await runAction(() => rpc("inspection_record_result", parsed.data));
  if (result.ok) revalidatePath(`/verificaciones/${parsed.data.id}`);
  return result;
}

export async function correctInspectionAction(input: unknown): Promise<ActionResult<{ changes: number; outdated: number }>> {
  const parsed = correctInspectionSchema.safeParse(input);
  if (!parsed.success) return invalid(fieldErrors(parsed.error));
  const result = await runAction(() => rpc<{ changes: number; outdated: number }>("inspection_correct", parsed.data));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export type FinalizeResult = { inspection_id: string; payment_id: string | null; documents: { id: string; kind: string; kind_name: string; full_number: string }[] };

export async function finalizeAction(input: unknown): Promise<ActionResult<FinalizeResult>> {
  const parsed = finalizeSchema.safeParse(input);
  if (!parsed.success) return invalid(fieldErrors(parsed.error));
  const result = await runAction(() => rpc<FinalizeResult>("inspection_finalize", parsed.data));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function annulAction(input: unknown): Promise<ActionResult<unknown>> {
  const parsed = annulSchema.safeParse(input);
  if (!parsed.success) return invalid(fieldErrors(parsed.error));
  const result = await runAction(() => rpc("inspection_annul", parsed.data));
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function uploadPhotoAction(form: FormData): Promise<ActionResult<unknown>> {
  const id = form.get("id");
  const photo = form.get("photo");
  if (typeof id !== "string" || !(photo instanceof Blob) || photo.size === 0 || photo.size > 1_000_000) {
    return { ok: false, code: "VALIDACION", error: "La foto no es válida o es demasiado grande." };
  }
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const result = await runAction(() => saveInspectionPhoto(id, bytes));
  if (result.ok) revalidatePath(`/verificaciones/${id}`);
  return result;
}
