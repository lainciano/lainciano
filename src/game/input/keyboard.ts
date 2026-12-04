import type { Action, InputMode } from "./actions";
import type { Turn } from "./keymap";

/**
 * Peças do teclado tiradas de `adapters.ts`: o que é campo de texto ou botão, o giro contínuo do olhar com as setas
 * (`createKeyTurn`) e o Esc preso em tela cheia (`bindEscapeLock`).
 */

/** Giro pelas setas (controles R7): sobe a 1,6 rad/s em 0,15 s; para cima e para baixo, 0,6 disso. */
const TURN_SPEED = 1.6;
const TURN_RAMP = 0.15;
const TURN_PITCH = 0.6;
/** Ângulo (rad, de lado) andado em `t` segundos de tecla: a integral exata da rampa, igual em qualquer fps. */
const turned = (t: number) => (t < TURN_RAMP ? (TURN_SPEED * t * t) / (2 * TURN_RAMP) : TURN_SPEED * (t - TURN_RAMP / 2));

/** Elemento do DOM (falso fora do navegador: os testes rodam sobre EventTarget). */
const isElement = (el: EventTarget | null): el is HTMLElement => typeof HTMLElement !== "undefined" && el instanceof HTMLElement;
export const isTextField = (el: EventTarget | null) =>
  isElement(el) && (el.isContentEditable || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement);
export const isControl = (el: EventTarget | null) => isElement(el) && !!el.closest("button, a[href], [role='button'], summary");

export type KeyTurn = {
  /** A tecla de giro foi apertada (andando): o olhar gira a cada quadro até soltar. */
  press(code: string, turn: Turn): void;
  /** A tecla está girando. */
  has(code: string): boolean;
  /** A tecla soltou: `true` se ela estava girando. */
  release(code: string): boolean;
  /** Solta tudo (perdeu o foco, abriu painel). */
  clear(): void;
  dispose(): void;
};

export function createKeyTurn(win: Window, mode: () => InputMode, onAction: (a: Action) => void): KeyTurn {
  const held = new Map<string, Turn>();
  /** Cada eixo tem a sua rampa: o sentido em curso e há quanto tempo. */
  const axes = { yaw: { dir: 0, t: 0 }, pitch: { dir: 0, t: 0 } };
  let raf = 0;
  let last = 0;
  /** As teclas mudaram: o eixo que parou ou inverteu recomeça a rampa. */
  const aim = () => {
    for (const key of ["yaw", "pitch"] as const) {
      let sum = 0;
      for (const v of held.values()) sum += v[key];
      const dir = Math.sign(sum);
      if (dir !== axes[key].dir) axes[key] = { dir, t: 0 };
    }
  };
  const advance = (axis: { dir: number; t: number }, dt: number) => {
    if (axis.dir === 0) return 0;
    const from = turned(axis.t);
    axis.t += dt;
    return axis.dir * (turned(axis.t) - from);
  };
  const loop = (now: number) => {
    raf = 0;
    if (held.size === 0 || mode() !== "walk") return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (dt > 0) {
      const yaw = advance(axes.yaw, dt);
      const pitch = advance(axes.pitch, dt) * TURN_PITCH;
      // teclas opostas se anulam: sem giro, sem ação (um `turn` vazio tomaria o olhar de uma virada em curso)
      if (yaw !== 0 || pitch !== 0) onAction({ type: "turn", yaw, pitch });
    }
    raf = win.requestAnimationFrame(loop);
  };
  return {
    press(code, turn) {
      if (held.has(code)) return;
      held.set(code, turn);
      aim();
      if (!raf) {
        last = 0;
        raf = win.requestAnimationFrame(loop);
      }
    },
    has: (code) => held.has(code),
    release(code) {
      const was = held.delete(code);
      if (was) aim();
      return was;
    },
    clear() {
      held.clear();
      aim();
    },
    dispose() {
      if (raf) win.cancelAnimationFrame(raf);
    },
  };
}

type KeyboardLock = { lock?(keys?: string[]): Promise<void>; unlock?(): void };

/** Tela cheia prende o Esc (`navigator.keyboard.lock`) enquanto dura; solta ao sair. Devolve o `unlock` final. */
export function bindEscapeLock(win: Window, doc: Document, on: (el: EventTarget, type: string, fn: () => void) => void): () => void {
  const keyboard = (win.navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
  const sync = () => {
    try {
      if (doc.fullscreenElement) void keyboard?.lock?.(["Escape"])?.catch(() => {});
      else keyboard?.unlock?.();
    } catch {
      /* sem Keyboard Lock: o Esc segue do navegador */
    }
  };
  on(doc, "fullscreenchange", sync);
  sync();
  return () => {
    try {
      keyboard?.unlock?.();
    } catch {
      /* nada a soltar */
    }
  };
}
