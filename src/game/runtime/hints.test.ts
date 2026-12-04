import { describe, expect, it } from "vitest";
import type { Line, LayerPuzzle } from "../layers/types";
import { initialSave, type SaveV1 } from "../save/schema";
import { createHintDriver, HINT_TIMING, hintClockRuns, hintGapFrom } from "./hints";

/** Puzzle de mentira: as pistas dadas e os passos moram no "save" (como na camada). */
function world(start: { given?: number; steps?: number; solved?: boolean } = {}) {
  const state = { given: start.given ?? 0, steps: start.steps ?? 0, solved: start.solved ?? false };
  const save = initialSave(0);
  const puzzle: LayerPuzzle = {
    hints: ["p1", "p2", "p3"],
    given: () => state.given,
    steps: () => state.steps,
    solved: () => state.solved,
    hint: () => {
      state.given += 1;
    },
  };
  const said: Line[] = [];
  return { state, puzzle, said, save: (): SaveV1 => save };
}

const tick = (d: ReturnType<typeof createHintDriver>, seconds: number, active = true) => {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) d.update(0.05, active);
};

describe("escada de pistas na sessão", () => {
  it("hintgap só vale com debug, e só número positivo; sem pedido devolve null (a escada usa o padrão)", () => {
    expect(hintGapFrom("", true)).toBeNull();
    expect(hintGapFrom("?hintgap=60", true)).toBe(60);
    expect(hintGapFrom("?debug=1&hintgap=2", true)).toBe(2);
    expect(hintGapFrom("?hintgap=60", false)).toBeNull();
    expect(hintGapFrom("?hintgap=2", false)).toBeNull();
    expect(hintGapFrom("?hintgap=x", true)).toBeNull();
    expect(hintGapFrom("?debug=1&hintgap=-3", true)).toBeNull();
    expect(hintGapFrom("?debug=1&hintgap=0.5", true)).toBe(0.5);
  });

  it("as 3 pistas saem como falas de pista (hint: true) e o save conta cada uma", () => {
    const w = world();
    const d = createHintDriver(w.puzzle, w.save, 2, (l) => w.said.push(l));
    tick(d, 6.1);
    expect(w.said).toEqual([
      { text: "p1", kind: "speech", hint: true },
      { text: "p2", kind: "speech", hint: true },
      { text: "p3", kind: "speech", hint: true },
    ]);
    expect(w.state.given).toBe(3);
  });

  it("o relógio só corre ativo (andando, sem painel); um passo dado em qualquer modo zera", () => {
    const w = world();
    const d = createHintDriver(w.puzzle, w.save, 2, (l) => w.said.push(l));
    tick(d, 30, false);
    expect(w.said).toEqual([]);
    tick(d, 1.5);
    w.state.steps = 1; // leu o bilhete (painel aberto)
    tick(d, 0.5, false);
    tick(d, 1.5);
    expect(w.said).toEqual([]);
    tick(d, 0.6);
    expect(w.said.map((l) => l.text)).toEqual(["p1"]);
  });

  it("recarregar recomeça das pistas já dadas; resolvido, para", () => {
    const w = world({ given: 2 });
    const d = createHintDriver(w.puzzle, w.save, 2, (l) => w.said.push(l));
    tick(d, 2.1);
    expect(w.said.map((l) => l.text)).toEqual(["p3"]);
    const s = world({ solved: true });
    const done = createHintDriver(s.puzzle, s.save, 2, (l) => s.said.push(l));
    tick(done, 10);
    expect(s.said).toEqual([]);
  });

  it("pausado (mouse solto) não anda o relógio: nem andando, nem em painel", () => {
    expect(hintClockRuns("walk", false)).toBe(true);
    expect(hintClockRuns("walk", true)).toBe(false);
    expect(hintClockRuns("read", false)).toBe(false);
    const w = world();
    const d = createHintDriver(w.puzzle, w.save, 2, (l) => w.said.push(l));
    for (let t = 0; t < 20; t += 0.05) d.update(0.05, hintClockRuns("walk", true));
    expect(w.state.given).toBe(0);
    expect(w.said).toEqual([]);
  });

  it("pistas: 1ª aos 150 s de jogo andando, 2ª aos 270 s; painel aberto não conta", () => {
    expect(HINT_TIMING).toEqual({ first: 150, next: 120 });
    const w = world();
    const d = createHintDriver(w.puzzle, w.save, HINT_TIMING, (l) => w.said.push(l));
    const play = (seconds: number, mode = "walk") => {
      for (let t = 0; t < seconds; t += 1) d.update(1, hintClockRuns(mode, false));
    };
    play(149);
    play(600, "read");
    play(600, "phone");
    expect(w.said).toEqual([]);
    play(1);
    expect(w.said.map((l) => l.text)).toEqual(["p1"]);
    play(119);
    play(600, "examine");
    expect(w.said).toHaveLength(1);
    play(1);
    expect(w.said.map((l) => l.text)).toEqual(["p1", "p2"]);
    play(120);
    expect(w.said.map((l) => l.text)).toEqual(["p1", "p2", "p3"]);
  });

  it("recarregar com uma pista dada: a seguinte vem em 120 s, não em 150", () => {
    const w = world({ given: 1 });
    const d = createHintDriver(w.puzzle, w.save, HINT_TIMING, (l) => w.said.push(l));
    for (let t = 0; t < 120; t += 1) d.update(1, true);
    expect(w.said.map((l) => l.text)).toEqual(["p2"]);
  });

  describe("puzzle opcional (`ready` e `voice`)", () => {
    const OPT_GAP = 90;
    const optional = (voice?: string) => {
      const state = { given: 0, ready: false };
      const puzzle: LayerPuzzle = {
        hints: ["p1", "p2", "p3"],
        given: () => state.given,
        steps: () => 0,
        solved: () => false,
        hint: () => {
          state.given += 1;
        },
        ready: () => state.ready,
        ...(voice ? { voice } : {}),
      };
      const said: Line[] = [];
      return { state, puzzle, said, driver: createHintDriver(puzzle, () => initialSave(0), OPT_GAP, (l) => said.push(l)) };
    };

    it("sem ready, nenhuma pista depois de 200 s", () => {
      const w = optional();
      for (let t = 0; t < 200; t += 1) w.driver.update(1, true);
      expect(w.said).toHaveLength(0);
    });

    it("ready no t=200 só libera a 1ª pista 90 s depois (lê a constante, não o número)", () => {
      const w = optional();
      for (let t = 0; t < 200; t += 1) w.driver.update(1, true);
      w.state.ready = true;
      for (let t = 0; t < OPT_GAP - 1; t += 1) w.driver.update(1, true);
      expect(w.said).toHaveLength(0);
      for (let t = 0; t < 2; t += 1) w.driver.update(1, true);
      expect(w.said).toHaveLength(1);
    });

    it("a fala da escada leva o rótulo da voz", () => {
      const w = optional("rádio");
      w.state.ready = true;
      for (let t = 0; t < OPT_GAP + 1; t += 1) w.driver.update(1, true);
      expect(w.said[0].label).toBe("rádio");
    });
  });
});
