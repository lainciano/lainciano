import { describe, expect, it } from "vitest";
import { FLASH_NEAR, flashDistance, flashNearFactor } from "./flashNear";

const WALL = { minX: -2, maxX: 2, minZ: -3.2, maxZ: -3 };

describe("lanterna de perto (T6)", () => {
  it("a distância é a da parede à frente, a do chão olhando para baixo, ou o alcance", () => {
    expect(flashDistance(0, 0, 1.6, 0, 0, [WALL])).toBeCloseTo(3, 5);
    expect(flashDistance(0, -2.95, 1.6, 0, 0, [WALL])).toBeCloseTo(0.05, 5);
    // de costas para a parede: nada à frente
    expect(flashDistance(0, 0, 1.6, Math.PI, 0, [WALL])).toBe(FLASH_NEAR.far);
    // olhando 30° para baixo: o chão a 1,6 / sen 30° = 3,2 m
    expect(flashDistance(0, 10, 1.6, 0, -Math.PI / 6, [])).toBeCloseTo(3.2, 5);
    // dentro da caixa (encostado): zero
    expect(flashDistance(0, -3.1, 1.6, 0, 0, [WALL])).toBe(0);
  });

  it("o fator é 1 longe, cai com o quadrado perto e nunca passa do piso", () => {
    expect(flashNearFactor(2)).toBe(1);
    expect(flashNearFactor(FLASH_NEAR.near)).toBe(1);
    expect(flashNearFactor(0.35)).toBeCloseTo(0.25, 5);
    expect(flashNearFactor(0)).toBe(FLASH_NEAR.floor);
  });
});
