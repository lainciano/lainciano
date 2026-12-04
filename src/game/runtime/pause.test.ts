import { describe, expect, it, vi } from "vitest";
import type { Action, InputMode } from "../input/actions";
import type { LayerPuzzle, Line } from "../layers/types";
import { initialSave } from "../save/schema";
import { createLineQueue } from "../shell/lineQueue";
import { createHintDriver, hintClockRuns } from "./hints";
import { createPauseGate, pauseNotice } from "./pause";

function setup() {
  const state = { mode: "walk" as InputMode };
  const changes = vi.fn();
  const gate = createPauseGate(() => state.mode, changes);
  return { state, changes, gate };
}

describe("pausa de verdade (R17)", () => {
  it("pausa: 5 s escondida não avança relógio de pistas, rotas nem legendas (relógio injetado)", () => {
    let now = 0;
    let given = 0;
    const said: Line[] = [];
    const puzzle: LayerPuzzle = { hints: ["p1", "p2", "p3"], given: () => given, steps: () => 0, solved: () => false, hint: () => void (given += 1) };
    const save = initialSave(0);
    const hints = createHintDriver(puzzle, () => save, 2, (l) => said.push(l));
    const queue = createLineQueue(() => 4);
    const gate = createPauseGate(() => "walk", (frozen) => queue.pause(frozen, now));
    let route = 0;
    let t = 0;
    const run = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds / 0.05); i++) {
        now += 0.05;
        t += 0.05;
        const world = gate.frame(0.05, t);
        if (!world) continue;
        route += world.dt;
        hints.update(world.dt, hintClockRuns("walk", false));
      }
    };
    queue.offer({ text: "fala", kind: "speech" }, now);
    run(1.5);
    gate.setHidden(true);
    run(5);
    expect(said).toEqual([]);
    expect(route).toBeCloseTo(1.5);
    expect(queue.expire(now)?.text).toBe("fala");
    gate.setHidden(false);
    // volta do mesmo quadro: faltavam 2,5 s de fala e 0,5 s para a pista
    expect(queue.until() - now).toBeCloseTo(2.5);
    expect(gate.frame(0, t)?.t).toBeCloseTo(1.5);
    run(0.4);
    expect(said).toEqual([]);
    run(0.2);
    expect(said.map((l) => l.text)).toEqual(["p1"]);
    expect(route).toBeCloseTo(2.1);
  });

  it("\"pausado\" (mouse solto) para o mundo andando; um painel aberto pelo teclado roda; fechar volta a parar", () => {
    const { state, changes, gate } = setup();
    gate.setUnlocked(true);
    expect(gate.frozen()).toBe(true);
    expect(gate.frame(0.05, 1)).toBeNull();
    state.mode = "phone";
    expect(gate.frame(0.05, 1.05)).not.toBeNull();
    state.mode = "walk";
    expect(gate.frame(0.05, 1.1)).toBeNull();
    gate.setUnlocked(false);
    expect(gate.frozen()).toBe(false);
    expect(changes.mock.calls.map((c) => c[0])).toEqual([true, false, true, false]);
  });

  it("aba escondida para até com painel aberto, e o aviso não repete", () => {
    const { state, changes, gate } = setup();
    state.mode = "read";
    gate.setHidden(true);
    gate.setHidden(true);
    expect(gate.frozen()).toBe(true);
    gate.setHidden(false);
    expect(changes.mock.calls.map((c) => c[0])).toEqual([true, false]);
  });

  it("tempo preso das fotos (dt 0) passa direto", () => {
    const { gate } = setup();
    expect(gate.frame(0, 1)).toEqual({ dt: 0, t: 1 });
  });
});

describe("aviso de pausa × fila de falas (I1)", () => {
  it("enquanto o aviso esconde as falas a fila não corre; com um painel aberto pelo teclado o aviso sai e a pista aparece", () => {
    let now = 0;
    let unlocked = false;
    const state = { mode: "walk" as InputMode };
    const queue = createLineQueue(() => 4);
    const gate = createPauseGate(() => state.mode, (frozen) => {
      queue.pause(frozen, now);
      if (!frozen && !queue.current()) queue.expire(now);
    });
    /** O que a pessoa vê: com o aviso na tela, nenhuma fala é desenhada. */
    const visible = () => (pauseNotice(unlocked, gate.frozen()) ? null : (queue.current()?.text ?? null));
    const lock = (on: boolean) => {
      unlocked = on;
      gate.setUnlocked(on);
    };
    queue.offer({ text: "pista", kind: "speech", hint: true }, now);
    now = 1;
    lock(true);
    expect(pauseNotice(unlocked, gate.frozen())).toBe(true);
    expect(visible()).toBeNull();
    now = 20;
    state.mode = "phone";
    gate.frame(0.05, now);
    // o mundo roda com o celular no topo: a fala que corre é a fala que se vê
    expect(pauseNotice(unlocked, gate.frozen())).toBe(false);
    expect(visible()).toBe("pista");
    now = 22;
    state.mode = "walk";
    gate.frame(0.05, now);
    expect(pauseNotice(unlocked, gate.frozen())).toBe(true);
    now = 60;
    expect(queue.expire(now)).toBeNull();
    lock(false);
    expect(visible()).toBe("pista");
  });

  it("sem mouse solto não há aviso, mesmo com o mundo parado pela aba escondida", () => {
    expect(pauseNotice(false, true)).toBe(false);
    expect(pauseNotice(true, false)).toBe(false);
    expect(pauseNotice(true, true)).toBe(true);
  });
});

describe("entrada com o mundo parado (R17)", () => {
  const acting: Action[] = [
    { type: "look", dx: 40, dy: 0 },
    { type: "turn", yaw: 0.1, pitch: 0 },
    { type: "move", x: 0, z: -1 },
    { type: "interact", down: true },
    { type: "cycle" },
    { type: "run", on: true },
    { type: "crouch", on: true },
    { type: "peek", dir: 1 },
    { type: "flash" },
  ];
  const through: Action[] = [
    { type: "phone" },
    { type: "places" },
    { type: "move", x: 0, z: 0 },
    { type: "interact", down: false },
    { type: "run", on: false },
    { type: "crouch", on: false },
    { type: "peek", dir: 0 },
  ];

  it("\"pausado\" andando: nada de jogo passa; abrir painel e soltar passam", () => {
    const { gate } = setup();
    gate.setUnlocked(true);
    for (const a of acting) expect(gate.admits(a), a.type).toBe(false);
    for (const a of through) expect(gate.admits(a), a.type).toBe(true);
    gate.setUnlocked(false);
    for (const a of acting) expect(gate.admits(a), a.type).toBe(true);
  });

  it("painel aberto pelo teclado não é pausa; ao fechar volta a barrar sem esperar o quadro; aba escondida barra", () => {
    const { state, gate } = setup();
    gate.setUnlocked(true);
    state.mode = "phone";
    for (const a of acting) expect(gate.admits(a), a.type).toBe(true);
    state.mode = "walk";
    expect(gate.admits({ type: "cycle" })).toBe(false);
    gate.setUnlocked(false);
    gate.setHidden(true);
    expect(gate.admits({ type: "interact", down: true })).toBe(false);
  });
});
