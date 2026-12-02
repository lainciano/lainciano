import { describe, expect, it } from "vitest";
import { densityBand, screenDensity, texelDensity } from "./texel";

describe("densidade de texel", () => {
  it("texelDensity: px da textura por metro da face", () => {
    expect(texelDensity(256, 1)).toBe(256);
    expect(texelDensity(128, 0.5)).toBe(256);
    expect(texelDensity(256, 0)).toBe(0);
  });

  it("screenDensity: 480 linhas, FOV 63° a 1 m dão ~393 px/m (arte 3.3: ~400/d)", () => {
    expect(Math.abs(screenDensity(1, 63, 480) - 393)).toBeLessThanOrEqual(10);
    expect(screenDensity(2, 63, 480)).toBeCloseTo(screenDensity(1, 63, 480) / 2, 6);
  });

  it("faixas: a peça que destoa em mais de 2x da densidade da tela cai fora de 'ok'", () => {
    expect(densityBand(200, 200)).toBe("ok");
    expect(densityBand(100, 200)).toBe("ok");
    expect(densityBand(99, 200)).toBe("baixa");
    expect(densityBand(401, 200)).toBe("alta");
    expect(densityBand(0, 200)).toBe("sem");
  });
});
