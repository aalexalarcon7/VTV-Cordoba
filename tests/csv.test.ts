import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";

describe("toCsv", () => {
  it("usa BOM, punto y coma y coma decimal", () => {
    expect(toCsv([["Fecha", "Total"], ["01/12/2026", -1234.5], [null, 0]])).toBe("\uFEFFFecha;Total\r\n01/12/2026;-1234,5\r\n;0\r\n");
  });
  it("escapa comillas y separadores, y neutraliza fórmulas en textos", () => {
    expect(toCsv([['Papel; "A4"', "=1+1", "-x"]])).toBe("\uFEFF\"Papel; \"\"A4\"\"\";'=1+1;'-x\r\n");
  });
});
