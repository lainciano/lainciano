import { describe, expect, it } from "vitest";
import { islandSize, packIslands, planeFrame, texelPoint, uvOf, type Island } from "./atlas";

const floor = new Float32Array([-2.25, 0, -2.5, 2.25, 0, -2.5, 2.25, 0, 2.5, -2.25, 0, 2.5]);

describe("planeFrame", () => {
  it("acha o plano alinhado ao eixo, a origem no canto mínimo e as arestas com o tamanho da peça", () => {
    const f = planeFrame([floor], [0, 1, 0]);
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    expect(f.frame.origin).toEqual([-2.25, 0, -2.5]);
    expect(f.frame.u).toEqual([4.5, 0, 0]);
    expect(f.frame.v).toEqual([0, 0, 5]);
    expect(f.frame.normal).toEqual([0, 1, 0]);
  });

  it("junta várias malhas do mesmo plano (o piso em quatro materiais)", () => {
    const a = new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 1]);
    const b = new Float32Array([1, 0, 1, 3, 0, 1, 3, 0, 2]);
    const f = planeFrame([a, b], [0, 1, 0]);
    expect(f.ok && f.frame.u[0]).toBe(3);
    expect(f.ok && f.frame.v[2]).toBe(2);
  });

  it("parede: u corre pelo eixo da parede e v sobe", () => {
    const wall = new Float32Array([-2.25, 0, -1, -2.25, 2.6, -1, -2.25, 0, 2]);
    const f = planeFrame([wall], [1, 0, 0]);
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    expect(f.frame.u).toEqual([0, 0, 3]);
    expect(f.frame.v[1]).toBeCloseTo(2.6, 5);
  });

  it("recusa normal torta e pontos fora do plano", () => {
    expect(planeFrame([floor], [0.3, 0.95, 0]).ok).toBe(false);
    const bent = new Float32Array([0, 0, 0, 1, 0.05, 0, 1, 0, 1]);
    const r = planeFrame([bent], [0, 1, 0]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/plano/);
  });
});

describe("islandSize", () => {
  it("um texel a cada 1/densidade, com o texel da borda em cima da borda (n + 1)", () => {
    expect(islandSize(4.5, 50)).toBe(226);
    expect(islandSize(0.001, 50)).toBe(2);
  });
});

describe("packIslands", () => {
  const items = [
    { name: "piso", w: 226, h: 251 },
    { name: "teto", w: 226, h: 251 },
    { name: "norte", w: 226, h: 131 },
    { name: "sul", w: 226, h: 131 },
    { name: "oeste", w: 251, h: 131 },
    { name: "leste", w: 251, h: 131 },
  ];

  it("ninguém se sobrepõe, todos cabem e a folga fica em volta de cada ilha", () => {
    const pad = 2;
    const p = packIslands(items, { width: 512, pad });
    expect(p.width).toBe(512);
    expect(p.height % 4).toBe(0);
    for (const r of p.rects) {
      expect(r.x - pad).toBeGreaterThanOrEqual(0);
      expect(r.y - pad).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w + pad).toBeLessThanOrEqual(p.width);
      expect(r.y + r.h + pad).toBeLessThanOrEqual(p.height);
    }
    for (const a of p.rects)
      for (const b of p.rects) {
        if (a === b) continue;
        const apart = a.x + a.w + 2 * pad <= b.x || b.x + b.w + 2 * pad <= a.x || a.y + a.h + 2 * pad <= b.y || b.y + b.h + 2 * pad <= a.y;
        expect(apart, `${a.name} × ${b.name}`).toBe(true);
      }
    expect(p.rects.map((r) => r.name).sort()).toEqual(items.map((i) => i.name).sort());
  });

  it("determinístico e na ordem de entrada", () => {
    const a = packIslands(items, { width: 512, pad: 2 });
    const b = packIslands([...items], { width: 512, pad: 2 });
    expect(a).toEqual(b);
    expect(a.rects.map((r) => r.name)).toEqual(items.map((i) => i.name));
  });

  it("alarga o atlas se uma ilha não cabe na largura pedida", () => {
    const p = packIslands([{ name: "grande", w: 600, h: 10 }], { width: 512, pad: 2 });
    expect(p.width).toBeGreaterThanOrEqual(604);
  });
});

describe("uvOf e texelPoint", () => {
  const island: Island = { name: "piso", x: 10, y: 20, w: 226, h: 251, frame: { origin: [-2.25, 0, -2.5], u: [4.5, 0, 0], v: [0, 0, 5], normal: [0, 1, 0] } };
  const atlas = { width: 512, height: 528 };

  it("o canto da peça cai no centro do texel do canto da ilha (nunca extrapola)", () => {
    const [u0, v0] = uvOf(island, atlas, [-2.25, 0, -2.5]);
    expect(u0 * 512).toBeCloseTo(10.5, 5);
    expect(v0 * 528).toBeCloseTo(20.5, 5);
    const [u1, v1] = uvOf(island, atlas, [2.25, 0, 2.5]);
    expect(u1 * 512).toBeCloseTo(10 + 225.5, 5);
    expect(v1 * 528).toBeCloseTo(20 + 250.5, 5);
  });

  it("texelPoint é o inverso de uvOf no centro de cada texel", () => {
    for (const [i, j] of [[0, 0], [17, 99], [225, 250]] as const) {
      const p = texelPoint(island, i, j);
      const [u, v] = uvOf(island, atlas, p);
      expect(u * 512).toBeCloseTo(island.x + i + 0.5, 4);
      expect(v * 528).toBeCloseTo(island.y + j + 0.5, 4);
    }
  });
});
