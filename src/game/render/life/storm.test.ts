import { describe, expect, it } from "vitest";
import { createStorm, flashOf, STORM, stepStorm, strikeNow, type StormEnv, type StormState } from "./storm";

const WET: StormEnv = { raining: true, reduced: false };
const DRY: StormEnv = { raining: false, reduced: false };
const SOFT: StormEnv = { raining: true, reduced: true };

/** Anda `seconds` em passos de `dt` e devolve os instantes dos raios e o maior clarão. */
function run(state: StormState, seconds: number, env: StormEnv, dt = 1 / 30) {
  const strikes: number[] = [];
  const flashes: number[] = [];
  let s = state;
  for (let t = 0; t < seconds; t += dt) {
    const r = stepStorm(s, dt, env);
    s = r.state;
    if (r.struck !== null) strikes.push(t);
    flashes.push(r.flash);
  }
  return { state: s, strikes, flashes, peak: Math.max(0, ...flashes) };
}

describe("storm (relâmpago por dados)", () => {
  it("é determinístico pela semente", () => {
    const a = run(createStorm(7), 400, WET);
    const b = run(createStorm(7), 400, WET);
    const c = run(createStorm(8), 400, WET);
    expect(a.strikes).toEqual(b.strikes);
    expect(a.strikes).not.toEqual(c.strikes);
  });

  it("sem chuva não cai raio", () => {
    const r = run(createStorm(3), 1000, DRY);
    expect(r.strikes).toEqual([]);
    expect(r.peak).toBe(0);
  });

  it("na chuva cai raio no intervalo da prova (24–54 s entre um e outro)", () => {
    const r = run(createStorm(11), 900, WET);
    expect(r.strikes.length).toBeGreaterThan(10);
    for (let i = 1; i < r.strikes.length; i++) {
      const gap = r.strikes[i] - r.strikes[i - 1];
      expect(gap).toBeGreaterThanOrEqual(STORM.gap[0] - 0.1);
      expect(gap).toBeLessThanOrEqual(STORM.gap[1] + 0.1);
    }
  });

  it("o clarão forte pisca (estrobo), chega a 1 e some em menos de 2 s", () => {
    let s = strikeNow(createStorm(1), 1, WET);
    const seen: number[] = [];
    for (let i = 0; i < 90; i++) {
      const r = stepStorm(s, 1 / 60, WET);
      s = r.state;
      seen.push(r.flash);
    }
    expect(Math.max(...seen)).toBeGreaterThan(0.6);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
    // não é monótono depois do pico: há quedas e voltas (os pulsos e o tremor)
    const peakAt = seen.indexOf(Math.max(...seen));
    const after = seen.slice(peakAt);
    expect(after.some((v, i) => i > 0 && v > after[i - 1] + 0.05)).toBe(true);
    for (let i = 0; i < 60; i++) s = stepStorm(s, 1 / 60, WET).state;
    expect(stepStorm(s, 1 / 60, WET).flash).toBeLessThan(0.01);
    expect(s.strike).toBeNull();
  });

  it("movimento reduzido: raro, suave (sobe devagar, sem estrobo) e fraco", () => {
    const r = run(createStorm(11), 1200, SOFT);
    for (let i = 1; i < r.strikes.length; i++) expect(r.strikes[i] - r.strikes[i - 1]).toBeGreaterThanOrEqual(STORM.softGap[0] - 0.1);
    let s = strikeNow(createStorm(1), 1, SOFT);
    const seen: number[] = [];
    for (let i = 0; i < 240; i++) {
      const res = stepStorm(s, 1 / 60, SOFT);
      s = res.state;
      seen.push(res.flash);
    }
    expect(seen[0]).toBeLessThan(0.1);
    const peak = Math.max(...seen);
    expect(peak).toBeLessThanOrEqual(STORM.softPeak + 1e-6);
    const at = seen.indexOf(peak);
    // sobe sem voltar e desce sem voltar
    for (let i = 1; i <= at; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1] - 1e-9);
    for (let i = at + 1; i < seen.length; i++) expect(seen[i]).toBeLessThanOrEqual(seen[i - 1] + 1e-9);
  });

  it("o trovão do áudio dispara o raio e adia o próprio relógio (um só céu)", () => {
    let s = createStorm(5);
    s = strikeNow(s, 0.8, WET);
    expect(s.strike?.strength).toBeCloseTo(0.8);
    const r = run(s, STORM.defer - 1, WET);
    expect(r.strikes).toEqual([]);
  });

  it("movimento reduzido: trovão perto do último raio não pisca de novo", () => {
    let s = strikeNow(createStorm(5), 1, SOFT);
    s = run(s, 10, SOFT).state;
    const again = strikeNow(s, 1, SOFT);
    expect(again.strike).toBeNull();
  });

  it("flashOf é a mesma curva que o passo devolve (foto com ?raio=1 usa o pico)", () => {
    expect(flashOf({ age: 0, strength: 1, soft: false, phase: 0 })).toBeGreaterThan(0.6);
    expect(flashOf({ age: 5, strength: 1, soft: false, phase: 0 })).toBeLessThan(0.001);
    expect(flashOf({ age: STORM.softRise, strength: 1, soft: true, phase: 0 })).toBeCloseTo(STORM.softPeak, 2);
  });
});
