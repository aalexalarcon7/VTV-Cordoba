/** Abre el diálogo de impresión con un solo lado visible (ver globals.css). */
export function printSide(side: "front" | "back") {
  document.body.dataset.printSide = side;
  window.print();
}
