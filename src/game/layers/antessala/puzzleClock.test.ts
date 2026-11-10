import { describe, expect, it } from "vitest";
import { initialSave } from "../../save/schema";
import { clockPatch, clockPuzzle, clockSeen, CODE, readClock, RELIC_ID, SEEN_FLAG, type ClockAction, type ClockState } from "./puzzleClock";

const run = (s: ClockState, ...actions: ClockAction[]) => {
  let state = s;
  const effects: unknown[] = [];
  for (const a of actions) {
    const r = clockPuzzle.reduce(state, a);
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
};
const at = (wheels: number[], extra: Partial<ClockState> = {}): ClockState => ({ ...clockPuzzle.initial, wheels: wheels as ClockState["wheels"], ...extra });
const turns = (wheel: number, n: number): ClockAction[] => Array.from({ length: n }, () => ({ type: "turn", wheel, dir: 1 }));

describe("puzzle do relógio (B18)", () => {
  it("o código é 0444 e a gaveta nasce embaralhada (não abre por acidente)", () => {
    expect(CODE).toEqual([0, 4, 4, 4]);
    expect(clockPuzzle.initial.wheels).not.toEqual([0, 4, 4, 4]);
  });
  it("turn cicla 9→0 e 0→9", () => {
    expect(run(at([9, 0, 0, 0]), { type: "turn", wheel: 0, dir: 1 }).state.wheels[0]).toBe(0);
    expect(run(at([0, 0, 0, 0]), { type: "turn", wheel: 0, dir: -1 }).state.wheels[0]).toBe(9);
    expect(run(at([0, 0, 0, 0]), ...turns(2, 3)).state.wheels).toEqual([0, 0, 3, 0]);
  });
  it("turn com roda inválida não faz nada", () => {
    expect(run(at([1, 2, 3, 4]), { type: "turn", wheel: 7, dir: 1 }).state.wheels).toEqual([1, 2, 3, 4]);
  });
  it("open-drawer só com 0444", () => {
    const bad = run(at([0, 4, 4, 3]), { type: "open-drawer" });
    expect(bad.state.drawerOpen).toBe(false);
    expect(bad.effects).toContainEqual({ type: "sfx", name: "knock" });
    const ok = run(at([0, 4, 4, 4]), { type: "open-drawer" });
    expect(ok.state.drawerOpen).toBe(true);
    expect(ok.effects).toContainEqual({ type: "open", target: "gaveta" });
  });
  it("wind sem chave fala; com chave dá sfx de corda e abre a portinhola", () => {
    const no = run(at([0, 4, 4, 4], { drawerOpen: true }), { type: "wind" });
    expect(no.state.wound).toBe(false);
    expect(no.effects).toEqual([{ type: "say", text: expect.any(String) }]);
    const yes = run(at([0, 4, 4, 4], { drawerOpen: true, keyTaken: true }), { type: "wind" });
    expect(yes.state.wound).toBe(true);
    expect(yes.effects).toContainEqual({ type: "sfx", name: "wind" });
    expect(yes.effects).toContainEqual({ type: "open", target: "portinhola" });
  });
  it("take-key e read-note exigem a gaveta aberta", () => {
    expect(run(at([5, 1, 8, 2]), { type: "take-key" }).state.keyTaken).toBe(false);
    expect(run(at([0, 4, 4, 4], { drawerOpen: true }), { type: "take-key" }).state.keyTaken).toBe(true);
    expect(run(at([5, 1, 8, 2]), { type: "read-note" }).state.noteRead).toBe(false);
    expect(run(at([0, 4, 4, 4], { drawerOpen: true }), { type: "read-note" }).state.noteRead).toBe(true);
  });
  it("take-relic só depois da corda e dá a relíquia limpa", () => {
    expect(run(at([0, 4, 4, 4]), { type: "take-relic" }).effects).toEqual([]);
    const r = run(at([0, 4, 4, 4], { drawerOpen: true, keyTaken: true, wound: true }), { type: "take-relic" });
    expect(r.effects).toContainEqual({ type: "relic", id: RELIC_ID, clean: true });
    expect(clockPuzzle.solved(r.state)).toBe(true);
  });
  it("force antes da 3ª pista é ignorado; depois abre, marca forced e dá a relíquia trincada", () => {
    expect(run(at([5, 1, 8, 2], { hints: 2 }), { type: "force" }).state.drawerOpen).toBe(false);
    const f = run(at([5, 1, 8, 2], { hints: 3 }), { type: "force" });
    expect(f.state).toMatchObject({ drawerOpen: true, forced: true });
    expect(f.effects).toContainEqual({ type: "relic", id: RELIC_ID, clean: false });
  });
  it("depois de forçar, dar corda e pegar a relíquia continua trincada", () => {
    const r = run(at([5, 1, 8, 2], { hints: 3 }), { type: "force" }, { type: "take-key" }, { type: "wind" }, { type: "take-relic" });
    expect(r.effects).toContainEqual({ type: "relic", id: RELIC_ID, clean: false });
    expect(r.effects).not.toContainEqual({ type: "relic", id: RELIC_ID, clean: true });
  });
  it("hint sobe até 3 e para quando resolvido", () => {
    expect(run(at([0, 0, 0, 0]), { type: "hint" }, { type: "hint" }, { type: "hint" }, { type: "hint" }).state.hints).toBe(3);
    expect(run(at([0, 0, 0, 0], { relicTaken: true }), { type: "hint" }).state.hints).toBe(0);
  });
  it("save: lê o estado, repara lixo, grava a relíquia em save.relics com a via", () => {
    const save = { ...initialSave(0), puzzles: { antessalaClock: { wheels: [1, 2, 99, 4], wound: true, hints: 9 } } };
    expect(readClock(save)).toMatchObject({ wheels: [5, 1, 8, 2], wound: true, hints: 3 });
    const next = run(at([0, 4, 4, 4], { drawerOpen: true, keyTaken: true, wound: true }), { type: "take-relic" }).state;
    const patch = clockPatch(initialSave(0), next, { clean: true });
    expect(patch.relics).toEqual([{ id: "memento-mori", clean: true, via: "puzzle" }]);
    expect(patch.items).toContain("chave-corda");
    expect(readClock({ ...initialSave(0), ...patch, puzzles: patch.puzzles! }).relicTaken).toBe(true);
  });
  it("a escada só corre depois de ver o relógio ou a gaveta", () => {
    expect(clockSeen(initialSave(0))).toBe(false);
    expect(clockSeen({ ...initialSave(0), flags: { [SEEN_FLAG]: true } })).toBe(true);
  });
});
