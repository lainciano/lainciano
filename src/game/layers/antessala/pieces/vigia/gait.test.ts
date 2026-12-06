import { describe, expect, it } from "vitest";
import { GAIT_REST, GAITS, gaitPose, stepGait, type GaitState } from "./gait";
import { LEGS, type Leg } from "./skeleton";

const LEG_IDS: Leg[] = ["FL", "FR", "HL", "HR"];
const DT = 1 / 120;
function run(s: GaitState, speed: number, seconds: number, each?: (prev: GaitState, now: GaitState) => void) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const next = stepGait(s, speed, DT);
    each?.(s, next);
    s = next;
  }
  return s;
}

describe("andar", () => {
  it("a 0,8 m/s a pata em apoio não patina, no máximo 2 no ar, balanço na altura certa", () => {
    let top = 0;
    let s = run(GAIT_REST, 0.8, 1);
    s = run(s, 0.8, GAITS.walk.period * 3, (a, b) => {
      const pa = gaitPose(a);
      const pb = gaitPose(b);
      let air = 0;
      for (const leg of LEG_IDS) {
        if (!pb.planted[leg]) air++;
        top = Math.max(top, pb.feet[leg][1]);
        if (pa.planted[leg] && pb.planted[leg]) expect((pb.feet[leg][2] - pa.feet[leg][2]) / DT).toBeCloseTo(-0.8, 1);
      }
      expect(air).toBeLessThanOrEqual(2);
    });
    expect(Math.abs(top - GAITS.walk.lift)).toBeLessThanOrEqual(0.005);
  });
  it("parar: em 0,4 s as quatro patas assentam no repouso", () => {
    const s = run(run(GAIT_REST, 0.8, 2), 0, 0.45);
    const p = gaitPose(s);
    for (const leg of LEG_IDS) {
      expect(p.planted[leg]).toBe(true);
      for (let k = 0; k < 3; k++) expect(Math.abs(p.feet[leg][k] - LEGS[leg].restFoot[k])).toBeLessThanOrEqual(0.001);
    }
  });
  it("ré: a fase anda para trás e a pata em apoio vai para a frente", () => {
    const a = run(GAIT_REST, -0.4, 1);
    const b = stepGait(a, -0.4, DT);
    const d = b.phase - a.phase;
    expect(d < 0 || d > 0.5).toBe(true);
    const pa = gaitPose(a);
    const pb = gaitPose(b);
    const leg = LEG_IDS.find((l) => pa.planted[l] && pb.planted[l]) as Leg;
    expect((pb.feet[leg][2] - pa.feet[leg][2]) / DT).toBeCloseTo(0.4, 1);
  });
  it("trote acima de 1,1 m/s: as diagonais andam juntas", () => {
    const s = run(GAIT_REST, 2, 2);
    for (let i = 0; i < 60; i++) {
      const p = gaitPose(run(s, 2, i * DT));
      expect(p.planted.HL).toBe(p.planted.FR);
      expect(p.planted.HR).toBe(p.planted.FL);
    }
  });
  it("velocidade enorme satura em 3 m/s; dt 0 não muda nada", () => {
    expect(run(GAIT_REST, 50, 1)).toEqual(run(GAIT_REST, 3, 1));
    const s = run(GAIT_REST, 0.8, 0.5);
    expect(stepGait(s, 0.8, 0)).toEqual(s);
  });
});
