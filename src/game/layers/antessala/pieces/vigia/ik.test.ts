import { describe, expect, it } from "vitest";
import { mulberry } from "../../../../render/paint";
import { hindTarget, metatarsusPitch, POLE, solveTwoBone } from "./ik";
import type { V3 } from "./skeleton";

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const finite = (v: V3) => v.every(Number.isFinite);

describe("IK de dois ossos", () => {
  const root: V3 = [0, 0.42, 0];
  it("alvo alcançável: chega, mantém os comprimentos", () => {
    const r = solveTwoBone(root, [0, 0.08, 0.05], 0.15, 0.245, POLE.FL);
    expect(r.reached).toBe(true);
    expect(len(sub(r.end, [0, 0.08, 0.05]))).toBeLessThan(1e-4);
    expect(len(sub(r.mid, root))).toBeCloseTo(0.15, 5);
    expect(len(sub(r.end, r.mid))).toBeCloseTo(0.245, 5);
  });
  it("alvo longe: estica a 99,5% na direção dele", () => {
    const r = solveTwoBone(root, [0, -0.38, 0], 0.15, 0.245, POLE.FL);
    expect(r.reached).toBe(false);
    expect(len(sub(r.end, root))).toBeCloseTo(0.995 * 0.395, 5);
    expect(r.end[0]).toBeCloseTo(0, 6);
    expect(r.end[2]).toBeCloseTo(0, 6);
  });
  it("o joelho nunca inverte: 500 alvos da semente 9", () => {
    const rnd = mulberry(9);
    for (let i = 0; i < 500; i++) {
      const d = 0.12 + rnd() * 0.26;
      const a = (rnd() - 0.5) * 1.6;
      const target: V3 = [(rnd() - 0.5) * 0.1, root[1] - Math.cos(a) * d, Math.sin(a) * d];
      for (const pole of [POLE.FL, POLE.HL]) {
        const r = solveTwoBone(root, target, 0.15, 0.245, pole);
        // a parte do joelho fora da reta raiz→pata aponta para o lado do polo
        const axis = sub(r.end, root);
        const al = len(axis);
        const rel = sub(r.mid, root);
        const k = dot(rel, axis) / (al * al);
        const off: V3 = [rel[0] - axis[0] * k, rel[1] - axis[1] * k, rel[2] - axis[2] * k];
        expect(dot(off, pole)).toBeGreaterThanOrEqual(-1e-6);
        expect(finite(r.mid) && finite(r.end)).toBe(true);
      }
    }
  });
  it("casos degenerados ficam finitos", () => {
    for (const [t, pole] of [[root, POLE.FL], [[0, 0, 0], [0, -1, 0]], [[0, 0.2, 0], [0, 1, 0]]] as [V3, V3][]) {
      const r = solveTwoBone(root, t, 0.2, 0.2, pole);
      expect(finite(r.mid) && finite(r.end)).toBe(true);
    }
  });
});

describe("perna traseira", () => {
  it("metatarso: 12° para trás em apoio, até 55° em balanço", () => {
    expect(metatarsusPitch(true, 0)).toBeCloseTo((12 * Math.PI) / 180, 6);
    expect(metatarsusPitch(false, 1)).toBeCloseTo((55 * Math.PI) / 180, 6);
    expect(metatarsusPitch(false, 0)).toBeCloseTo((12 * Math.PI) / 180, 6);
  });
  it("jarrete = pata − metatarso", () => {
    const h = hindTarget([0.075, 0, -0.25], (12 * Math.PI) / 180, 0.15);
    expect(h[1]).toBeCloseTo(0.15 * Math.cos((12 * Math.PI) / 180), 6);
    expect(h[2]).toBeLessThan(-0.25);
    expect(h[0]).toBe(0.075);
  });
});
