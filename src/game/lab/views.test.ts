import { describe, expect, it } from "vitest";
import { viewPose, LAB_VIEWS, type V3 } from "./views";

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const SIZE: V3 = [0.3, 0.2, 0.1];

describe("poses das vistas do visualizador", () => {
  it("silhueta: o olho fica a 3,0 m do alvo (arte 3.4, regra 7)", () => {
    const { eye, target } = viewPose(SIZE, "silhueta");
    expect(Math.abs(dist(eye, target) - 3)).toBeLessThanOrEqual(0.01);
  });

  it("topo: o olho está acima do alvo e a câmera olha para baixo (pitch -90°)", () => {
    const { eye, target, pitch } = viewPose(SIZE, "topo");
    expect(eye[1]).toBeGreaterThan(target[1]);
    expect((pitch * 180) / Math.PI).toBeGreaterThanOrEqual(-91);
    expect((pitch * 180) / Math.PI).toBeLessThanOrEqual(-89);
  });

  it("frente olha de +z para o centro; 34 está de lado e um pouco acima", () => {
    const f = viewPose(SIZE, "frente");
    expect(f.eye[0]).toBeCloseTo(0, 6);
    expect(f.eye[2]).toBeGreaterThan(0);
    const q = viewPose(SIZE, "34");
    expect(q.eye[0]).toBeGreaterThan(0);
    expect(q.eye[1]).toBeGreaterThan(0);
  });

  it("peça maior pede olho mais longe nas vistas de enquadramento (não na silhueta, fixa em 3 m)", () => {
    const small = viewPose([0.1, 0.1, 0.1], "34");
    const big = viewPose([1.7, 1.0, 0.8], "34");
    expect(dist(big.eye, big.target)).toBeGreaterThan(dist(small.eye, small.target));
    expect(viewPose([1.7, 1, 0.8], "silhueta").dist).toBeCloseTo(viewPose([0.1, 0.1, 0.1], "silhueta").dist, 6);
  });

  it("toda vista declarada tem pose finita", () => {
    for (const v of LAB_VIEWS) {
      const p = viewPose(SIZE, v);
      for (const n of [...p.eye, ...p.target, p.yaw, p.pitch, p.dist]) expect(Number.isFinite(n)).toBe(true);
    }
  });
});
