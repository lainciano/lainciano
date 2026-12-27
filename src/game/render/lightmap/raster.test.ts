import { describe, expect, it } from "vitest";
import type { Island } from "./atlas";
import { blurMasked, dilate, rasterIsland, TEXEL_INSIDE, TEXEL_NEAR, TEXEL_NONE } from "./raster";

// parede de 2 m × 1 m em z = 0, olhando para +z; 21 × 11 texels (10 por metro)
const island: Island = { name: "p", x: 0, y: 0, w: 21, h: 11, frame: { origin: [0, 0, 0], u: [2, 0, 0], v: [0, 1, 0], normal: [0, 0, 1] } };
const quad = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0];

describe("rasterIsland", () => {
  it("peça inteira: todo texel é de dentro e cai no centro dele (menos a borda, puxada para dentro)", () => {
    const r = rasterIsland(island, quad(0, 0, 2, 1), { insetMeters: 0.004 });
    expect([...r.state].every((s) => s === TEXEL_INSIDE)).toBe(true);
    const at = (i: number, j: number) => j * island.w + i;
    expect(r.s[at(7, 3)]).toBeCloseTo(7 / 20, 6);
    expect(r.t[at(7, 3)]).toBeCloseTo(3 / 10, 6);
    // a borda não fica em cima do plano da parede vizinha
    expect(r.s[at(0, 0)]).toBeCloseTo(0.004 / 2, 6);
    expect(r.t[at(0, 0)]).toBeCloseTo(0.004, 6);
    expect(r.s[at(20, 10)]).toBeCloseTo(1 - 0.004 / 2, 6);
  });

  it("com um vão: o miolo do vão fica vazio e a beira dele amostra a parede (nunca o vão)", () => {
    // vão de x 0,62–1,38 e y 0,32–0,78 (texels 6,2–13,8 e 3,2–7,8)
    const tris = [...quad(0, 0, 2, 0.32), ...quad(0, 0.78, 2, 1), ...quad(0, 0.32, 0.62, 0.78), ...quad(1.38, 0.32, 2, 0.78)];
    const r = rasterIsland(island, tris, { insetMeters: 0.004, nudgeMeters: 0.003 });
    const at = (i: number, j: number) => j * island.w + i;
    expect(r.state[at(10, 5)]).toBe(TEXEL_NONE);
    // texel 6 (x = 0,6) é de dentro; o 7 (x = 0,7) está a 0,8 texel da beira: vazio; o 13 (x = 1,3) a 0,8: vazio
    expect(r.state[at(6, 5)]).toBe(TEXEL_INSIDE);
    expect(r.state[at(7, 5)]).toBe(TEXEL_NONE);
    // y = 0,3 (j = 3) é de dentro; a linha de cima do vão (j = 8, y = 0,8) também; j = 4 (y = 0,4) a 0,8: vazio
    expect(r.state[at(10, 3)]).toBe(TEXEL_INSIDE);
    expect(r.state[at(10, 4)]).toBe(TEXEL_NONE);
    // um vão que corta o texel no meio: 0,65 a 1,35 → o texel 7 (0,7) fica a 0,5 da beira: perto
    const tris2 = [...quad(0, 0, 2, 0.32), ...quad(0, 0.78, 2, 1), ...quad(0, 0.32, 0.65, 0.78), ...quad(1.35, 0.32, 2, 0.78)];
    const r2 = rasterIsland(island, tris2, { insetMeters: 0.004, nudgeMeters: 0.003 });
    expect(r2.state[at(7, 5)]).toBe(TEXEL_NEAR);
    // o ponto amostrado é da parede (x < 0,65), não do vão
    expect(r2.s[at(7, 5)] * 2).toBeLessThan(0.65);
    expect(r2.s[at(7, 5)] * 2).toBeGreaterThan(0.6);
  });

  it("triângulo degenerado não marca nada", () => {
    const r = rasterIsland(island, [0, 0, 0, 1, 0, 0, 2, 0, 0], {});
    expect([...r.state].every((s) => s === TEXEL_NONE)).toBe(true);
  });
});

describe("blurMasked", () => {
  it("só os texels válidos entram na média e só eles recebem o resultado", () => {
    const w = 5;
    const h = 1;
    const data = Float32Array.from([1, 1, 100, 3, 3]);
    const mask = Uint8Array.from([1, 1, 0, 1, 1]);
    const out = blurMasked(data, 1, w, h, mask, { x: 0, y: 0, w, h }, 1);
    expect(out[2]).toBe(100); // fora da máscara: intocado
    expect(out[0]).toBeGreaterThanOrEqual(1);
    expect(out[0]).toBeLessThan(3);
    // simetria: a média dos quatro continua 2
    expect((out[0] + out[1] + out[3] + out[4]) / 4).toBeCloseTo(2, 0);
  });

  it("não atravessa o retângulo da ilha", () => {
    const data = Float32Array.from([0, 0, 0, 9, 9, 9]);
    const mask = new Uint8Array(6).fill(1);
    const out = blurMasked(data, 1, 6, 1, mask, { x: 0, y: 0, w: 3, h: 1 }, 2);
    expect([...out.subarray(0, 3)]).toEqual([0, 0, 0]);
    expect([...out.subarray(3)]).toEqual([9, 9, 9]);
  });

  it("valor constante fica constante (com vários canais)", () => {
    const w = 8;
    const h = 6;
    const data = new Float32Array(w * h * 2);
    for (let i = 0; i < w * h; i++) data.set([0.5, 2], i * 2);
    const mask = new Uint8Array(w * h).fill(1);
    mask[10] = 0;
    const out = blurMasked(data, 2, w, h, mask, { x: 0, y: 0, w, h }, 1.5);
    for (let i = 0; i < w * h; i++) {
      if (!mask[i]) continue;
      expect(out[i * 2]).toBeCloseTo(0.5, 5);
      expect(out[i * 2 + 1]).toBeCloseTo(2, 5);
    }
  });
});

describe("dilate", () => {
  it("preenche a folga com a média dos vizinhos válidos, um anel por passada", () => {
    const w = 5;
    const data = new Float32Array(w * w);
    const mask = new Uint8Array(w * w);
    data[12] = 4;
    mask[12] = 1;
    dilate(data, 1, w, w, mask, 1);
    expect(data[7]).toBe(4);
    expect(data[6]).toBe(4);
    expect(data[0]).toBe(0);
    expect(mask[0]).toBe(0);
    dilate(data, 1, w, w, mask, 1);
    expect(data[0]).toBe(4);
  });
});
