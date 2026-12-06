import type { Moves } from "../layers/types";
import type { Action, InputMode } from "./actions";

/**
 * Mapa de teclas puro (por `KeyboardEvent.code`, independente do layout). Sem estado: o adaptador guarda o que
 * está segurado. Regras:
 * - andando, Esc e ⌫ não fazem nada (o Esc é do navegador: solta o mouse e sai da tela cheia, bíblia 12b.5);
 * - nos painéis (exame, leitura, celular), E e ⌫ voltam; Esc também, por tolerância, sem rótulo na tela;
 * - no painel de foco (B18): setas/WASD navegam, E age, ⌫ volta;
 * - no celular (V0.0.5): setas/WASD movem a seleção (`nav`) e Enter confirma (`interact`); E e ⌫ voltam, Tab fecha;
 * - no exame, as setas giram o objeto e +/− ampliam;
 * - no menu (lista de lugares), Tab, setas, Enter e espaço ficam com o foco e os botões nativos; L fecha como abriu;
 * - agachar é segurar C (Ctrl é do navegador: ver `isBrowserChord`); agachar, espiar e lanterna só existem onde a
 *   camada liga (`moveEnabled`, controles R25);
 * - a predefinição "setas, uma mão" (`arrows`) soma ] (celular) e [ (lugares) ao resto: ↑↓ já andam, ←→ viram, Enter
 *   age, Shift apressa e ⌫ volta. Nela o Shift DIREITO é só de apressar: não troca ↑↓ por olhar (`shiftLooks`).
 */

export type KeyPreset = "wasd" | "arrows";

const MOVE: Record<string, { x: number; z: number }> = {
  KeyW: { x: 0, z: -1 },
  ArrowUp: { x: 0, z: -1 },
  KeyS: { x: 0, z: 1 },
  ArrowDown: { x: 0, z: 1 },
  KeyA: { x: -1, z: 0 },
  KeyD: { x: 1, z: 0 },
};

/**
 * Teclas que giram o olhar de forma contínua (yaw +1 = para a esquerda, pitch +1 = para cima). Não viram uma
 * `Action` por tecla: o adaptador as converte em `turn` a cada quadro enquanto seguradas.
 */
export type Turn = { yaw: -1 | 0 | 1; pitch: -1 | 0 | 1 };
export const TURN_KEYS: Readonly<Record<string, Turn>> = {
  ArrowLeft: { yaw: 1, pitch: 0 },
  ArrowRight: { yaw: -1, pitch: 0 },
  PageUp: { yaw: 0, pitch: 1 },
  PageDown: { yaw: 0, pitch: -1 },
  Home: { yaw: 0, pitch: 1 },
  End: { yaw: 0, pitch: -1 },
};

/** Para notebook sem Home/End: com Shift as setas verticais olham em vez de andar (controles R7). */
const SHIFT_TURN_KEYS: Readonly<Record<string, Turn>> = { ArrowUp: { yaw: 0, pitch: 1 }, ArrowDown: { yaw: 0, pitch: -1 } };

/** O giro que a tecla faz andando, ou `null` (ela faz outra coisa). */
export function turnFor(code: string, shift: boolean): Turn | null {
  if (Object.hasOwn(TURN_KEYS, code)) return TURN_KEYS[code];
  return shift && Object.hasOwn(SHIFT_TURN_KEYS, code) ? SHIFT_TURN_KEYS[code] : null;
}

/**
 * O Shift segurado troca ↑↓ de andar para olhar? No padrão, qualquer um. Em "setas, uma mão" o direito apressa (e vale
 * sobre o esquerdo); olhar para cima/baixo sem Home/End fica com o esquerdo.
 */
export function shiftLooks(shift: boolean, preset: KeyPreset, rightShift: boolean): boolean {
  return shift && !(preset === "arrows" && rightShift);
}

/** A ação é de uma mecânica que a sala liga (ou de nenhuma)? Desligada, a tecla não faz nada (controles R25). */
export function moveEnabled(a: Action, moves: Moves | undefined): boolean {
  if (a.type === "crouch" || a.type === "peek" || a.type === "flash") return moves?.[a.type] === true;
  return true;
}

/** "setas, uma mão": os colchetes, à mão direita. */
function bracketKey(code: string, mode: InputMode): Action | null {
  if (code === "BracketRight") return mode === "walk" || mode === "phone" ? { type: "phone" } : null;
  if (code === "BracketLeft") return mode === "walk" || mode === "menu" ? { type: "places" } : null;
  return null;
}

const BACK_KEYS = new Set(["KeyE", "Backspace", "Escape"]);

