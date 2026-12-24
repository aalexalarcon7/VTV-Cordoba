import { z } from "zod";
import { isValidPlate, normalizePlate } from "@/lib/format";

/** Esquemas compartidos cliente/servidor. La base vuelve a validar todo. */
const optional = <T extends z.ZodType<string>>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

export const plateSchema = z
  .string()
  .transform(normalizePlate)
  .refine(isValidPlate, "Dominio inválido (formatos: AA123BB, ABC123, A123BCD, 123ABC).");

/** Datos del vehículo, el titular y quien lo trae. */
const dataShape = {
  vehicle: z.object({
    brand: optional(z.string().max(60)),
    model: optional(z.string().max(60)),
    year: z.preprocess((v) => (v === "" || v === null ? undefined : Number(v)), z.number().int().min(1900).max(2100).optional()),
    chassis_number: optional(z.string().max(40)),
    engine_number: optional(z.string().max(40)),
    engine_brand: optional(z.string().max(60)),
    body_brand: optional(z.string().max(60)),
    body_type: optional(z.string().max(60)),
    fuel: optional(z.string().max(30)),
  }),
  owner: z.object({
    doc_type: z.enum(["DNI", "CUIT", "CUIL", "PASAPORTE", "OTRO"]),
    doc_number: z
      .string()
      .transform((v) => v.replace(/[^A-Za-z0-9]/g, "").toUpperCase())
      .pipe(z.string().min(4, "Documento inválido.").max(20, "Documento inválido.")),
    full_name: z.string().trim().min(2, "Ingresá el nombre del titular.").max(120),
    phone: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/[^\d+]/g, "") || undefined : v),
      z.string().regex(/^\+?\d{8,15}$/, "Teléfono inválido (solo números, con característica).").optional(),
    ),
    email: optional(z.email("Correo inválido.")),
    address: optional(z.string().max(160)),
    city: optional(z.string().max(80)),
    province: optional(z.string().max(80)),
    postal_code: optional(z.string().max(10)),
  }),
  driver: z
    .object({
      full_name: z.string().trim().min(2, "Ingresá el nombre de quien trae el vehículo.").max(120),
      doc_number: z.string().trim().min(4, "Documento inválido.").max(20, "Documento inválido."),
    })
    .optional(),
};

export const correctInspectionSchema = z.object({ id: z.uuid(), reason: optional(z.string().trim().max(300)), ...dataShape });

export const createInspectionSchema = z
  .object({
    plate: plateSchema,
    kind: z.enum(["inicial", "reinspeccion"]),
    parent_inspection_id: z.uuid().optional(),
    category_id: z.uuid("Seleccioná la categoría.").optional(),
    line_id: z.uuid().optional(),
    inspector_id: z.uuid().optional(),
    whatsapp_consent: z.boolean().optional(),
    ...dataShape,
  })
  .superRefine((v, ctx) => {
    if (v.kind === "inicial" && !v.category_id) ctx.addIssue({ code: "custom", path: ["category_id"], message: "Seleccioná la categoría." });
    if (v.kind === "reinspeccion" && !v.parent_inspection_id)
      ctx.addIssue({ code: "custom", path: ["kind"], message: "Falta la verificación de origen." });
    if (v.whatsapp_consent && !v.owner.phone)
      ctx.addIssue({ code: "custom", path: ["owner", "phone"], message: "Para avisos por WhatsApp cargá un teléfono." });
  });

export type CreateInspectionInput = z.input<typeof createInspectionSchema>;

export const recordResultSchema = z.object({
  id: z.uuid(),
  result: z.enum(["aprobado", "condicional", "rechazado"]),
  observations: optional(z.string().max(1000)),
  defects: z.array(z.object({ catalog_id: z.uuid().optional(), description: optional(z.string().max(300)) })).max(50),
  resolved_defect_ids: z.array(z.uuid()).max(50).default([]),
});

export const finalizeSchema = z.object({
  id: z.uuid(),
  idempotency_key: z.uuid(),
  lines: z
    .array(
      z.object({
        method_id: z.uuid(),
        plan_id: z.uuid().optional(),
        customer_account_id: z.uuid().optional(),
        amount_cents: z.number().int().positive("Importe inválido."),
        reference: optional(z.string().max(80)),
      }),
    )
    .max(6),
});

export const annulSchema = z.object({ id: z.uuid(), reason: z.string().trim().min(5, "Describí el motivo (mínimo 5 caracteres).").max(300) });

/** Primer mensaje por campo (para mostrar junto a cada input). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
