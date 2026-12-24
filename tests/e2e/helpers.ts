import { expect, type Page } from "@playwright/test";

export const PROFILES = { jefe: "Laura Méndez", gerente: "Diego Ferreyra", trabajador: "Sofía Paz" } as const;

/** Entra con un perfil de la demo; corta la prueba si no es la demo. */
export async function login(page: Page, profile: keyof typeof PROFILES) {
  // La impresión abre un diálogo del sistema que bloquearía la prueba.
  await page.context().addInitScript(() => {
    window.print = () => {};
  });
  await page.context().clearCookies();
  await page.goto("/login");
  await expect(page.getByText("Modo demostración")).toBeVisible();
  await page.getByRole("button", { name: PROFILES[profile] }).click();
  await expect(page).toHaveURL("/");
}

export type Entry = { plate: string; doc: string; owner: string };

/** Ingresa un auto nuevo y queda en su ficha. Devuelve la dirección de la ficha. */
export async function enter(page: Page, { plate, doc, owner }: Entry) {
  await page.goto("/verificaciones/nueva");
  await page.getByLabel("Patente").fill(plate);
  await page.getByLabel("Patente").press("Enter");
  await expect(page.getByText("Vehículo sin antecedentes en la planta")).toBeVisible();
  await page.getByRole("radio", { name: /Automóvil particular/ }).click();
  await page.getByLabel("Marca", { exact: true }).fill("Marca");
  await page.getByLabel("Modelo").fill("Modelo");
  await page.getByLabel("Número de documento").fill(doc);
  await page.getByLabel("Nombre y apellido / razón social").fill(owner);
  return submitEntry(page);
}

export async function submitEntry(page: Page) {
  await page.getByRole("button", { name: /Ingresar a inspección/ }).click();
  await expect(page).toHaveURL(/\/verificaciones\/[0-9a-f-]{36}$/);
  return page.url();
}

export async function recordResult(page: Page, result: "Aprobado" | "Condicional" | "Rechazado") {
  await page.getByRole("radio", { name: result }).click();
  await page.getByRole("button", { name: "Registrar resultado" }).click();
}

export async function payCash(page: Page) {
  await page.getByRole("button", { name: "Efectivo" }).click();
  await page.getByRole("button", { name: "Cobrar y emitir documentación" }).click();
  await expect(page.getByText("Finalizada", { exact: true })).toBeVisible();
}

/** Abre un documento desde la ficha, en la pestaña nueva que usa la app. */
export async function openDocument(page: Page, button: "Imprimir" | "Perforar") {
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: button, exact: true }).click();
  return popup;
}