/** Exame: uma seta gira 24 px de arrasto equivalentes (~15°); a repetição do teclado gira contínuo. */
const EXAMINE_STEP = 24;
const EXAMINE_KEYS: Record<string, Action> = {
  ArrowLeft: { type: "rotate", dx: -EXAMINE_STEP, dy: 0 },
  ArrowRight: { type: "rotate", dx: EXAMINE_STEP, dy: 0 },
  ArrowUp: { type: "rotate", dx: 0, dy: -EXAMINE_STEP },
  ArrowDown: { type: "rotate", dx: 0, dy: EXAMINE_STEP },
  Equal: { type: "zoom", delta: -1 },
  NumpadAdd: { type: "zoom", delta: -1 },
  Minus: { type: "zoom", delta: 1 },
  NumpadSubtract: { type: "zoom", delta: 1 },
};

/**
 * Atalho do navegador ou do sistema (Ctrl, ⌘ ou Alt junto): o jogo não lê nem impede (Ctrl+W, Ctrl+L, Ctrl+F
 * seguem funcionando). Shift sozinho é do jogo (correr).
 */
export function isBrowserChord(e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return e.ctrlKey || e.metaKey || e.altKey;
}

function walkKey(code: string, down: boolean): Action | null {
  const move = MOVE[code];
  if (move) return down ? { type: "move", ...move } : { type: "move", x: 0, z: 0 };
  switch (code) {
    case "KeyE":
    case "Enter":
      return { type: "interact", down };
    case "ShiftLeft":
    case "ShiftRight":
      return { type: "run", on: down };
    case "KeyC":
      return { type: "crouch", on: down };
    case "KeyZ":
      return { type: "peek", dir: down ? -1 : 0 };
    case "KeyX":
      return { type: "peek", dir: down ? 1 : 0 };
  }
  if (!down) return null;
  switch (code) {
    case "Tab":
    case "KeyI":
      return { type: "phone" };
    case "KeyL":
      return { type: "places" };
    case "KeyQ":
      return { type: "cycle" };
    case "KeyF":
      return { type: "flash" };
  }
  return null;
}

/** Painel de foco (B18): setas e WASD navegam (cima = +1), E e Enter agem, ⌫ e Esc voltam. */
const FOCUS_KEYS: Record<string, Action> = {
  ArrowUp: { type: "nav", dx: 0, dy: 1 },
  KeyW: { type: "nav", dx: 0, dy: 1 },
  ArrowDown: { type: "nav", dx: 0, dy: -1 },
  KeyS: { type: "nav", dx: 0, dy: -1 },
  ArrowLeft: { type: "nav", dx: -1, dy: 0 },
  KeyA: { type: "nav", dx: -1, dy: 0 },
  ArrowRight: { type: "nav", dx: 1, dy: 0 },
  KeyD: { type: "nav", dx: 1, dy: 0 },
};

/** Celular (V0.0.5): as mesmas teclas do painel de foco; o dy tem o sinal de "para cima" (+1) como lá. */
const PHONE_KEYS = FOCUS_KEYS;

export function keyToAction(code: string, down: boolean, mode: InputMode, preset: KeyPreset = "wasd"): Action | null {
  if (preset === "arrows" && down) {
    const bracket = bracketKey(code, mode);
    if (bracket) return bracket;
  }
  if (mode === "walk") return walkKey(code, down);
  if (mode === "focus") {
    if (code === "Backspace" || code === "Escape") return down ? { type: "back" } : null;
    if (code === "KeyE" || code === "Enter") return { type: "interact", down };
    // leitura em close (06/12): R abre a versão limpa do papel, como o E (no leitor, R alterna papel e texto)
    if (code === "KeyR") return down ? { type: "interact", down: true } : null;
    if (!down) return null;
    return Object.hasOwn(FOCUS_KEYS, code) ? { ...FOCUS_KEYS[code] } : null;
  }
  if (!down) return null;
  if (mode === "menu") {
    if (code === "KeyL") return { type: "places" };
    if (code === "Backspace" || code === "Escape") return { type: "back" };
    return null;
  }
  if (BACK_KEYS.has(code)) return { type: "back" };
  if (mode === "examine" && Object.hasOwn(EXAMINE_KEYS, code)) return { ...EXAMINE_KEYS[code] };
  if (mode === "read" && code === "KeyR") return { type: "read" };
  if (mode === "phone") {
    if (code === "Tab") return { type: "phone" };
    if (code === "Enter" || code === "NumpadEnter") return { type: "interact", down: true };
    if (Object.hasOwn(PHONE_KEYS, code)) return { ...PHONE_KEYS[code] };
  }
  return null;
}
