import type { Puzzle, PuzzleEffect } from "../../puzzles/types";
import type { SaveV1 } from "../../save/schema";
import { FLAGS } from "./interact";
import { BIBLIA, MAIN_LINES } from "./texts";

/**
 * Puzzle principal da Antessala (bíblia §8): pegar o celular, ler a carta, achar o cartão de reconhecimento no casaco e
 * usá-lo no leitor da porta norte. Redutor puro; o estado mora em `save.puzzles.antessalaMain` e a flag `antessala:porta-norte`
 * (que a Fase 2 lê para trocar de camada) acompanha a porta. Ordem livre entre a carta e o casaco. Escada de 3 pistas, por SMS.
 */

export type MainState = { phoneTaken: boolean; letterRead: boolean; cardTaken: boolean; doorOpen: boolean; hints: 0 | 1 | 2 | 3 };
export type MainAction = { type: "take-phone" } | { type: "read-letter" } | { type: "take-card" } | { type: "use-reader" } | { type: "hint" };

export const MAIN_KEY = "antessalaMain";
export const DOOR_TARGET = "porta-norte";
export const CARD_ITEM = "cartao";
/** Flags da camada que a Fase 2 lê. */
export const MAIN_FLAGS = { porta: "antessala:porta-norte", fim: "antessala:fim", carta: "lido:carta" } as const;

// RASCUNHO: dono aprova. A escada vai de vaga a direta; a 3ª nomeia o casaco.
export const MAIN_HINTS = ["Deixaram uma carta no balcão.", "O leitor da porta norte pede um cartão.", "O cartão está no bolso do casaco, no cabideiro."] as const;

const INITIAL: MainState = { phoneTaken: false, letterRead: false, cardTaken: false, doorOpen: false, hints: 0 };
const say = (text: string): PuzzleEffect => ({ type: "say", text });
const same = (s: MainState, ...effects: PuzzleEffect[]) => ({ state: s, effects });

export const mainPuzzle: Puzzle<MainState, MainAction> = {
  id: MAIN_KEY,
  initial: INITIAL,
  hints: MAIN_HINTS,
  solved: (s) => s.doorOpen,
  reduce(s, a) {
    switch (a.type) {
      case "take-phone":
        return s.phoneTaken ? same(s) : same({ ...s, phoneTaken: true });
      case "read-letter":
        return s.letterRead ? same(s) : same({ ...s, letterRead: true });
      case "take-card":
        if (s.cardTaken) return same(s, say(MAIN_LINES.casacoVazio));
        return same({ ...s, cardTaken: true }, { type: "sfx", name: "key" }, say(MAIN_LINES.casacoBolso));
      case "use-reader":
        if (s.doorOpen) return same(s, say(MAIN_LINES.leitorAberto));
        if (!s.cardTaken) return same(s, { type: "sfx", name: "knock" }, say(MAIN_LINES.leitorSemCartao));
        return same({ ...s, doorOpen: true }, { type: "sfx", name: "unlock" }, say(BIBLIA.leitor), { type: "open", target: DOOR_TARGET });
      case "hint":
        return s.doorOpen || s.hints >= 3 ? same(s) : same({ ...s, hints: (s.hints + 1) as MainState["hints"] });
    }
  },
};

/** Estado no save; o que falta (ou veio estragado) é refeito das flags e itens (recarregar no meio mantém o cartão). */
export function readMain(save: SaveV1): MainState {
  const raw = save.puzzles[MAIN_KEY];
  const p = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const n = typeof p.hints === "number" && Number.isFinite(p.hints) ? Math.min(3, Math.max(0, Math.floor(p.hints))) : 0;
  return {
    phoneTaken: p.phoneTaken === true || save.flags[FLAGS.celular] === true,
    letterRead: p.letterRead === true || save.flags[MAIN_FLAGS.carta] === true,
    cardTaken: p.cardTaken === true || save.items.includes(CARD_ITEM),
    doorOpen: p.doorOpen === true || save.flags[MAIN_FLAGS.porta] === true,
    hints: n as MainState["hints"],
  };
}

/** Patch do save: o estado, o celular, o cartão no inventário e a flag da porta (itens substituem inteiro, flags fundem). */
export function mainPatch(save: SaveV1, next: MainState): Partial<SaveV1> {
  const items = next.cardTaken && !save.items.includes(CARD_ITEM) ? [...save.items, CARD_ITEM] : save.items;
  const flags: Record<string, boolean> = {};
  if (next.phoneTaken) flags[FLAGS.celular] = true;
  if (next.doorOpen) flags[MAIN_FLAGS.porta] = true;
  return { puzzles: { [MAIN_KEY]: next }, items, flags };
}

/** Passos dados: quando muda, a escada zera o relógio. Pista não é passo. */
export const mainSteps = (s: MainState) => Number(s.phoneTaken) + Number(s.letterRead) + Number(s.cardTaken) + Number(s.doorOpen);

/** Minutos jogados, nunca ms (mínimo 1). */
export function playMinutes(playMs: number): number {
  return Math.max(1, Math.round((Number.isFinite(playMs) ? playMs : 0) / 60000));
}
