import { describe, expect, it } from "vitest";
import type { RoomLight, V3 } from "../light/spec";
import { buildBvh, traceIrradiance, type BakeGeometry, type Receivers } from "./tracer";

/** Caixa [x0,x1]×[y0,y1]×[z0,z1] em 12 triângulos, um albedo só. */
function box(min: V3, max: V3, albedo: number): BakeGeometry {
  const [a, b, c] = min;
  const [d, e, f] = max;
  const v: V3[] = [[a, b, c], [d, b, c], [d, b, f], [a, b, f], [a, e, c], [d, e, c], [d, e, f], [a, e, f]];
  const quads = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2]];
  const idx: number[] = [];
  for (const q of quads) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  return { positions: new Float32Array(v.flat()), indices: new Uint32Array(idx), albedo: new Float32Array(12 * 3).fill(albedo) };
}
function merge(...gs: BakeGeometry[]): BakeGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const alb: number[] = [];
  for (const g of gs) {
    const base = pos.length / 3;
    pos.push(...g.positions);
    for (const i of g.indices) idx.push(i + base);
    alb.push(...g.albedo);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), albedo: new Float32Array(alb) };
}
const rec = (pts: { p: V3; n: V3 }[]): Receivers => ({ positions: new Float32Array(pts.flatMap((x) => [...x.p])), normals: new Float32Array(pts.flatMap((x) => [...x.n])) });
const light = (emitters: RoomLight["emitters"], over: Partial<RoomLight> = {}): RoomLight => ({
  room: "t",
  main: { A: "a", B: "b" },
  secondary: [null, null, "s2", null],
  secondaryColor: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]],
  emitters,
  ambient: [0, 0, 0],
  ...over,
});
/** Emissor 1×1 a 1 m acima da origem, virado para baixo. */
const quadDown = (y: number, s = 0.5): [V3, V3, V3, V3] => [[-s, y, -s], [s, y, -s], [s, y, s], [-s, y, s]];
const floorFar = box([-50, -6, -50], [50, -5, 50], 0);

