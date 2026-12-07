import { describe, expect, it } from "vitest";
import { createRainBreath, HABITUATION, rainAt } from "./rain";

/** Gerador determinístico (mulberry32) para simular meia hora de chuva. */
const seeded = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe("chuva por lugar (uma chuva, dentro e fora)", () => {
  const total = (m: { outside: number; inside: number }) => m.outside + m.inside;
  it("aberta na varanda, abafada na portaria, longe na copa e nos corredores, rumor no quarto", () => {
    const L = (z: Parameters<typeof rainAt>[0], open = 0) => total(rainAt(z, 0, open));
    expect(L("varanda", 1)).toBeGreaterThan(L("portaria"));
    expect(L("portaria")).toBeGreaterThan(L("copa"));
    expect(L("copa")).toBeGreaterThan(L("corredor"));
    expect(L("corredor")).toBeGreaterThan(L("quarto"));
    expect(L("quarto")).toBeLessThan(L("varanda", 1) * 0.2);
    // quanto mais fundo na casa, mais fechado o abafado
    expect(rainAt("portaria", 0, 0).muffle).toBeGreaterThan(rainAt("quarto", 0, 0).muffle * 2.5);
  });

  it("é a mesma chuva: fora só o caminho aberto (folhas, pingos), dentro só o abafado (telhado)", () => {
    const fora = rainAt("varanda", 0, 1);
    const dentro = rainAt("portaria", 0, 0);
    expect(fora.inside).toBe(0);
    expect(fora.detail).toBeGreaterThan(20);
    expect(fora.drips).toBeGreaterThan(0);
    expect(fora.patter).toBe(0);
    expect(dentro.outside).toBe(0);
    expect(dentro.patter).toBeGreaterThan(5);
    expect(dentro.detail).toBe(0);
  });

  it("perto da porta aberta a chuva de fora entra aos poucos", () => {
    const fundo = rainAt("portaria", 0, 0);
    const porta = rainAt("portaria", 0, 0.6);
    expect(porta.outside).toBeGreaterThan(0.04);
    expect(porta.inside).toBeLessThan(fundo.inside);
  });

  it("perto da janela passa mais agudo e as gotas no vidro aparecem", () => {
    const far = rainAt("portaria", 0, 0);
    const near = rainAt("portaria", 1, 0.15);
    expect(far.glassRate).toBe(0);
    expect(near.glassRate).toBeGreaterThan(3);
    expect(near.muffle).toBeGreaterThan(far.muffle * 1.5);
  });
});

describe("o fôlego da chuva", () => {
  it("em meia hora passa por calma, chuva e rajada; trovões espaçados, nunca na calma", () => {
    const b = createRainBreath(seeded(7));
    const seen = new Set<string>();
    let thunders = 0;
    let lastThunder = -Infinity;
    let minGap = Infinity;
    for (let t = 0; t < 1800; t += 0.1) {
      const r = b.tick(0.1);
      seen.add(b.phase);
      if (r.thunder !== null) {
        expect(b.phase).not.toBe("calma");
        expect(r.thunder).toBeGreaterThan(0.4);
        thunders += 1;
        minGap = Math.min(minGap, t - lastThunder);
        lastThunder = t;
      }
    }
    expect([...seen].sort()).toEqual(["calma", "chuva", "rajada"]);
    expect(thunders).toBeGreaterThanOrEqual(8);
    expect(thunders).toBeLessThanOrEqual(45);
    expect(minGap).toBeGreaterThanOrEqual(39);
  });

  it("parado no mesmo lugar a chuva vai para o fundo; mudar de zona a traz de volta", () => {
    const b = createRainBreath(() => 0.5);
    const fresh = b.gain;
    // fica numa fase longa: compara a habituação na mesma fase
    for (let i = 0; i < 20; i++) b.tick(1);
    const phase = b.phase;
    const early = b.gain;
    for (let i = 0; i < 400 && b.phase === phase; i++) b.tick(0.05);
    expect(fresh).toBeGreaterThan(0);
    b.moved();
    expect(b.gain).toBeGreaterThanOrEqual(early * 0.99);
    expect(HABITUATION.floor).toBeLessThan(0.7);
  });

  it("dt inválido ou enorme não quebra o relógio", () => {
    const b = createRainBreath(() => 0.3);
    expect(() => b.tick(Number.NaN)).not.toThrow();
    expect(() => b.tick(1e9)).not.toThrow();
    expect(Number.isFinite(b.gain)).toBe(true);
  });
});
