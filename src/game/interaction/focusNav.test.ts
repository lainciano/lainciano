import { describe, expect, it } from "vitest";
import { moveFocus } from "./focusNav";

const row = [
  { id: "a", right: "b" },
  { id: "b", left: "a", right: "c", down: "z" },
  { id: "c", left: "b" },
  { id: "z", up: "b" },
];

describe("focusNav", () => {
  it("anda pelas vizinhas e para na borda", () => {
    expect(moveFocus(row, "a", 1, 0)).toBe("b");
    expect(moveFocus(row, "b", 1, 0)).toBe("c");
    expect(moveFocus(row, "c", 1, 0)).toBe("c");
    expect(moveFocus(row, "a", -1, 0)).toBe("a");
  });
  it("cima e baixo", () => {
    expect(moveFocus(row, "b", 0, -1)).toBe("z");
    expect(moveFocus(row, "z", 0, 1)).toBe("b");
    expect(moveFocus(row, "a", 0, 1)).toBe("a");
  });
  it("vizinha inexistente ou peça desconhecida não quebra", () => {
    expect(moveFocus([{ id: "a", right: "x" }], "a", 1, 0)).toBe("a");
    expect(moveFocus(row, "nada", 1, 0)).toBe("a");
    expect(moveFocus([], "a", 1, 0)).toBe("a");
  });
});
