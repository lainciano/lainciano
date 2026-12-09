import { describe, expect, it } from "vitest";
import { approachWet, LIFE, LIFE_MAX } from "./levels";
import { RAIN_SPEED, RAIN_STRIDE, rainField } from "./rainField";

describe("níveis da vida", () => {
  it("o alto tem tudo; o médio menos; o baixo só o vidro simples (o relâmpago é de todos)", () => {
    expect(LIFE.alto).toEqual({ glass: 2, rain: 1, steam: LIFE_MAX.steam, dust: LIFE_MAX.dust });
    expect(LIFE.medio.rain).toBeLessThan(1);
    expect(LIFE.medio.steam).toBeLessThan(LIFE.alto.steam);
    expect(LIFE.medio.dust).toBeLessThan(LIFE.alto.dust);
    expect(LIFE.baixo).toEqual({ glass: 0, rain: 0, steam: 0, dust: 0 });
  });

  it("o vidro molha depressa e seca devagar", () => {
    let w = 0;
    for (let i = 0; i < 60; i++) w = approachWet(w, true, 0.1);
    expect(w).toBeGreaterThan(0.85);
    let d = 1;
    for (let i = 0; i < 60; i++) d = approachWet(d, false, 0.1);
    expect(d).toBeGreaterThan(0.7);
    expect(approachWet(0.5, true, Number.NaN)).toBe(0.5);
  });
});

describe("rainField (onde a chuva cai)", () => {
  const region = { min: [0, 0, 0] as const, max: [4, 3, 4] as const, density: 10, lit: 1 };
  it("um fio por gota, dentro da caixa, fora do coberto, com velocidade de chuva", () => {
    const f = rainField([region], [{ min: [0, 0, 0], max: [2, 3, 2] }], 3);
    const n = f.length / RAIN_STRIDE;
    // 480 na caixa, ~1/4 coberto
    expect(n).toBeGreaterThan(300);
    expect(n).toBeLessThan(400);
    for (let i = 0; i < n; i++) {
      const [x, z, y, v, lit] = f.slice(i * RAIN_STRIDE, i * RAIN_STRIDE + RAIN_STRIDE);
      expect(x >= 0 && x <= 4 && z >= 0 && z <= 4).toBe(true);
      expect(x < 2 && z < 2).toBe(false);
      expect(y >= 0 && y < 1).toBe(true);
      expect(v >= RAIN_SPEED[0] && v <= RAIN_SPEED[1]).toBe(true);
      expect(lit > 0 && lit <= 1).toBe(true);
    }
  });

  it("é determinístico, respeita o teto e a luz cai longe do brilho", () => {
    expect(rainField([region], [], 9)).toEqual(rainField([region], [], 9));
    expect(rainField([region], [], 9, 50).length).toBe(50 * RAIN_STRIDE);
    const lit = rainField([{ ...region, glow: [0, 1.5, 0] }], [], 4);
    let near = 0;
    let far = 0;
    for (let i = 0; i < lit.length; i += RAIN_STRIDE) {
      if (lit[i] < 1 && lit[i + 1] < 1) near = Math.max(near, lit[i + 4]);
      if (lit[i] > 3.5 && lit[i + 1] > 3.5) far = Math.max(far, lit[i + 4]);
    }
    expect(near).toBeGreaterThan(far * 2);
  });
});
