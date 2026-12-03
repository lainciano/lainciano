import { describe, expect, it } from "vitest";
import { GAME_SFX } from "../audio/recipes";
import type { GameAudio } from "../audio/types";
import { silentAudio } from "../audio/types";
import { SOUND_CATALOG, SOUND_KEYS, playSound, soundGain } from "./sounds";

const SURFACES = ["granilite", "tapete", "madeira", "tabua-solta", "metal", "papel", "vidro", "tecido", "ceramica"];

describe("catálogo de sons", () => {
  it("lista toda chave de sfx e de passo, sem repetir", () => {
    expect(new Set(SOUND_KEYS).size).toBe(SOUND_KEYS.length);
    for (const name of Object.keys(GAME_SFX)) expect(SOUND_KEYS).toContain(`sfx:${name}`);
    for (const s of SURFACES) expect(SOUND_KEYS).toContain(`step:${s}`);
    expect(SOUND_KEYS).toContain("flash-click");
    expect(SOUND_KEYS).toContain("paper");
  });

  it("cada chave tem origem e categoria; só os passos com amostra são arquivo", () => {
    const withFile = new Set(["step:granilite", "step:tapete", "step:madeira", "step:metal"]);
    for (const key of SOUND_KEYS) {
      const e = SOUND_CATALOG[key];
      expect(e.origin).toBe(withFile.has(key) ? "arquivo" : "receita");
      expect(e.category).toBeTruthy();
    }
    expect(SOUND_CATALOG["step:metal"].category).toBe("passo");
    expect(SOUND_CATALOG["sfx:tick"].category).toBe("puzzle");
  });

  it("ganho de pico da receita é positivo e no teto", () => {
    for (const key of SOUND_KEYS) {
      const g = soundGain(key);
      expect(g).toBeGreaterThan(0);
      expect(g).toBeLessThanOrEqual(0.4);
    }
  });

  it("playSound chama o método certo do áudio do jogo", () => {
    const calls: string[] = [];
    const audio: GameAudio = {
      ...silentAudio,
      step: (s) => calls.push(`step:${s}`),
      object: (m, k) => calls.push(`object:${m}:${k}`),
      sfx: (n) => calls.push(`sfx:${n}`),
      flashClick: () => calls.push("flash-click"),
      paper: () => calls.push("paper"),
    };
    for (const key of SOUND_KEYS) playSound(audio, key);
    expect(calls).toEqual([...SOUND_KEYS]);
  });
});
