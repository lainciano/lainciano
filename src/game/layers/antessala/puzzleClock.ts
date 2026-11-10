import type { Puzzle, PuzzleEffect } from "../../puzzles/types";
import type { SaveV1 } from "../../save/schema";
import { PADLOCK_REST } from "./models/padlock";
import { CLOCK_LINES, CLOCK_HINTS } from "./texts";

/**
 * Puzzle opcional da Antessala (bíblia §8, opcional): o relógio parado em 04:44, a gaveta com cadeado de 4 rodas (código
 * 0444), a chave de corda e o bilhete dentro, dar corda (primeiro tique), a portinhola do pêndulo e a relíquia *memento
 * mori*. Redutor puro; o estado mora em `save.puzzles.antessalaClock`. A relíquia vai para `save.relics` (não para o
 * catálogo do site, resposta 1 do dono). A escada de pistas é do rádio (90 s sem progresso, depois de ver o relógio ou a
 * gaveta); depois da 3ª, forçar o cadeado dá a relíquia trincada (`clean: false`).
 */

export const CLOCK_KEY = "antessalaClock";
export const RELIC_ID = "memento-mori";
export const KEY_ITEM = "chave-corda";
/** O código da gaveta: a hora em que tudo parou. */
export const CODE = [0, 4, 4, 4] as const;
/** Flag de "já viu o relógio ou a gaveta" (a escada só corre depois). */
export const SEEN_FLAG = "antessala:viu-relogio";
export const NOTE_ID = "bilhete-corda";

export type Wheels = [number, number, number, number];
export type ClockState = {
  wheels: Wheels;
  drawerOpen: boolean;
  keyTaken: boolean;
  noteRead: boolean;
  wound: boolean;
  relicTaken: boolean;
  forced: boolean;
  hints: 0 | 1 | 2 | 3;
};
export type ClockAction =
  | { type: "turn"; wheel: number; dir: 1 | -1 }
  | { type: "open-drawer" }
  | { type: "take-key" }
  | { type: "read-note" }
  | { type: "wind" }
  | { type: "take-relic" }
  | { type: "force" }
  | { type: "hint" };

/** O que o redutor pede à camada abrir. */
export const OPEN_DRAWER = "gaveta";
export const OPEN_HATCH = "portinhola";

const mod10 = (n: number) => ((n % 10) + 10) % 10;
const INITIAL: ClockState = { wheels: [...PADLOCK_REST] as Wheels, drawerOpen: false, keyTaken: false, noteRead: false, wound: false, relicTaken: false, forced: false, hints: 0 };
const say = (text: string): PuzzleEffect => ({ type: "say", text });
const same = (s: ClockState, ...effects: PuzzleEffect[]) => ({ state: s, effects });
const isCode = (w: readonly number[]) => CODE.every((d, i) => w[i] === d);

export const clockPuzzle: Puzzle<ClockState, ClockAction> = {
  id: CLOCK_KEY,
  initial: INITIAL,
  hints: CLOCK_HINTS,
  solved: (s) => s.relicTaken || s.forced,
  reduce(s, a) {
    switch (a.type) {
      case "turn": {
        if (s.drawerOpen || !Number.isInteger(a.wheel) || a.wheel < 0 || a.wheel > 3) return same(s);
        const wheels = [...s.wheels] as Wheels;
        wheels[a.wheel] = mod10(wheels[a.wheel] + a.dir);
        return same({ ...s, wheels }, { type: "sfx", name: "tick" });
      }
      case "open-drawer":
        if (s.drawerOpen) return same(s);
        if (!isCode(s.wheels)) return same(s, { type: "sfx", name: "knock" }, say(CLOCK_LINES.naoCede));
        return same({ ...s, drawerOpen: true }, { type: "sfx", name: "unlock" }, say(CLOCK_LINES.cedeu), { type: "open", target: OPEN_DRAWER });
      case "take-key":
        if (!s.drawerOpen || s.keyTaken) return same(s);
        return same({ ...s, keyTaken: true }, { type: "sfx", name: "key" }, say(CLOCK_LINES.chave));
      case "read-note":
        if (!s.drawerOpen) return same(s);
        return same(s.noteRead ? s : { ...s, noteRead: true });
      case "wind":
        if (s.wound) return same(s);
        if (!s.keyTaken) return same(s, say(CLOCK_LINES.semChave));
        return same({ ...s, wound: true }, { type: "sfx", name: "wind" }, say(CLOCK_LINES.tique), { type: "open", target: OPEN_HATCH });
      case "take-relic":
        if (!s.wound || s.relicTaken) return same(s);
        return same({ ...s, relicTaken: true }, { type: "relic", id: RELIC_ID, clean: !s.forced }, say(CLOCK_LINES.reliquia));
      case "force":
        if (s.hints < 3 || s.drawerOpen) return same(s);
        return same({ ...s, drawerOpen: true, forced: true }, { type: "sfx", name: "force" }, say(CLOCK_LINES.forcou), { type: "open", target: OPEN_DRAWER }, { type: "relic", id: RELIC_ID, clean: false });
      case "hint":
        return s.hints >= 3 || s.relicTaken || s.forced ? same(s) : same({ ...s, hints: (s.hints + 1) as ClockState["hints"] });
    }
  },
};

/** Estado no save; campo estragado volta ao padrão, as rodas sempre quatro dígitos 0 a 9. */
export function readClock(save: SaveV1): ClockState {
  const raw = save.puzzles[CLOCK_KEY];
  const p = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const w = Array.isArray(p.wheels) && p.wheels.length === 4 && p.wheels.every((d) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 9) ? ([...(p.wheels as number[])] as Wheels) : ([...PADLOCK_REST] as Wheels);
  const n = typeof p.hints === "number" && Number.isFinite(p.hints) ? Math.min(3, Math.max(0, Math.floor(p.hints))) : 0;
  const flag = (k: string) => p[k] === true;
  return {
    wheels: w,
    drawerOpen: flag("drawerOpen"),
    keyTaken: flag("keyTaken") || save.items.includes(KEY_ITEM),
    noteRead: flag("noteRead"),
    wound: flag("wound"),
    relicTaken: flag("relicTaken") || save.relics.some((r) => r.id === RELIC_ID && r.clean),
    forced: flag("forced"),
    hints: n as ClockState["hints"],
  };
}

/** Patch do save: o estado, a chave no inventário e a relíquia (a trincada vale se for a única). */
export function clockPatch(save: SaveV1, next: ClockState, relic?: { clean: boolean }): Partial<SaveV1> {
  const items = next.keyTaken && !save.items.includes(KEY_ITEM) ? [...save.items, KEY_ITEM] : save.items;
  const patch: Partial<SaveV1> = { puzzles: { [CLOCK_KEY]: next }, items };
  if (relic) patch.relics = [...save.relics.filter((r) => r.id !== RELIC_ID), { id: RELIC_ID, clean: relic.clean, via: next.forced ? "forced" : "puzzle" }];
  return patch;
}

/** Passos dados (a escada zera quando muda). Girar roda não é passo. */
export const clockSteps = (s: ClockState) => Number(s.drawerOpen) + Number(s.keyTaken) + Number(s.noteRead) + Number(s.wound) + Number(s.relicTaken);

/** A escada só corre depois de a pessoa ter visto o relógio ou a gaveta (e se o opcional ainda não acabou). */
export const clockSeen = (s: SaveV1) => s.flags[SEEN_FLAG] === true;
