import { describe, expect, it } from "vitest";
import { DARK_GAIN, exposureGoal, stepExposure } from "./exposure";

describe("exposição por plano (prova B2, main.js:534–550)", () => {
  it("o alvo é a base vezes o close; no escuro o olho abre 1,9×", () => {
    expect(DARK_GAIN).toBe(1.9);
    expect(exposureGoal(1.6, { focus: null, dark: false })).toBe(1.6);
    expect(exposureGoal(1.6, { focus: 0.5, dark: false })).toBeCloseTo(0.8);
    expect(exposureGoal(1.6, { focus: null, dark: true })).toBeCloseTo(3.04);
  });

  it("anda para o alvo em exponencial: rápido com luz (4/s), devagar no escuro (0,9/s, o olho se acostuma)", () => {
    const lit = stepExposure(1, 2, 0.25, false);
    expect(lit).toBeCloseTo(1 + (1 - Math.exp(-1)));
    const dark = stepExposure(1, 2, 0.25, true);
    expect(dark).toBeCloseTo(1 + (1 - Math.exp(-0.225)));
    expect(dark).toBeLessThan(lit);
  });

  it("passo inválido ou gigante não estoura: NaN mantém, passo longo chega no alvo sem passar", () => {
    expect(stepExposure(1, 2, Number.NaN, false)).toBe(1);
    expect(stepExposure(1, 2, 60, false)).toBeCloseTo(2);
    expect(stepExposure(1, 2, 60, false)).toBeLessThanOrEqual(2);
  });
});
