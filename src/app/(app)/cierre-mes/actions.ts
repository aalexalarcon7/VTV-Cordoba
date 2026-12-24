"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rpc, runAction, type ActionResult, type RpcName } from "@/server/rpc";

const month = z.iso.date("Elegí un mes.");
const closeSchema = z.object({ month });
const reopenSchema = z.object({ month, reason: z.string().trim().min(5, "Contá brevemente el motivo.").max(300) });

async function run(fn: RpcName, schema: z.ZodType<Record<string, unknown>>, input: unknown): Promise<ActionResult<unknown>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "VALIDACION", error: parsed.error.issues[0]!.message };
  const res = await runAction(() => rpc(fn, parsed.data));
  if (res.ok) revalidatePath("/cierre-mes");
  return res;
}

export const closeMonthAction = async (input: unknown) => run("period_close_month", closeSchema, input);
export const reopenMonthAction = async (input: unknown) => run("period_reopen_month", reopenSchema, input);
