import { describe, expect, it } from "vitest";
import { createHintLadder } from "../../puzzles/hints";
import type { PuzzleEffect } from "../../puzzles/types";
import { initialSave } from "../../save/schema";
import { mainPatch, mainPuzzle, MAIN_HINTS, playMinutes, readMain, type MainAction, type MainState } from "./puzzleMain";
import { BIBLIA, fimText, MAIN_LINES } from "./texts";

const run = (actions: MainAction[], from: MainState = mainPuzzle.initial) => {
  let state = from;
  const effects: PuzzleEffect[] = [];
  for (const a of actions) {
    const r = mainPuzzle.reduce(state, a);
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
};

describe("puzzle principal da Antessala", () => {
  it("leitor sem cartão: fala 'sem cartão' e o estado fica igual", () => {
    const r = mainPuzzle.reduce(mainPuzzle.initial, { type: "use-reader" });
    expect(r.state).toBe(mainPuzzle.initial);
    expect(r.effects).toContainEqual({ type: "say", text: MAIN_LINES.leitorSemCartao });
    expect(r.effects.some((e) => e.type === "open")).toBe(false);
  });

  it("caminho completo: resolve e abre a porta norte", () => {
    const { state, effects } = run([{ type: "take-phone" }, { type: "read-letter" }, { type: "take-card" }, { type: "use-reader" }]);
    expect(mainPuzzle.solved(state)).toBe(true);
    expect(effects).toContainEqual({ type: "open", target: "porta-norte" });
    expect(effects).toContainEqual({ type: "say", text: BIBLIA.leitor });
  });

  it("ordem livre entre a carta e o casaco", () => {
    const a = run([{ type: "take-phone" }, { type: "read-letter" }, { type: "take-card" }]).state;
    const b = run([{ type: "take-card" }, { type: "take-phone" }, { type: "read-letter" }]).state;
    expect(a).toEqual(b);
    expect(mainPuzzle.reduce(a, { type: "use-reader" }).state.doorOpen).toBe(true);
  });

  it("o casaco só dá o cartão uma vez", () => {
    const { state, effects } = run([{ type: "take-card" }, { type: "take-card" }]);
    expect(state.cardTaken).toBe(true);
    expect(effects.filter((e) => e.type === "sfx")).toHaveLength(1);
  });

  it("pistas: sobem até 3, param ao resolver; a 3ª nomeia o casaco", () => {
    const s = run([{ type: "hint" }, { type: "hint" }, { type: "hint" }, { type: "hint" }]).state;
    expect(s.hints).toBe(3);
    expect(MAIN_HINTS[2]).toMatch(/casaco/);
    const done = run([{ type: "take-card" }, { type: "use-reader" }, { type: "hint" }]).state;
    expect(done.hints).toBe(0);
  });

  it("a escada solta a 1ª pista após 60 s sem progresso", () => {
    const l = createHintLadder(MAIN_HINTS, 60);
    expect(l.update(59)).toBeNull();
    expect(l.update(1)).toBe(MAIN_HINTS[0]);
  });

  it("recarregar no meio mantém o cartão e o celular (estado, flags e itens)", () => {
    const base = initialSave(0);
    const mid = run([{ type: "take-phone" }, { type: "take-card" }]).state;
    const patch = mainPatch(base, mid);
    const saved = { ...base, ...patch, flags: { ...base.flags, ...patch.flags } };
    expect(saved.items).toContain("cartao");
    expect(readMain(saved)).toEqual(mid);
    // só as flags/itens (estado do puzzle perdido): ainda reconstrói
    const bare = { ...base, items: ["cartao"], flags: { "antessala:celular": true, "lido:carta": true, "antessala:porta-norte": true } };
    expect(readMain(bare)).toMatchObject({ phoneTaken: true, letterRead: true, cardTaken: true, doorOpen: true });
    expect(mainPatch(saved, readMain({ ...saved, puzzles: { antessalaMain: { hints: "x" } } })).items).toEqual(saved.items);
  });

  it("cartão final em minutos, nunca ms", () => {
    expect(playMinutes(5 * 60_000 + 20_000)).toBe(5);
    expect(playMinutes(100)).toBe(1);
    expect(fimText(1)).toContain("1 minuto\n");
    expect(fimText(12)).toContain("12 minutos");
    expect(fimText(12)).not.toMatch(/\bms\b/);
  });
});
