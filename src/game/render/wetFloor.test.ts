import { describe, expect, it } from "vitest";
import { maskUv, mirrorSize, type WetFloorSpec } from "./wetFloor";
import { HOTEL_FLOOR } from "../layers/hotel/floor";
import { ROOM, WINDOW } from "../layers/antessala/places";

const SPEC: WetFloorSpec = { rect: { minX: -2, maxX: 2, minZ: -1, maxZ: 3 }, walks: [], puddles: [], seed: 1 };

describe("piso molhado (prova B, antessala-hd/scene.js:482)", () => {
  it("o alvo do reflexo segue o nível no aspecto 16:9 da prova (1024 × 576); sem nível, sem reflexo", () => {
    expect(mirrorSize(1024)).toEqual({ width: 1024, height: 576 });
    expect(mirrorSize(512)).toEqual({ width: 512, height: 288 });
    expect(mirrorSize(0)).toBe(null);
  });

  it("a máscara cobre o retângulo do piso: canto noroeste em (0, 1), sudeste em (1, 0)", () => {
    expect(maskUv(SPEC, -2, -1)).toEqual([0, 1]);
    expect(maskUv(SPEC, 2, 3)).toEqual([1, 0]);
    expect(maskUv(SPEC, 0, 1)).toEqual([0.5, 0.5]);
  });

  it("portaria: o piso é a sala inteira, a poça grande vem da goteira da janela oeste e tudo cai dentro do piso", () => {
    expect(HOTEL_FLOOR.rect).toEqual({ minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ });
    const big = [...HOTEL_FLOOR.puddles].sort((a, b) => b.rx * b.ry - a.rx * a.ry)[0];
    expect(big.x).toBeLessThan(ROOM.minX + 0.7);
    expect(big.z).toBeGreaterThan(WINDOW.z0 - 0.2);
    expect(big.z).toBeLessThan(WINDOW.z1 + 0.2);
    for (const p of HOTEL_FLOOR.puddles) {
      const [u, v] = maskUv(HOTEL_FLOOR, p.x, p.z);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(HOTEL_FLOOR.walks.length).toBeGreaterThan(0);
  });
});
