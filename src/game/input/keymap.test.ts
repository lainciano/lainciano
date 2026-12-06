import { describe, expect, it } from "vitest";
import { isRelease, type InputMode } from "./actions";
import { isBrowserChord, keyToAction, TURN_KEYS, turnFor } from "./keymap";

const PANELS: InputMode[] = ["read", "examine", "phone"];

describe("keyToAction · andar", () => {
  it("W anda para a frente (z −1) e soltar zera a contribuição da tecla", () => {
    expect(keyToAction("KeyW", true, "walk")).toEqual({ type: "move", x: 0, z: -1 });
    expect(keyToAction("KeyW", false, "walk")).toEqual({ type: "move", x: 0, z: 0 });
  });
  it("S, A, D e as setas de cima/baixo também são movimento", () => {
    expect(keyToAction("KeyS", true, "walk")).toEqual({ type: "move", x: 0, z: 1 });
    expect(keyToAction("KeyA", true, "walk")).toEqual({ type: "move", x: -1, z: 0 });
    expect(keyToAction("KeyD", true, "walk")).toEqual({ type: "move", x: 1, z: 0 });
    expect(keyToAction("ArrowUp", true, "walk")).toEqual({ type: "move", x: 0, z: -1 });
    expect(keyToAction("ArrowDown", true, "walk")).toEqual({ type: "move", x: 0, z: 1 });
  });
  it("E aperta e solta a interação (Enter também)", () => {
    expect(keyToAction("KeyE", true, "walk")).toEqual({ type: "interact", down: true });
    expect(keyToAction("KeyE", false, "walk")).toEqual({ type: "interact", down: false });
    expect(keyToAction("Enter", true, "walk")).toEqual({ type: "interact", down: true });
  });
  it("Tab abre o celular, L os lugares, Q troca o alvo, F a lanterna", () => {
    expect(keyToAction("Tab", true, "walk")).toEqual({ type: "phone" });
    expect(keyToAction("KeyL", true, "walk")).toEqual({ type: "places" });
    expect(keyToAction("KeyQ", true, "walk")).toEqual({ type: "cycle" });
    expect(keyToAction("KeyF", true, "walk")).toEqual({ type: "flash" });
    // Toques únicos: soltar não faz nada.
    for (const code of ["Tab", "KeyL", "KeyQ", "KeyF"]) expect(keyToAction(code, false, "walk")).toBeNull();
  });
  it("Z/X espiam enquanto seguradas; soltar volta ao centro", () => {
    expect(keyToAction("KeyZ", true, "walk")).toEqual({ type: "peek", dir: -1 });
    expect(keyToAction("KeyZ", false, "walk")).toEqual({ type: "peek", dir: 0 });
    expect(keyToAction("KeyX", true, "walk")).toEqual({ type: "peek", dir: 1 });
    expect(keyToAction("KeyX", false, "walk")).toEqual({ type: "peek", dir: 0 });
  });
  it("Shift corre e C agacha enquanto seguradas; Ctrl não é do jogo (Ctrl+W/L/F são do navegador)", () => {
    expect(keyToAction("ShiftLeft", true, "walk")).toEqual({ type: "run", on: true });
    expect(keyToAction("ShiftRight", false, "walk")).toEqual({ type: "run", on: false });
    expect(keyToAction("KeyC", true, "walk")).toEqual({ type: "crouch", on: true });
    expect(keyToAction("KeyC", false, "walk")).toEqual({ type: "crouch", on: false });
    expect(keyToAction("ControlLeft", true, "walk")).toBeNull();
    expect(keyToAction("ControlRight", false, "walk")).toBeNull();
  });
  it("atalhos com Ctrl, ⌘ ou Alt são do navegador; Shift sozinho é do jogo", () => {
    expect(isBrowserChord({ ctrlKey: true, metaKey: false, altKey: false })).toBe(true);
    expect(isBrowserChord({ ctrlKey: false, metaKey: true, altKey: false })).toBe(true);
    expect(isBrowserChord({ ctrlKey: false, metaKey: false, altKey: true })).toBe(true);
    expect(isBrowserChord({ ctrlKey: false, metaKey: false, altKey: false })).toBe(false);
  });
  it("Esc, ⌫ e R não fazem nada andando (o Esc é do navegador)", () => {
    expect(keyToAction("Escape", true, "walk")).toBeNull();
    expect(keyToAction("Backspace", true, "walk")).toBeNull();
    expect(keyToAction("KeyR", true, "walk")).toBeNull();
  });
  it("tecla desconhecida é null", () => {
    expect(keyToAction("KeyP", true, "walk")).toBeNull();
    expect(keyToAction("", true, "walk")).toBeNull();
  });
  it("setas laterais e PageUp/PageDown giram o olhar (fora do keyToAction)", () => {
    expect(keyToAction("ArrowLeft", true, "walk")).toBeNull();
    expect(TURN_KEYS.ArrowLeft).toEqual({ yaw: 1, pitch: 0 });
    expect(TURN_KEYS.ArrowRight).toEqual({ yaw: -1, pitch: 0 });
    expect(TURN_KEYS.PageUp).toEqual({ yaw: 0, pitch: 1 });
    expect(TURN_KEYS.PageDown).toEqual({ yaw: 0, pitch: -1 });
  });
});

