/** Fuera de los formularios para poder usarlo también en el servidor. */
export const FREQUENCIES: Record<number, string> = {
  1: "Todos los meses",
  2: "Cada 2 meses",
  3: "Cada 3 meses",
  4: "Cada 4 meses",
  6: "Cada 6 meses",
  12: "Una vez por año",
};
export const frequencyLabel = (months: number) => FREQUENCIES[months] ?? `Cada ${months} meses`;
