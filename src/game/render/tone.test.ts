import { describe, expect, it } from "vitest";
import { GRADE, TONE, TONE_GLSL, uchimura } from "./tone";

describe("curva Uchimura", () => {
  it("zero é zero, monótona até 8, teto perto de 1", () => {
    expect(uchimura(0)).toBe(0);
    let prev = -1;
    for (let i = 0; i <= 200; i++) {
      const v = uchimura((i / 200) * 8);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(uchimura(8)).toBeLessThanOrEqual(1);
    expect(uchimura(8)).toBeGreaterThanOrEqual(0.97);
  });
  it("cinza médio fica perto de onde está", () => {
    expect(uchimura(0.18)).toBeGreaterThan(0.16);
    expect(uchimura(0.18)).toBeLessThan(0.24);
  });
  it("o GLSL usa as mesmas constantes", () => {
    for (const v of Object.values(TONE)) expect(TONE_GLSL).toContain(v.toFixed(2));
  });
  it("a gradação tem as chaves que a cadeia usa", () => {
    expect(GRADE).toMatchObject({ exposure: 1.6, grain: 0.035, bloom: 0.24 });
  });
});

describe("tom de lembrança (Episódio 2, E5: a viagem pelo diário)", () => {
  it("tinta sobre papel quente: sombras e altas puxam para o sépia, grão alto, um pouco mais escuro", async () => {
    const { gradeFor, GRADE: G } = await import("./tone");
    const m = gradeFor("lembranca");
    expect(m.grain).toBeGreaterThan(G.grain * 2);
    expect(m.shadowTint[0]).toBeGreaterThan(m.shadowTint[2]);
    expect(m.highlightTint[0]).toBeGreaterThan(m.highlightTint[2]);
    expect(m.exposure).toBeLessThan(G.exposure);
    expect(gradeFor(null)).toEqual({ exposure: G.exposure, shadowTint: G.shadowTint, highlightTint: G.highlightTint, grain: G.grain });
  });
});
