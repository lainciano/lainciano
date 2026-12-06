import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, initialSave, isValidSave } from "./schema";
import { nextNight, nightOf } from "./nights";

describe("noites do ciclo (Episódio 2, E0)", () => {
  it("save sem noite é a noite 1; a noite é validada (inteira, ≥ 1)", () => {
    const s = initialSave(0);
    expect(nightOf(s)).toBe(1);
    expect(isValidSave({ ...s, night: 2 })).toBe(true);
    expect(isValidSave({ ...s, night: 0 })).toBe(false);
    expect(isValidSave({ ...s, night: 1.5 })).toBe(false);
  });

  it("a noite seguinte zera o progresso da noite e guarda o que não é da noite: ajustes, relíquias, o nome e o tempo", () => {
    const s = {
      ...initialSave(5),
      layer: "hotel" as const,
      place: "porta-norte",
      items: ["chave-12", "chave-mestra", "cigarro"],
      flags: { "ep1:inicio": true, "lido:rondas": true },
      puzzles: { ep1: { name: "Lain", face: true, pack: "aceso", north: true } },
      relics: [{ id: "limiar", clean: true }],
      settings: { ...DEFAULT_SETTINGS, fov: 70 },
      playMs: 1000,
    };
    const n = nextNight(s);
    expect(nightOf(n)).toBe(2);
    expect(n).toMatchObject({ layer: "hotel", place: "varanda", items: [], relics: s.relics, settings: s.settings, startedAt: 5, playMs: 1000 });
    // o que a pessoa já viveu vira memória da casa: o nome dela, se desenhou, se fumou o último cigarro
    expect(n.puzzles).toEqual({ hospede: { name: "Lain", face: true, smoked: true } });
    // o prólogo não volta; as diferenças da chegada ficam marcadas para a camada
    expect(n.flags).toEqual({ "ep1:inicio": true, "chegada:casaco": true, "chegada:caneca": true, "chegada:livro": true });
    expect(isValidSave(n)).toBe(true);
    expect(nightOf(nextNight(n))).toBe(3);
  });
});