describe("keyToAction · painéis (bíblia 12b.5: E, ⌫ ou botão direito fecham)", () => {
  for (const mode of PANELS) {
    it(`em ${mode}, E e ⌫ voltam (só ao apertar)`, () => {
      expect(keyToAction("KeyE", true, mode)).toEqual({ type: "back" });
      expect(keyToAction("Backspace", true, mode)).toEqual({ type: "back" });
      expect(keyToAction("KeyE", false, mode)).toBeNull();
      expect(keyToAction("Backspace", false, mode)).toBeNull();
    });
    it(`em ${mode}, Esc também volta (tolerância, sem rótulo na tela)`, () => {
      expect(keyToAction("Escape", true, mode)).toEqual({ type: "back" });
    });
    it(`em ${mode}, nada de andar`, () => {
      // no celular W é navegação (`nav`), nunca `move`
      if (mode === "phone") expect(keyToAction("KeyW", true, mode)).toEqual({ type: "nav", dx: 0, dy: 1 });
      else expect(keyToAction("KeyW", true, mode)).toBeNull();
      expect(keyToAction("KeyZ", true, mode)).toBeNull();
      expect(keyToAction("ShiftLeft", true, mode)).toBeNull();
    });
  }
  it("em read, R alterna o texto limpo e W é null", () => {
    expect(keyToAction("KeyR", true, "read")).toEqual({ type: "read" });
    expect(keyToAction("KeyR", false, "read")).toBeNull();
    expect(keyToAction("KeyW", true, "read")).toBeNull();
  });
  it("R só existe na leitura", () => {
    expect(keyToAction("KeyR", true, "examine")).toBeNull();
    // no painel de foco (leitura em close) o R abre o leitor limpo, como o E
    expect(keyToAction("KeyR", true, "focus")).toEqual({ type: "interact", down: true });
    expect(keyToAction("KeyR", false, "focus")).toBeNull();
    expect(keyToAction("KeyR", true, "phone")).toBeNull();
  });
  it("no celular, Tab fecha como abriu", () => {
    expect(keyToAction("Tab", true, "phone")).toEqual({ type: "phone" });
  });
  it("no celular, setas e WASD viram nav (cima +1), Enter confirma e E/⌫ voltam; soltar não gera ação", () => {
    for (const code of ["ArrowUp", "KeyW"]) expect(keyToAction(code, true, "phone"), code).toEqual({ type: "nav", dx: 0, dy: 1 });
    for (const code of ["ArrowDown", "KeyS"]) expect(keyToAction(code, true, "phone"), code).toEqual({ type: "nav", dx: 0, dy: -1 });
    for (const code of ["ArrowLeft", "KeyA"]) expect(keyToAction(code, true, "phone"), code).toEqual({ type: "nav", dx: -1, dy: 0 });
    for (const code of ["ArrowRight", "KeyD"]) expect(keyToAction(code, true, "phone"), code).toEqual({ type: "nav", dx: 1, dy: 0 });
    expect(keyToAction("Enter", true, "phone")).toEqual({ type: "interact", down: true });
    expect(keyToAction("KeyE", true, "phone")).toEqual({ type: "back" });
    expect(keyToAction("KeyW", false, "phone")).toBeNull();
  });
});

describe("keyToAction · menu (lista de lugares)", () => {
  it("L fecha como abriu; ⌫ e Esc voltam", () => {
    expect(keyToAction("KeyL", true, "menu")).toEqual({ type: "places" });
    expect(keyToAction("Backspace", true, "menu")).toEqual({ type: "back" });
    expect(keyToAction("Escape", true, "menu")).toEqual({ type: "back" });
  });
  it("Tab, Enter, setas e E ficam com a lista (foco e botões nativos)", () => {
    for (const code of ["Tab", "Enter", "ArrowDown", "ArrowUp", "KeyE", "KeyW", "Space"]) {
      expect(keyToAction(code, true, "menu"), code).toBeNull();
    }
  });
});

