import { describe, expect, it } from "vitest";
import { decodeRgbm, decodeSec } from "../light/codec";
import { composeLightmap, decodePlanes, LM_CHANNELS } from "./compose";

const island = { name: "piso", x: 2, y: 2, w: 6, h: 4, frame: { origin: [0, 0, 0] as const, u: [1, 0, 0] as const, v: [0, 0, 1] as const, normal: [0, 1, 0] as const } };

/** Todos os texels da ilha amostrados, com a mesma luz. */
function uniform(total: number[], direct: number[]) {
  const width = 12;
  const height = 8;
  const pixel: number[] = [];
  for (let j = 0; j < island.h; j++) for (let i = 0; i < island.w; i++) pixel.push((island.y + j) * width + island.x + i);
  const n = pixel.length;
  const t = new Float32Array(n * LM_CHANNELS);
  const d = new Float32Array(n * LM_CHANNELS);
  for (let k = 0; k < n; k++) {
    t.set(total, k * LM_CHANNELS);
    d.set(direct, k * LM_CHANNELS);
  }
  return { width, height, islands: [island], pixel: Uint32Array.from(pixel), total: t, direct: d };
}

describe("composeLightmap", () => {
  it("luz constante fica constante; o piso de luz soma no grupo A; a folga recebe a borda", () => {
    const total = [0.6, 0.5, 0.4, 0.2, 0.3, 0.4, 0.1, 0.2, 0, 1];
    const direct = [0.3, 0.2, 0.1, 0.1, 0.1, 0.1, 0, 0.1, 0, 0.5];
    const lm = composeLightmap(uniform(total, direct), { sigmaIndirect: 2, sigmaDirect: 0.6, ambient: [0.05, 0.05, 0.05], pad: 2 });
    expect(lm.planes.map((p) => [p.name, p.kind])).toEqual([["A", "rgbm"], ["B", "rgbm"], ["S", "sec"]]);
    const at = (x: number, y: number) => (y * 12 + x) * 4;
    for (const [x, y] of [[2, 2], [7, 5], [0, 0], [9, 7], [1, 3]]) {
      const a = decodeRgbm(lm.planes[0].data, at(x, y));
      expect(a[0]).toBeCloseTo(0.65, 1);
      expect(a[2]).toBeCloseTo(0.45, 1);
      const b = decodeRgbm(lm.planes[1].data, at(x, y));
      expect(b[1]).toBeCloseTo(0.3, 1);
      expect(decodeSec(lm.planes[2].data[at(x, y) + 3])).toBeCloseTo(1, 1);
    }
    // longe da ilha (além da folga): zero
    expect(decodeRgbm(lm.planes[0].data, at(11, 0))[0]).toBe(0);
  });

  it("a indireta é borrada e a direta quase não: a sombra nítida fica", () => {
    const base = uniform(new Array(LM_CHANNELS).fill(0), new Array(LM_CHANNELS).fill(0));
    // metade esquerda com direta 1, direita sem; um texel de indireta forte no meio
    for (let k = 0; k < base.pixel.length; k++) {
      const x = (base.pixel[k] % 12) - island.x;
      if (x < 3) {
        base.total[k * LM_CHANNELS] = 1;
        base.direct[k * LM_CHANNELS] = 1;
      }
    }
    const lm = composeLightmap(base, { sigmaIndirect: 2, sigmaDirect: 0.4, ambient: [0, 0, 0], pad: 2 });
    const r = (x: number) => decodeRgbm(lm.planes[0].data, (4 * 12 + island.x + x) * 4)[0];
    expect(r(0)).toBeGreaterThan(0.9);
    expect(r(5)).toBeLessThan(0.1);
  });
});

describe("decodePlanes", () => {
  it("volta aos números lineares por texel (três texturas RGBA)", () => {
    const total = [0.6, 0.5, 0.4, 0.2, 0.3, 0.4, 0.1, 0.2, 0, 1];
    const lm = composeLightmap(uniform(total, total), { sigmaIndirect: 1, sigmaDirect: 0, ambient: [0, 0, 0], pad: 2 });
    const out = decodePlanes({ width: 12, height: 8, planes: lm.planes });
    expect(out).not.toBeNull();
    if (!out) return;
    const k = (3 * 12 + 4) * 4;
    expect(out.A[k]).toBeCloseTo(0.6, 1);
    expect(out.A[k + 3]).toBe(1);
    expect(out.B[k + 2]).toBeCloseTo(0.4, 1);
    expect(out.S[k + 3]).toBeCloseTo(1, 1);
  });

  it("sem os três planos esperados: null", () => {
    expect(decodePlanes({ width: 1, height: 1, planes: [] })).toBeNull();
  });
});
