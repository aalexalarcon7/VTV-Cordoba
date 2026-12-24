"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/display";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { displayPlate } from "@/lib/format";
import { correctInspectionAction } from "../actions";
import { DriverFields, OwnerFields, VehicleFields, type Driver, type Owner, type Vehicle } from "../data-fields";
import type { InspectionDetail } from "../types";

function initial(detail: InspectionDetail): { vehicle: Vehicle; owner: Owner; driver: Driver | null } {
  const v = detail.vehicle;
  const o = detail.owner;
  // Si coincide con la del vehículo se deja vacía: así acompaña a la marca al corregirla.
  const ownBrand = (b?: string | null) => (b && b !== v.brand ? b : "");
  return {
    vehicle: {
      brand: v.brand ?? "",
      model: v.model ?? "",
      year: v.year ? String(v.year) : "",
      chassis_number: v.chassis_number ?? "",
      engine_number: v.engine_number ?? "",
      engine_brand: ownBrand(v.engine_brand),
      body_brand: ownBrand(v.body_brand),
      body_type: v.body_type ?? "",
      fuel: v.fuel ?? "",
    },
    owner: {
      doc_type: o?.doc_type ?? "DNI",
      doc_number: o?.doc_number ?? "",
      full_name: o?.full_name ?? "",
      phone: o?.phone ?? "",
      email: o?.email ?? "",
      address: o?.address ?? "",
      city: o?.city ?? "",
      province: o?.province ?? "",
      postal_code: o?.postal_code ?? "",
    },
    driver: detail.inspection.driver_name ? { full_name: detail.inspection.driver_name, doc_number: detail.inspection.driver_doc ?? "" } : null,
  };
}

export function CorrectButton({ detail }: { detail: InspectionDetail }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(() => initial(detail));
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const finalized = detail.inspection.status === "finalizada";

  function submit() {
    setErrors({});
    setError(null);
    start(async () => {
      const res = await correctInspectionAction({ id: detail.inspection.id, vehicle: data.vehicle, owner: data.owner, driver: data.driver ?? undefined, reason });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        return setError(res.error);
      }
      setOpen(false);
      toast.success("Datos corregidos", res.data.outdated > 0 ? "El certificado impreso tiene los datos anteriores: anulalo y emití otro." : undefined);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        icon={<Pencil className="size-4" />}
        onClick={() => {
          setData(initial(detail));
          setReason("");
          setErrors({});
          setError(null);
          setOpen(true);
        }}
      >
        Corregir datos
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="lg"
        title={`Corregir datos de ${displayPlate(detail.vehicle.plate)}`}
        description="Queda registrado qué cambió y quién lo hizo. Si la patente está mal, anulá la verificación y cargala de nuevo."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={pending} onClick={submit}>
              Guardar corrección
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <section>
            <h3 className="mb-3 text-[13px] font-semibold text-ink">Titular</h3>
            <OwnerFields value={data.owner} onChange={(owner) => setData({ ...data, owner })} errors={errors} />
            <DriverFields value={data.driver} onChange={(driver) => setData({ ...data, driver })} errors={errors} />
          </section>
          <section>
            <h3 className="mb-3 text-[13px] font-semibold text-ink">Vehículo</h3>
            <VehicleFields value={data.vehicle} onChange={(vehicle) => setData({ ...data, vehicle })} errors={errors} />
          </section>
          <Field label="Motivo de la corrección" required={finalized} error={errors.reason}>
            {(p) => <Input {...p} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Ej.: error de tipeo en el apellido" />}
          </Field>
          {error && <Alert tone="bad">{error}</Alert>}
        </div>
      </Dialog>
    </>
  );
}