describe("traçador", () => {
  it("fornalha: caixa fechada de 2 m, albedo 0,5, teto emissor: irradiância média = Φ / (A·(1−ρ)) ± 3%", () => {
    const geo = box([0, 0, 0], [2, 2, 2], 0.5);
    const y = 2 - 0.003;
    const em = light([{ kind: "rect", group: "A", corners: [[0, y, 0], [2, y, 0], [2, y, 2], [0, y, 2]], radiance: [1, 1, 1] }]);
    const pts: { p: V3; n: V3 }[] = [];
    const g = [0.25, 0.75, 1.25, 1.75];
    for (const u of g)
      for (const v of g) {
        pts.push({ p: [u, 0, v], n: [0, 1, 0] }, { p: [u, 2, v], n: [0, -1, 0] });
        pts.push({ p: [0, u, v], n: [1, 0, 0] }, { p: [2, u, v], n: [-1, 0, 0] });
        pts.push({ p: [u, v, 0], n: [0, 0, 1] }, { p: [u, v, 2], n: [0, 0, -1] });
      }
    const r = traceIrradiance(geo, buildBvh(geo), em, rec(pts), { samples: 4096, bounces: 16, seed: 3 });
    let sum = 0;
    for (let i = 0; i < pts.length; i++) sum += r.A[i * 3];
    const mean = sum / pts.length;
    expect(mean / ((4 * Math.PI) / 12)).toBeGreaterThan(0.97);
    expect(mean / ((4 * Math.PI) / 12)).toBeLessThan(1.03);
  }, 30_000);

  it("direto: retângulo 1×1 a 1 m acima de um ponto bate com o fator de forma analítico ± 2%", () => {
    const corner = (X: number, Y: number) =>
      (1 / (2 * Math.PI)) * ((X / Math.sqrt(1 + X * X)) * Math.atan(Y / Math.sqrt(1 + X * X)) + (Y / Math.sqrt(1 + Y * Y)) * Math.atan(X / Math.sqrt(1 + Y * Y)));
    const expected = 4 * Math.PI * corner(0.5, 0.5);
    const r = traceIrradiance(floorFar, buildBvh(floorFar), light([{ kind: "rect", group: "A", corners: quadDown(1), radiance: [1, 1, 1] }]), rec([{ p: [0, 0, 0], n: [0, 1, 0] }]), { samples: 8192, bounces: 0, seed: 5 });
    expect(r.A[0] / expected).toBeGreaterThan(0.98);
    expect(r.A[0] / expected).toBeLessThan(1.02);
    expect(r.dirA[1]).toBeGreaterThan(0.99);
  });

  it("grupos separados: B não escreve em A; o secundário 2 só escreve em S[2]", () => {
    const p = rec([{ p: [0, 0, 0], n: [0, 1, 0] }]);
    const o = { samples: 256, bounces: 2, seed: 1 };
    const b = traceIrradiance(floorFar, buildBvh(floorFar), light([{ kind: "rect", group: "B", corners: quadDown(1), radiance: [1, 1, 1] }]), p, o);
    expect(Array.from(b.A)).toEqual([0, 0, 0]);
    expect(b.B[0]).toBeGreaterThan(0.1);
    const s = traceIrradiance(floorFar, buildBvh(floorFar), light([{ kind: "rect", group: 2, corners: quadDown(1), radiance: [1, 1, 1] }]), p, o);
    expect(Array.from(s.A)).toEqual([0, 0, 0]);
    expect(Array.from(s.B)).toEqual([0, 0, 0]);
    expect(s.S[0]).toBe(0);
    expect(s.S[1]).toBe(0);
    expect(s.S[3]).toBe(0);
    expect(s.S[2]).toBeGreaterThan(0.1);
  });

  it("determinismo: mesma semente, mesmo resultado; a fatia from/to é igual ao trecho do cálculo inteiro", () => {
    const geo = box([0, 0, 0], [2, 2, 2], 0.5);
    const em = light([{ kind: "sphere", group: "A", center: [1, 1.6, 1], radius: 0.05, radiance: [40, 30, 20] }]);
    const pts = rec(Array.from({ length: 10 }, (_, i) => ({ p: [0.1 + i * 0.18, 0, 1] as V3, n: [0, 1, 0] as V3 })));
    const bvh = buildBvh(geo);
    const o = { samples: 64, bounces: 4, seed: 9 };
    const full = traceIrradiance(geo, bvh, em, pts, o);
    expect(traceIrradiance(geo, bvh, em, pts, o)).toEqual(full);
    const part = traceIrradiance(geo, bvh, em, pts, { ...o, from: 3, to: 7 });
    expect(Array.from(part.A)).toEqual(Array.from(full.A.subarray(9, 21)));
    expect(Array.from(part.dirA)).toEqual(Array.from(full.dirA.subarray(9, 21)));
    expect(Array.from(part.S)).toEqual(Array.from(full.S.subarray(12, 28)));
  });

  it("receptor fechado numa caixa preta e receptor de normal nula: tudo finito e ≤ 1e-6", () => {
    const geo = merge(box([-0.2, -0.2, -0.2], [0.2, 0.2, 0.2], 0), floorFar);
    const r = traceIrradiance(geo, buildBvh(geo), light([{ kind: "rect", group: "A", corners: quadDown(1), radiance: [1, 1, 1] }]), rec([{ p: [0, 0, 0], n: [0, 1, 0] }, { p: [3, 0, 3], n: [0, 0, 0] }]), { samples: 128, bounces: 3, seed: 2 });
    for (const arr of [r.A, r.B, r.S, r.dirA, r.dirB]) for (const v of arr) expect(Number.isFinite(v) && Math.abs(v) <= 1e-6).toBe(true);
  });

  it("portal: céu uniforme de radiância 2 por uma abertura 1×1 equivale a um rect de radiância 2 ± 2%", () => {
    const p = rec([{ p: [0, 0, 0], n: [0, 1, 0] }]);
    const o = { samples: 8192, bounces: 0, seed: 4 };
    const bvh = buildBvh(floorFar);
    const a = traceIrradiance(floorFar, bvh, light([{ kind: "portal", group: "A", corners: quadDown(1), sky: () => [2, 2, 2] }]), p, o);
    const b = traceIrradiance(floorFar, bvh, light([{ kind: "rect", group: "A", corners: quadDown(1), radiance: [2, 2, 2] }]), p, o);
    expect(a.A[0] / b.A[0]).toBeGreaterThan(0.98);
    expect(a.A[0] / b.A[0]).toBeLessThan(1.02);
  });
});

describe("amostras extras da luz direta", () => {
  it("directSamples reduz o ruído entre vizinhos sem mudar a média", () => {
    const geo = box([-3, -0.01, -3], [3, 0, 3], 0.5);
    const bvh = buildBvh(geo);
    // penumbra de uma esfera grande e próxima
    const em = light([{ kind: "sphere", group: "A", center: [0, 0.6, 0], radius: 0.15, radiance: [20, 20, 20] }]);
    const pts = rec(Array.from({ length: 40 }, (_, i) => ({ p: [-1 + i * 0.05, 0.001, 0.3] as V3, n: [0, 1, 0] as V3 })));
    const stats = (directSamples: number) => {
      const r = traceIrradiance(geo, bvh, em, pts, { samples: 16, bounces: 0, seed: 11, directSamples });
      const v = Array.from({ length: 40 }, (_, i) => r.A[i * 3]);
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      let rough = 0;
      for (let i = 1; i < v.length - 1; i++) rough += Math.abs(v[i] - (v[i - 1] + v[i + 1]) / 2);
      return { mean, rough };
    };
    const one = stats(1);
    const eight = stats(8);
    expect(eight.rough).toBeLessThan(one.rough * 0.6);
    expect(Math.abs(eight.mean - one.mean) / one.mean).toBeLessThan(0.08);
  });
});
