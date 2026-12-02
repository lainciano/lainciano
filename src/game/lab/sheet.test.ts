import { describe, expect, it } from "vitest";
import { CELL_H, CELL_W, sheetLayout } from "./sheet";

describe("sheetLayout", () => {
  it("uma célula por modelo, em linhas de 4, sem sobreposição", () => {
    const l = sheetLayout(10, 4);
    expect(l.rows).toBe(3);
    expect(l.width).toBe(4 * CELL_W);
    expect(l.height).toBe(3 * CELL_H);
    expect(l.at(0)).toEqual({ x: 0, y: 0 });
    expect(l.at(5)).toEqual({ x: CELL_W, y: CELL_H });
    expect(l.at(9).y).toBe(2 * CELL_H);
  });
  it("menos modelos que colunas: encolhe a grade", () => {
    expect(sheetLayout(2, 4).cols).toBe(2);
  });
});
