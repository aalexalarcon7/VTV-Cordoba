"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult } from "@/server/rpc";

const printSchema = z.object({ id: z.uuid(), side: z.enum(["frente", "dorso"]).optional(), reason: z.string().trim().max(200).optional() });
const annulSchema = z.object({ id: z.uuid(), reason: z.string().trim().min(5, "Describí el motivo.").max(300), reissue: z.boolean() });

export async function registerPrintAction(input: unknown): Promise<ActionResult<unknown>> {
  const parsed = printSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: "Datos inválidos." };
  const res = await runAction(() => rpc("document_register_print", parsed.data));
  if (res.ok) revalidatePath("/documentos");
  return res;
}

export async function annulDocumentAction(input: unknown): Promise<ActionResult<{ new_document: { id: string; full_number: string } | null }>> {
  const parsed = annulSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc<{ new_document: { id: string; full_number: string } | null }>("document_annul", parsed.data));
  if (res.ok) revalidatePath("/", "layout");
  return res;
}
