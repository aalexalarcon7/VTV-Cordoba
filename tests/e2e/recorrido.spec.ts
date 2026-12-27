import { expect, test } from "@playwright/test";
import { enter, login, openDocument, payCash, recordResult, submitEntry } from "./helpers";

test("aprobado: ingreso, resultado, cobro, certificado y oblea", async ({ page }) => {
  await login(page, "trabajador");
  await enter(page, { plate: "AF100AA", doc: "40100001", owner: "Titular Uno" });
  await recordResult(page, "Aprobado");
  await payCash(page);
  await expect(page.getByText("Sin imprimir")).toBeVisible();
  await expect(page.getByText("Sin perforar")).toBeVisible();

  const certificate = await openDocument(page, "Imprimir");
  await expect(certificate.getByText("Titular Uno").first()).toBeVisible();
  await certificate.getByRole("button", { name: "Imprimir frente" }).click();
  // Un trabajador imprime una vez; reimprimir requiere permiso.
  await expect(certificate.getByRole("button", { name: "Reimprimir frente" })).toBeDisabled();
  await certificate.getByRole("button", { name: "Imprimir dorso" }).click();
  await expect(certificate.getByRole("button", { name: "Reimprimir dorso" })).toBeDisabled();

  const sticker = await openDocument(page, "Perforar");
  await expect(sticker.getByText(/Perforá el mes \d+ y el año \d{4}/)).toBeVisible();
  await sticker.getByRole("button", { name: "Ya la perforé" }).click();
  await expect(sticker.getByText("Lista", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText("Impreso 1 vez")).toBeVisible();
  await expect(page.getByText("Lista", { exact: true })).toBeVisible();
});

test("condicional: vuelve a reinspección, corrige el defecto y se emite la documentación", async ({ page }) => {
  await login(page, "trabajador");
  await enter(page, { plate: "AF100AB", doc: "40100002", owner: "Titular Dos" });
  await page.getByRole("radio", { name: "Condicional" }).click();
  await page.getByLabel("Defectos detectados").fill("FRE-01");
  await page.getByLabel("Defectos detectados").press("Enter");
  await page.getByRole("button", { name: "Registrar resultado" }).click();
  await payCash(page);

  await page.goto("/verificaciones/nueva");
  await page.getByLabel("Patente").fill("AF100AB");
  await page.getByLabel("Patente").press("Enter");
  await expect(page.getByText("Reinspección disponible")).toBeVisible();
  await expect(page.getByLabel("Nombre y apellido / razón social")).toHaveValue("Titular Dos");
  await submitEntry(page);
  await expect(page.getByRole("heading", { name: /Reinspección/ })).toBeVisible();
  await page.getByRole("radio", { name: "Aprobado" }).click();
  await page.getByRole("group", { name: "Defectos de la verificación de origen" }).getByRole("checkbox").check();
  await page.getByRole("button", { name: "Registrar resultado" }).click();
  // En la demo, la reinspección de un condicional no se cobra.
  await page.getByRole("button", { name: "Finalizar y emitir documentación" }).click();
  await expect(page.getByText("Finalizada", { exact: true })).toBeVisible();
  await expect(page.getByText("Sin perforar")).toBeVisible();
});

test("corrección después de imprimir: se anula el certificado y el reemplazo sale corregido", async ({ page }) => {
  await login(page, "gerente");
  const url = await enter(page, { plate: "AF100AC", doc: "40100003", owner: "Nombre Mal" });
  await recordResult(page, "Aprobado");
  await payCash(page);
  const number = (await page.getByRole("heading", { level: 1 }).innerText()).match(/\d+/)![0];
  await page.goto("/caja");
  await expect(page.getByRole("row", { name: new RegExp(`N° ${number}\\b`) })).toContainText("45.000");
  await page.goto(url);

  const first = await openDocument(page, "Imprimir");
  await first.getByRole("button", { name: "Imprimir frente" }).click();
  await expect(first.getByRole("button", { name: "Reimprimir frente" })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Corregir datos" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre y apellido / razón social").fill("Nombre Bien");
  await dialog.getByLabel("Motivo de la corrección").fill("Error de tipeo");
  await dialog.getByRole("button", { name: "Guardar corrección" }).click();
  await expect(page.getByText("Se imprimió con los datos anteriores")).toBeVisible();

  await page.getByRole("link", { name: "Ir a anularlo" }).click();
  await page.getByRole("row", { name: /Formulario/ }).getByRole("button", { name: "Anular" }).click();
  await dialog.getByLabel(/Motivo/).fill("Datos corregidos");
  await dialog.getByLabel(/reemplazo|reemitir|nuevo/i).check();
  await dialog.getByRole("button", { name: /Anular/ }).click();
  await expect(dialog).toBeHidden();

  await page.goto(url);
  await expect(page.getByText("Anulado", { exact: true })).toBeVisible();
  await expect(page.getByText("Se imprimió con los datos anteriores")).toBeHidden();
  const replacement = await openDocument(page, "Imprimir");
  await expect(replacement.getByText("Nombre Bien").first()).toBeVisible();
  await expect(replacement.getByText("Nombre Mal")).toHaveCount(0);
});

test("un trabajador no entra a las pantallas de gestión", async ({ page }) => {
  await login(page, "trabajador");
  for (const path of ["/caja", "/reportes", "/sueldos", "/usuarios", "/configuracion", "/cierre-mes"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/sin-acceso/);
  }
});

test("carga lotes con los opcionales vacíos y el mismo rango para certificados y obleas", async ({ page }) => {
  await login(page, "jefe");
  await page.goto("/configuracion/documentos");
  for (const [index, code] of ["PRUEBA-FORM", "PRUEBA-OBLEA"].entries()) {
    await page.getByRole("button", { name: "Cargar lote" }).nth(index).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Código del lote").fill(code);
    await dialog.getByLabel("Número inicial").fill("900001");
    await dialog.getByLabel("Número final").fill("900050");
    await dialog.getByRole("button", { name: "Guardar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(code)).toBeVisible();
  }
});
