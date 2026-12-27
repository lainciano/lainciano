import { describe, expect, it } from "vitest";
import { seamRidge, sleeveFold, sleeveSurface, type SleeveSpec } from "./handSleeve";

const SPEC: SleeveSpec = { lining: 0.034, hem: 0.004, liningDepth: 0.02, cuff: [0.0385, 0.0405], cuffLen: 0.035, endR: 0.05, len: 0.33, oval: 1.04, seam: -1.2, seed: 3, around: 72 };

describe("manga (M4): superfície com bainha, punho e dobras", () => {
  const m = sleeveSurface(SPEC);
  const count = m.positions.length / 3;

  it("tudo finito, normais unitárias", () => {
    for (let i = 0; i < count * 3; i++) expect(Number.isFinite(m.positions[i]) && Number.isFinite(m.normals[i])).toBe(true);
    for (let i = 0; i < count; i++) expect(Math.hypot(m.normals[i * 3], m.normals[i * 3 + 1], m.normals[i * 3 + 2])).toBeCloseTo(1, 3);
  });

  it("por fora as normais apontam para fora do eixo; no forro, para dentro (a bainha vira de verdade)", () => {
    let outside = 0;
    let inside = 0;
    for (let i = 0; i < count; i++) {
      const path = m.cloth[i * 3 + 1];
      const radial = m.positions[i * 3] * m.normals[i * 3] + m.positions[i * 3 + 1] * m.normals[i * 3 + 1];
      if (path > 0.006) {
        expect(radial).toBeGreaterThan(0);
        outside++;
      } else if (path < -0.004) {
        expect(radial).toBeLessThan(0);
        inside++;
      }
    }
    expect(outside).toBeGreaterThan(1000);
    expect(inside).toBeGreaterThan(50);
  });

  it("o forro deixa folga para o pulso; a bainha tem a espessura pedida", () => {
    let minR = Infinity;
    let maxHemR = 0;
    for (let i = 0; i < count; i++) {
      const r = Math.hypot(m.positions[i * 3] / SPEC.oval, m.positions[i * 3 + 1] * SPEC.oval);
      if (m.cloth[i * 3 + 1] < 0) minR = Math.min(minR, r);
      if (m.positions[i * 3 + 2] < SPEC.hem / 2 + 1e-6) maxHemR = Math.max(maxHemR, r);
    }
    expect(minR).toBeGreaterThan(SPEC.lining - 0.0006);
    expect(maxHemR - minR).toBeGreaterThan(SPEC.hem * 0.9);
  });

  it("dobras: fundas perto do punho (≥ 2 mm de relevo), nunca mais de 6 mm, e a cavidade marca o fundo delas", () => {
    let lo = 0;
    let hi = 0;
    let cav = 0;
    for (let a = 0; a < Math.PI * 2; a += 0.05)
      for (let u = 0; u < 0.3; u += 0.001) {
        const f = sleeveFold(a, u, 3);
        if (u < 0.08) {
          lo = Math.min(lo, f.d);
          hi = Math.max(hi, f.d);
        }
        expect(Math.abs(f.d)).toBeLessThan(0.006);
        cav = Math.max(cav, f.cav);
      }
    expect(hi - lo).toBeGreaterThan(0.002);
    expect(cav).toBeGreaterThan(0.5);
  });

  it("costura: um vergão no meio com valas dos lados", () => {
    expect(seamRidge(0)).toBeGreaterThan(0.0004);
    expect(seamRidge(0.0032)).toBeLessThan(0);
    expect(Math.abs(seamRidge(0.012))).toBeLessThan(1e-5);
  });
});