describe("isRelease · soltar chega ao jogador mesmo com painel aberto", () => {
  it("move zero, correr/agachar desligados, espiar no centro e soltar a interação são solturas", () => {
    expect(isRelease({ type: "move", x: 0, z: 0 })).toBe(true);
    expect(isRelease({ type: "run", on: false })).toBe(true);
    expect(isRelease({ type: "crouch", on: false })).toBe(true);
    expect(isRelease({ type: "peek", dir: 0 })).toBe(true);
    expect(isRelease({ type: "interact", down: false })).toBe(true);
  });
  it("o que liga ou age não é soltura", () => {
    expect(isRelease({ type: "move", x: 0, z: -1 })).toBe(false);
    expect(isRelease({ type: "run", on: true })).toBe(false);
    expect(isRelease({ type: "crouch", on: true })).toBe(false);
    expect(isRelease({ type: "peek", dir: 1 })).toBe(false);
    expect(isRelease({ type: "interact", down: true })).toBe(false);
    expect(isRelease({ type: "look", dx: 0, dy: 0 })).toBe(false);
    expect(isRelease({ type: "places" })).toBe(false);
  });
});

describe("exame (T9): girar e ampliar", () => {
  it("setas giram o objeto e +/− ampliam; E, ⌫ e Esc (tolerância) fecham", () => {
    expect(keyToAction("ArrowLeft", true, "examine")).toEqual({ type: "rotate", dx: -24, dy: 0 });
    expect(keyToAction("ArrowRight", true, "examine")).toEqual({ type: "rotate", dx: 24, dy: 0 });
    expect(keyToAction("ArrowUp", true, "examine")).toEqual({ type: "rotate", dx: 0, dy: -24 });
    expect(keyToAction("ArrowDown", true, "examine")).toEqual({ type: "rotate", dx: 0, dy: 24 });
    expect(keyToAction("Equal", true, "examine")).toEqual({ type: "zoom", delta: -1 });
    expect(keyToAction("NumpadAdd", true, "examine")).toEqual({ type: "zoom", delta: -1 });
    expect(keyToAction("Minus", true, "examine")).toEqual({ type: "zoom", delta: 1 });
    expect(keyToAction("NumpadSubtract", true, "examine")).toEqual({ type: "zoom", delta: 1 });
    for (const code of ["KeyE", "Backspace", "Escape"]) expect(keyToAction(code, true, "examine"), code).toEqual({ type: "back" });
  });
  it("só no exame: no leitor e no celular as setas não giram nada", () => {
    expect(keyToAction("ArrowLeft", true, "read")).toBeNull();
    expect(keyToAction("Equal", true, "phone")).toBeNull();
  });
  it("soltar a tecla não gera ação", () => {
    expect(keyToAction("ArrowLeft", false, "examine")).toBeNull();
  });
});

describe("olhar pelo teclado (V0.3.2, R7)", () => {
  it("Home/End e Shift+↑/↓ olham para cima/baixo; PageUp/PageDown seguem", () => {
    for (const [code, shift] of [["Home", false], ["PageUp", false], ["ArrowUp", true]] as const) expect(turnFor(code, shift), code).toEqual({ yaw: 0, pitch: 1 });
    for (const [code, shift] of [["End", false], ["PageDown", false], ["ArrowDown", true]] as const) expect(turnFor(code, shift), code).toEqual({ yaw: 0, pitch: -1 });
  });

  it("Shift+↑ olha, ↑ anda", () => {
    expect(turnFor("ArrowUp", false)).toBeNull();
    expect(turnFor("ArrowDown", false)).toBeNull();
    expect(keyToAction("ArrowUp", true, "walk")).toEqual({ type: "move", x: 0, z: -1 });
    expect(turnFor("KeyW", true), "Shift+W segue andando rápido").toBeNull();
    expect(turnFor("ArrowLeft", true)).toEqual({ yaw: 1, pitch: 0 });
  });
});

describe("predefinição \"setas, uma mão\" (V0.3.6a)", () => {
  it("] abre e fecha o celular, [ abre e fecha os lugares", () => {
    expect(keyToAction("BracketRight", true, "walk", "arrows")).toEqual({ type: "phone" });
    expect(keyToAction("BracketRight", true, "phone", "arrows")).toEqual({ type: "phone" });
    expect(keyToAction("BracketLeft", true, "walk", "arrows")).toEqual({ type: "places" });
    expect(keyToAction("BracketLeft", true, "menu", "arrows")).toEqual({ type: "places" });
    expect(keyToAction("BracketRight", true, "walk")).toBeNull();
  });
});
