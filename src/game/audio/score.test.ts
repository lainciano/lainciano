import { describe, expect, it } from "vitest";
import { commonTones, cueFor, DEFAULT_STYLE, MOMENT_SHAPE, MUSIC_STYLES, pivotIndex, SALAO_ROOMS } from "./score";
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
    expect(DEFAULT_STYLE).toBe("salao");
  });
});

describe("o salão: um arranjo por sala", () => {
  it("cada sala tem tom, compasso ou instrumentação própria; nenhuma é cópia de outra", () => {
    const sig = new Set(SOUND_ZONES.map((z) => {
      const a = SALAO_ROOMS[z];
      return `${a.tonic}|${a.meter}|${a.bpm}|${a.parts.join(",")}|${a.theme?.voice ?? "-"}`;
    }));
    expect(sig.size).toBe(SOUND_ZONES.length);
    // há valsa, há diminutos no corredor, há cordas em trêmulo no suspense
    expect(SOUND_ZONES.some((z) => SALAO_ROOMS[z].meter === 3)).toBe(true);
    expect(SALAO_ROOMS.corredor.chords.some((c) => c.name.includes("°7"))).toBe(true);
    expect(SALAO_ROOMS.corredor.parts).toContain("cordas-tremolo");
    for (const z of SOUND_ZONES) for (const c of SALAO_ROOMS[z].chords) expect(c.notes.length).toBeGreaterThanOrEqual(3);
  });

  it("a ponte entre salas é o acorde com mais notas em comum", () => {
    const portaria = SALAO_ROOMS.portaria;
    // de Dm9 (ré fá lá dó mi) para a copa: B♭maj9 (si♭ ré fá lá dó) divide quatro notas
    const i = pivotIndex({ tonic: portaria.tonic, chord: portaria.chords[0] }, SALAO_ROOMS.copa);
    expect(SALAO_ROOMS.copa.chords[i].name).toBe("B♭maj9");
    expect(commonTones(50, portaria.chords[0], 46, SALAO_ROOMS.copa.chords[i])).toBe(4);
    expect(pivotIndex(null, SALAO_ROOMS.copa)).toBe(0);
  });
});
