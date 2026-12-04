import { describe, expect, it } from "vitest";
import type { Action } from "./actions";
import { createKeyTurn } from "./keyboard";

// Giro pelas setas (controles R7) sobre um rAF falso: o relógio é o do teste.

function rig() {
  let queued: ((t: number) => void) | null = null;
  const win = {
    requestAnimationFrame: (fn: (t: number) => void) => {
      queued = fn;
      return 1;
    },
    cancelAnimationFrame: () => {
      queued = null;
    },
  } as unknown as Window;
  const actions: Action[] = [];
  const turning = createKeyTurn(win, () => "walk", (a) => actions.push(a));
  let now = 1000;
  /** Um quadro `seconds` depois; devolve o giro (rad) que ele mandou. */
  const frame = (seconds: number) => {
    now += seconds * 1000;
    const fn = queued;
    queued = null;
    actions.length = 0;
    fn?.(now);
    const sum = { yaw: 0, pitch: 0 };
    for (const a of actions) {
      if (a.type !== "turn") continue;
      sum.yaw += a.yaw;
      sum.pitch += a.pitch;
    }
    return sum;
  };
  return { turning, frame };
}

describe("giro pelas setas (R7)", () => {
  it("setas: 1,6 rad/s após 0,15 s; 0,8 em 0,075", () => {
    const r = rig();
    r.turning.press("ArrowLeft", { yaw: 1, pitch: 0 });
    r.frame(0);
    const rates: number[] = [];
    for (let k = 1; k <= 300; k++) rates.push(r.frame(0.001).yaw / 0.001);
    expect(rates[0]).toBeLessThan(0.05);
    expect(rates[75]).toBeCloseTo(0.8, 1);
    expect(rates[151]).toBeCloseTo(1.6, 6);
    expect(rates[299]).toBeCloseTo(1.6, 6);
    expect(Math.max(...rates)).toBeLessThanOrEqual(1.6 + 1e-6);
  });

  it("o ângulo não depende do tamanho do quadro; soltar para e apertar de novo recomeça a rampa", () => {
    const r = rig();
    r.turning.press("ArrowRight", { yaw: -1, pitch: 0 });
    r.frame(0);
    let total = 0;
    for (let k = 0; k < 10; k++) total += r.frame(0.05).yaw;
    expect(total).toBeCloseTo(-1.6 * (0.5 - 0.075), 9);
    expect(r.turning.release("ArrowRight")).toBe(true);
    expect(r.frame(0.05).yaw).toBe(0);
    r.turning.press("ArrowRight", { yaw: -1, pitch: 0 });
    r.frame(0);
    expect(r.frame(0.05).yaw).toBeCloseTo(-(1.6 * 0.05 * 0.05) / 0.3, 9);
  });

  it("olhar para cima tem a própria rampa (0,6 da de lado) sem reiniciar a do giro em curso", () => {
    const r = rig();
    r.turning.press("ArrowLeft", { yaw: 1, pitch: 0 });
    r.frame(0);
    for (let k = 0; k < 4; k++) r.frame(0.05);
    r.turning.press("Home", { yaw: 0, pitch: 1 });
    const f = r.frame(0.05);
    expect(f.yaw).toBeCloseTo(1.6 * 0.05, 9);
    expect(f.pitch).toBeCloseTo((0.96 * 0.05 * 0.05) / 0.3, 9);
  });
});
