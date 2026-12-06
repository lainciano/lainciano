import { describe, expect, it } from "vitest";
import { KEY_HOOKS, tagCell } from "./walls";

describe("quadro de chaves", () => {
  it("só o gancho 12 fica vazio: a chave 12 existe apenas no pêndulo", () => {
    expect(KEY_HOOKS).toHaveLength(18);
    expect(KEY_HOOKS.filter((k) => !k.key).map((k) => k.n)).toEqual([12]);
  });

  it("o número de cada gancho fica ao lado dele, fora da chave pendurada da fileira de cima", () => {
    for (const k of KEY_HOOKS) {
      expect(Math.abs(k.label[1] - k.v)).toBeLessThan(0.03);
      expect(k.u - k.label[0]).toBeGreaterThan(0.04);
      const above = KEY_HOOKS.find((o) => o.n === k.n - 6);
      // a chave de cima desce ~0,094 m num quadro de 0,48 m (≈ 0,2 em v): termina antes do número de baixo
      if (above) expect(k.label[1] - (above.v + 0.2)).toBeGreaterThan(0);
    }
  });

  it("o atlas das etiquetas dá uma célula por número, sem sobrepor", () => {
    const c1 = tagCell(1);
    const c12 = tagCell(12);
    expect([c1.u0, c1.u1, c1.v0, c1.v1].map((x) => +x.toFixed(6))).toEqual([0, +(1 / 6).toFixed(6), +(2 / 3).toFixed(6), 1]);
    expect(c12.u0).toBeCloseTo(5 / 6);
    expect(c12.v1).toBeCloseTo(2 / 3);
  });
});
