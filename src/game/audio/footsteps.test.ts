import { describe, expect, it } from "vitest";
import type { SurfaceMaterial } from "../world/surfaces";
import { createStepClock, FOOTSTEP_TAKES, footstepParams, GAIT_SPEED, nextSeed, stepInterval, strideLength, takeOf } from "./footsteps";

const SURFACES: SurfaceMaterial[] = ["granilite", "tapete", "madeira", "tabua-solta", "metal", "papel", "vidro", "tecido", "ceramica"];

describe("stepInterval", () => {
  it("andar a 1,4 m/s dá ~0,55 s", () => {
    expect(stepInterval(1.4, false)).toBeCloseTo(0.55, 2);
  });
  it("apertar o passo é mais rápido que andar (~0,38 s a 2,2 m/s)", () => {
    expect(stepInterval(2.2, false)).toBeLessThan(stepInterval(1.4, false));
    expect(stepInterval(2.2, false)).toBeCloseTo(0.38, 2);
  });
  it("agachado espaça ×1,4", () => {
    expect(stepInterval(1.4, true)).toBeCloseTo(stepInterval(1.4, false) * 1.4, 6);
    expect(stepInterval(1.4, true)).toBeGreaterThan(stepInterval(1.4, false));
  });
  it("cada andadura tem a sua passada: velocidade × intervalo", () => {
    expect(GAIT_SPEED).toEqual({ walk: 1.4, run: 2.2, crouch: 0.8 });
    expect(strideLength("walk")).toBeCloseTo(0.77, 6);
    expect(strideLength("run")).toBeCloseTo(2.2 * stepInterval(2.2, false), 6);
    expect(strideLength("crouch")).toBeCloseTo(0.8 * stepInterval(0.8, true), 6);
  });
  it("velocidade inválida ou zero não explode", () => {
    for (const v of [0, -1, Number.NaN, Infinity]) {
      const s = stepInterval(v, false);
      expect(Number.isFinite(s)).toBe(true);
      expect(s).toBeGreaterThan(0);
    }
  });
});

describe("footstepParams", () => {
  it("a mesma semente dá os mesmos parâmetros", () => {
    for (const s of SURFACES) expect(footstepParams(s, 7)).toEqual(footstepParams(s, 7));
  });
  it("tapete é mais baixo que granilite em toda tomada", () => {
    for (let seed = 0; seed < 8; seed++) expect(footstepParams("tapete", seed).gain).toBeLessThan(footstepParams("granilite", seed).gain);
  });
  it("cada superfície tem de 3 a 5 tomadas diferentes", () => {
    for (const s of SURFACES) {
      const takes = new Set(Array.from({ length: 200 }, (_, seed) => JSON.stringify(footstepParams(s, seed))));
      expect(takes.size, s).toBeGreaterThanOrEqual(3);
      expect(takes.size, s).toBeLessThanOrEqual(5);
    }
  });
  it("só a tábua solta range", () => {
    for (const s of SURFACES) {
      const creak = footstepParams(s, 1).creak;
      if (s === "tabua-solta") {
        expect(creak).toBeDefined();
        expect(creak!.to).toBeLessThan(creak!.from);
      } else expect(creak, s).toBeUndefined();
    }
  });
  it("parâmetros sempre finitos e positivos", () => {
    for (const s of SURFACES) for (const seed of [0, 1, 2.7, -3, Number.NaN, 1e9]) {
      const p = footstepParams(s, seed);
      for (const v of [p.filter, p.q, p.gain, p.dur]) expect(v).toBeGreaterThan(0);
      expect(p.gain).toBeLessThanOrEqual(1);
    }
  });
});

describe("nextSeed", () => {
  it("nunca repete a tomada anterior e cobre todas", () => {
    let seed = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const next = nextSeed(seed, (i * 0.6180339887) % 1);
      expect(takeOf(next)).not.toBe(takeOf(seed));
      expect(next).toBeLessThan(FOOTSTEP_TAKES);
      seen.add(takeOf(next));
      seed = next;
    }
    expect(seen.size).toBe(FOOTSTEP_TAKES);
  });
  it("rand perto de 1 continua dentro das tomadas", () => {
    expect(takeOf(nextSeed(2, 0.9999999))).not.toBe(2);
  });
});

describe("createStepClock (o passo e o balanço leem a mesma fase)", () => {
  it("o 1º passo vem depois de meia passada; depois, um por passada, e a fase conta os passos", () => {
    const c = createStepClock();
    expect(c.advance(0.38, 0.77)).toBe(false);
    expect(c.advance(0.01, 0.77)).toBe(true);
    const at = c.phase;
    expect(at - Math.floor(at)).toBeLessThan(0.02);
    expect(c.advance(0.7, 0.77)).toBe(false);
    expect(c.advance(0.08, 0.77)).toBe(true);
    expect(Math.floor(c.phase)).toBe(Math.floor(at) + 1);
  });
  it("trocar de andadura no meio do passo não faz a fase saltar", () => {
    const c = createStepClock();
    c.advance(0.2, 0.77);
    const before = c.phase;
    c.advance(0, 0.846);
    expect(c.phase).toBe(before);
  });
  it("descansar volta a meia passada só no passo seguinte (nada salta parado)", () => {
    const c = createStepClock();
    c.advance(0.6, 0.77);
    const held = c.phase;
    c.rest();
    expect(c.phase).toBe(held);
    c.advance(0, 0.77);
    expect(c.phase - Math.floor(c.phase)).toBeCloseTo(0.5, 6);
  });
});
