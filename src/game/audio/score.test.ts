import { describe, expect, it } from "vitest";
import { cueFor, MOMENT_SHAPE, MUSIC_STYLES, DEFAULT_STYLE } from "./score";
import { SOUND_ZONES } from "./zones";

describe("a trilha por sala", () => {
  it("cada zona tem uma cena própria (raiz, acorde e sala) e nenhuma passa do nível da portaria", () => {
    const keys = new Set<string>();
    for (const z of SOUND_ZONES) {
      const c = cueFor(z, "cigarras");
      expect(c.chord.length).toBeGreaterThan(0);
      expect(c.level).toBeGreaterThan(0);
      expect(c.level).toBeLessThanOrEqual(1);
      expect(c.reverb).toBeGreaterThan(0);
      keys.add(`${c.root}:${c.chord.join(",")}`);
    }
    expect(keys.size).toBe(SOUND_ZONES.length);
    // os quartos são os mais quietos; a varanda deixa a chuva mandar
    expect(cueFor("quarto", "cigarras").level).toBeLessThan(cueFor("portaria", "cigarras").level);
    expect(cueFor("varanda", "cigarras").level).toBeLessThan(cueFor("portaria", "cigarras").level);
  });

  it("com chuva a sala escurece (passa-baixa e densidade menores, um grave a mais)", () => {
    const dry = cueFor("portaria", "cigarras");
    const wet = cueFor("portaria", "chuva");
    expect(wet.cutoff).toBeLessThan(dry.cutoff);
    expect(wet.density).toBeLessThan(dry.density);
    expect(wet.chord).toContain(-12);
  });

  it("o apagão e o fim calam; a lembrança balança a fita; o estilo padrão existe", () => {
    expect(MOMENT_SHAPE.apagao.gain).toBe(0);
    expect(MOMENT_SHAPE.apagao.tau).toBeLessThan(0.1);
    expect(MOMENT_SHAPE.fim.gain).toBe(0);
    expect(MOMENT_SHAPE.lembranca.wobble).toBeGreaterThan(MOMENT_SHAPE.normal.wobble);
    expect(MUSIC_STYLES).toContain(DEFAULT_STYLE);
  });
});
