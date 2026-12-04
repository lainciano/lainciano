import { describe, expect, it, vi } from "vitest";
import { clampSeatLook, createSeatWatch } from "./seat";

describe("createSeatWatch", () => {
  it("avisa ao sentar e ao levantar, uma vez cada", () => {
    const hush = vi.fn();
    const w = createSeatWatch(hush);
    w.update(false);
    w.update(true);
    w.update(true);
    w.update(false);
    w.update(false);
    expect(hush.mock.calls).toEqual([[true], [false]]);
  });
  it("reset levanta quem ficou sentado e não avisa de novo", () => {
    const hush = vi.fn();
    const w = createSeatWatch(hush);
    w.update(true);
    w.reset();
    w.reset();
    expect(hush.mock.calls).toEqual([[true], [false]]);
  });
});

describe("clampSeatLook (controles R9)", () => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const front = rad(-90);
  const at = (yaw: number, pitch: number) => ({ yaw: front + rad(yaw), pitch: rad(pitch) });
  const by = (yaw: number, pitch: number) => ({ yaw: rad(yaw), pitch: rad(pitch) });
  const rel = (v: { yaw: number; pitch: number }) => ({ yaw: ((v.yaw - front) * 180) / Math.PI, pitch: (v.pitch * 180) / Math.PI });

  it("sentado não passa de yaw ±100° nem pitch −45°/+60°", () => {
    for (const [yaw, pitch, wantYaw, wantPitch] of [
      [150, 80, 100, 60],
      [-150, -80, -100, -45],
      [400, 0, 100, 0],
      [30, 10, 30, 10],
    ]) {
      const out = rel(clampSeatLook(at(0, 0), by(yaw, pitch), front));
      expect(out.yaw).toBeCloseTo(wantYaw, 6);
      expect(out.pitch).toBeCloseTo(wantPitch, 6);
    }
  });

  it("a frente perto de ±180° não dá a volta", () => {
    const out = clampSeatLook({ yaw: Math.PI - 0.1, pitch: 0 }, { yaw: 0.3, pitch: 0 }, -Math.PI);
    expect(out.yaw).toBeCloseTo(Math.PI + 0.2, 6);
  });

  it("quem está fora do limite (no meio do giro ao sentar) não salta: só pode voltar", () => {
    expect(rel(clampSeatLook(at(140, 0), by(10, 0), front)).yaw).toBeCloseTo(140, 6);
    expect(rel(clampSeatLook(at(140, 0), by(-10, 0), front)).yaw).toBeCloseTo(130, 6);
    expect(rel(clampSeatLook(at(0, -70), by(0, -5), front)).pitch).toBeCloseTo(-70, 6);
  });
});
