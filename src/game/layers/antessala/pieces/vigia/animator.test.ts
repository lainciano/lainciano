import { describe, expect, it } from "vitest";
import { createDogAnimator, LOOK_LIMIT, type DogFrame, type DogInput } from "./animator";
import { POSE_GRAPH, posePath, POSES, type PoseId } from "./poses";
import { BONE_INDEX, BONES, boneLength, type BoneId, type Leg } from "./skeleton";

const IDLE: DogInput = { pose: "em-pe", speed: 0, turn: 0, lookAt: null, wag: 0, ears: 0, bark: false, breathing: 0 };
const LEGS: Leg[] = ["FL", "FR", "HL", "HR"];
const P = (f: DogFrame, id: BoneId) => [f.world[BONE_INDEX[id] * 3], f.world[BONE_INDEX[id] * 3 + 1], f.world[BONE_INDEX[id] * 3 + 2]];
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const settle = (pose: PoseId) => {
  const a = createDogAnimator(1);
  a.reset(pose);
  let f = a.update({ ...IDLE, pose }, 1 / 60, 0);
  for (let i = 1; i < 30; i++) f = a.update({ ...IDLE, pose }, 1 / 60, i / 60);
  return f;
};
const finite = (f: DogFrame) => Array.from(f.world).every(Number.isFinite) && Array.from(f.rot).every(Number.isFinite);

describe("poses paradas", () => {
  for (const pose of Object.keys(POSES) as PoseId[]) {
    it(`${pose}: patas no chão, IK alcança, ossos não esticam, nada abaixo do chão`, () => {
      const f = settle(pose);
      expect(finite(f)).toBe(true);
      for (const leg of LEGS) {
        expect(f.feet[leg][1]).toBeGreaterThanOrEqual(0);
        expect(f.feet[leg][1]).toBeLessThanOrEqual(0.005);
        expect(f.reached[leg]).toBe(true);
      }
      for (const b of BONES) {
        const child = BONES.find((c) => c.parent === b.id);
        if (!child || b.id === "root") continue;
        expect(Math.abs(dist(P(f, b.id), P(f, child.id)) - boneLength(b.id)), `${b.id}`).toBeLessThan(0.001);
      }
      for (const id of ["foreArmL", "foreArmR", "shinL", "shinR", "hockL", "hockR"] as BoneId[]) expect(P(f, id)[1], id).toBeGreaterThanOrEqual(0);
    });
  }
  it("deitado e sentado ficam baixos", () => {
    expect(P(settle("deitado"), "hips")[1]).toBeLessThanOrEqual(0.16);
    expect(P(settle("sentado"), "hips")[1]).toBeLessThanOrEqual(0.24);
  });
});

describe("grafo de poses", () => {
  it("caminho mais curto", () => {
    expect(posePath("deitado", "bebendo")).toEqual(["deitado", "sentado", "em-pe", "bebendo"]);
    expect(posePath("em-pe", "em-pe")).toEqual(["em-pe"]);
    expect(POSE_GRAPH["em-pe"].sentado).toBe(0.9);
  });
  it("trocar de ideia no meio não dá salto, e os joelhos não afundam", () => {
    const a = createDogAnimator(1);
    let prev = a.update(IDLE, 1 / 60, 0);
    const seen = new Set<PoseId>();
    for (let i = 1; i < 60 * 5; i++) {
      const pose: PoseId = i < 18 ? "deitado" : "em-pe";
      const f = a.update({ ...IDLE, pose }, 1 / 60, i / 60);
      expect(dist(P(f, "hips"), P(prev, "hips"))).toBeLessThanOrEqual(0.02);
      for (const id of ["foreArmL", "shinL", "hockL"] as BoneId[]) expect(P(f, id)[1]).toBeGreaterThanOrEqual(-1e-6);
      seen.add(a.current());
      prev = f;
    }
    expect(a.current()).toBe("em-pe");
    expect(seen.has("deitado")).toBe(false);
  });
});

describe("camadas", () => {
  it("olhar para trás satura no limite; alvo colado é ignorado", () => {
    const a = createDogAnimator(1);
    let f = a.update(IDLE, 1 / 60, 0);
    for (let i = 1; i < 240; i++) f = a.update({ ...IDLE, lookAt: [0.5, 0.4, -2] }, 1 / 60, i / 60);
    expect(Math.abs(f.look.yaw)).toBeCloseTo(LOOK_LIMIT.yaw, 2);
    const b = createDogAnimator(1);
    let g = b.update(IDLE, 1 / 60, 0);
    for (let i = 1; i < 120; i++) g = b.update({ ...IDLE, lookAt: [0.02, 0.68, 0.5] }, 1 / 60, i / 60);
    expect(Math.abs(g.look.yaw)).toBeLessThan(1e-6);
  });
  it("andar só em pé", () => {
    const a = createDogAnimator(1);
    a.reset("sentado");
    let f = a.update({ ...IDLE, pose: "sentado", speed: 0.8 }, 1 / 60, 0);
    for (let i = 1; i < 60; i++) f = a.update({ ...IDLE, pose: "sentado", speed: 0.8 }, 1 / 60, i / 60);
    for (const leg of LEGS) expect(f.planted[leg]).toBe(true);
    expect(a.current()).toBe("sentado");
  });
  it("latido: 0,45 s, não redispara segurado", () => {
    const a = createDogAnimator(1);
    let frames = 0;
    for (let i = 0; i < 120; i++) if (a.update({ ...IDLE, bark: i >= 10 }, 1 / 60, i / 60).barking) frames++;
    expect(Math.abs(frames - 27)).toBeLessThanOrEqual(1);
  });
  it("ofegar abre a boca e põe a língua para fora", () => {
    const a = createDogAnimator(1);
    let f = a.update(IDLE, 1 / 60, 0);
    for (let i = 1; i < 60; i++) f = a.update({ ...IDLE, breathing: 0.9 }, 1 / 60, i / 60);
    expect(f.tongue).toBeGreaterThan(0.5);
    expect(f.jaw).toBeGreaterThan(0.2);
  });
  it("girar no lugar: 1,5 rad em 1 s, levantando e plantando as quatro patas", () => {
    const a = createDogAnimator(1);
    const lifted = new Set<Leg>();
    let f = a.update(IDLE, 1 / 60, 0);
    for (let i = 1; i <= 60; i++) {
      f = a.update({ ...IDLE, turn: 1.5 }, 1 / 60, i / 60);
      for (const leg of LEGS) if (!f.planted[leg]) lifted.add(leg);
    }
    expect(Math.abs(f.heading - 1.5)).toBeLessThanOrEqual(0.1);
    expect(lifted.size).toBe(4);
  });
});

describe("tempo", () => {
  it("dt 0 repete o quadro; dt grande não quebra; mesma semente, mesmo resultado", () => {
    const a = createDogAnimator(7);
    const b = createDogAnimator(7);
    const input = { ...IDLE, speed: 0.8, wag: 0.5 };
    for (let i = 0; i < 30; i++) {
      const fa = a.update(input, 1 / 60, i / 60);
      expect(Array.from(b.update(input, 1 / 60, i / 60).world)).toEqual(Array.from(fa.world));
    }
    const one = Array.from(a.update(input, 0, 0.5).world);
    expect(Array.from(a.update(input, 0, 0.5).world)).toEqual(one);
    expect(finite(a.update(input, 2, 2.5))).toBe(true);
  });
});
