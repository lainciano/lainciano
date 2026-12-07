import { isPanel, type Action, type InputMode } from "./actions";
import { bindEscapeLock, createKeyTurn, isControl, isTextField } from "./keyboard";
import { isBrowserChord, keyToAction, moveEnabled, shiftLooks, turnFor, TURN_KEYS, type KeyPreset } from "./keymap";
import { createPointerLock } from "./pointerLock";
import { createPointerMode, type PointerMode } from "./pointerMode";
import type { Moves } from "../layers/types";
import { createTouchGestures, type TouchHooks } from "./touchGestures";

/**
 * Adaptadores de entrada (contrato §3): teclado, mouse travado e toque viram as mesmas `Action`.
 * - Teclado: `keyToAction` por `code`; o adaptador guarda o que está segurado (soma o `move`, solta tudo quando a
 *   janela perde o foco ou um painel abre). Enter e espaço num botão ficam com o botão; nada é lido em campos de
 *   texto; atalhos com Ctrl, ⌘ ou Alt são do navegador (nem ação, nem `preventDefault`). Giro com as setas (e
 *   Home/End, PageUp/PageDown, Shift+↑/↓) e Esc preso em tela cheia: `keyboard.ts`.
 * - Mouse (ponteiro fino): o clique na cena trava o ponteiro (`requestPointerLock`); travado, mover olha, o botão
 *   esquerdo é `interact` e o direito, num painel, é `back`. Cada clique tenta travar de novo; só depois de 3
 *   falhas seguidas (ou de uma falha sem nunca ter travado) arrastar também olha, e o "pausado" sai da tela
 *   (`onPause(false)`). Perder o travamento sem pedir (Esc do navegador) chama `onPause(true)`; em aparelho que
 *   também tem toque, tocar no palco retoma (`onPause(false)`, sem travar; andando, esse toque não faz mais nada).
 *   Abrir um painel com o mouse travado solta o mouse e lembra; fechar (E, ⌫, L ou botão direito) trava de novo no
 *   MESMO gesto (bíblia 12b.5). Painel fechado ou aberto fora de uma entrada (clique na lista; um segurar que
 *   completa no quadro): o shell chama `panelClosed()`/`panelOpened()` no próprio gesto. Toda entrada ressincroniza
 *   o modo: um "travar de novo" pendente não sobrevive a uma troca de modo que o adaptador não viu.
 * - Exame: arrastar com o botão esquerdo (ou o dedo) vira `rotate` em pixels, a roda vira `zoom` (sem rolar a
 *   página) e as setas/+/− repetem enquanto seguradas (ver keymap).
 * - Toque (tocar, correr, segurar, pinça, dedo fantasma): `touchGestures.ts`.
 * - Quem é toque ou mouse é o `pointerType` de cada gesto (controles R26, `pointerMode.ts`): `coarse` só diz como o
 *   aparelho começa; os rótulos trocam por `onPointerLabels`, 300 ms depois. Um dedo com o mouse travado o solta.
 * - `moves` (R25): agachar, espiar e lanterna só onde a camada liga; `preset` (§5.4): "setas, uma mão".
 */

export type BindOptions = TouchHooks & {
  /** Ponteiro grosso ao abrir; depois vale o último ponteiro usado. */
  coarse: boolean;
  /** O modo de ponteiro compartilhado com a sessão; sem ele o adaptador cria o seu. */
  pointer?: PointerMode;
  /** Sem `pointer`: os rótulos trocaram (300 ms depois do gesto). */
  onPointerLabels?: (coarse: boolean) => void;
  /** O que a camada em uso liga (R25). Sem ele, nada de agachar, espiar ou lanterna. */
  moves?: () => Moves | undefined;
  /** Predefinição de teclas do save. Sem ela, a padrão. */
  preset?: () => KeyPreset;
  /** Modo atual (quem manda é o shell). Sem ele, tudo é `walk`. */
  mode?: () => InputMode;
  /** Travamento do mouse perdido sem pedir (`true`) ou retomado (`false`). */
  onPause?: (paused: boolean) => void;
  /** A janela perdeu o foco (o que estava segurado já foi solto). */
  onBlur?: () => void;
};

export { HOLD_SLOP, PINCH_STEP } from "./touchGestures";

/** Chamar a binding desliga tudo (como antes); `panelClosed` é o aviso do shell de que fechou um painel por fora. */
export type InputBinding = {
  (): void;
  dispose(): void;
  /** O shell fechou um painel fora do adaptador (clique/Enter num botão da lista): trava de novo se estava travado. */
  panelClosed(): void;
  /** O jogo abriu um painel fora de uma entrada (um segurar que completou no quadro): solta o mouse e lembra. */
  panelOpened(): void;
};

export function bindInput(target: HTMLElement, onAction: (a: Action) => void, opts: BindOptions): InputBinding {
  const mode = opts.mode ?? (() => "walk" as InputMode);
  const preset = opts.preset ?? (() => "wasd" as KeyPreset);
  const pointer = opts.pointer ?? createPointerMode(opts.coarse, opts.onPointerLabels);
  const doc = target.ownerDocument;
  const win = doc.defaultView ?? window;
  const listeners: (() => void)[] = [];
  const on = <K extends string>(el: EventTarget, type: K, fn: (e: Event) => void, o?: AddEventListenerOptions) => {
    el.addEventListener(type, fn, o);
    listeners.push(() => el.removeEventListener(type, fn, o));
  };

  /* ------------------------------------------------ estado segurado */
  const heldMove = new Map<string, { x: number; z: number }>();
  let held = { run: false, crouch: false, peek: 0 as -1 | 0 | 1, interact: false };
  let lastMode: InputMode = mode();
  /** Shift direito fisicamente apertado (o evento só diz "shift"): atravessa painéis; perder o foco esquece. */
  let rightShift = false;
  const turning = createKeyTurn(win, mode, onAction);

  const emitMove = () => {
    let x = 0;
    let z = 0;
    for (const v of heldMove.values()) {
      x += v.x;
      z += v.z;
    }
    onAction({ type: "move", x: Math.max(-1, Math.min(1, x)), z: Math.max(-1, Math.min(1, z)) });
  };

  /** Solta tudo o que estava segurado (perdeu o foco, abriu painel). */
  const releaseAll = () => {
    if (heldMove.size) {
      heldMove.clear();
      emitMove();
    }
    turning.clear();
    if (held.run) onAction({ type: "run", on: false });
    if (held.peek !== 0) onAction({ type: "peek", dir: 0 });
    if (held.crouch) onAction({ type: "crouch", on: false });
    if (held.interact) onAction({ type: "interact", down: false });
    held = { run: false, crouch: false, peek: 0, interact: false };
    gestures.reset();
  };

  /* ------------------------------------------------ gestos do ponteiro solto (declarado antes: releaseAll limpa) */
  const gestures = createTouchGestures({ target, mode, onAction, onTap: opts.onTap, onPanelPress: opts.onPanelPress, onPanelTap: opts.onPanelTap, onHoldStart: opts.onHoldStart, onHoldMove: opts.onHoldMove, onHoldEnd: opts.onHoldEnd });

  /* ------------------------------------------------ ponteiro travado */
  let relock = false;
  let paused = false;
  const setPaused = (on: boolean) => {
    paused = on;
    opts.onPause?.(on);
  };
  const lock = createPointerLock({ target, doc, coarse: pointer.coarse, walking: () => mode() === "walk", onPause: setPaused, onGrab: () => gestures.drop(), onLost: () => releaseAll(), on });

  /** Depois de cada ação: abrir painel solta o mouse (e lembra), fechar trava de novo no mesmo gesto. */
  const afterAction = (closingGesture: boolean) => {
    const now = mode();
    if (now === lastMode) return;
    const was = lastMode;
    lastMode = now;
    if (!isPanel(was) && isPanel(now)) {
      releaseAll();
      if (lock.locked()) {
        relock = true;
        lock.release();
      }
    } else if (isPanel(was) && !isPanel(now)) {
      if (relock && closingGesture) lock.request(true);
      relock = false;
    }
  };

  /** O modo mudou sem o adaptador ver (o shell fechou algo): alinha e esquece um "travar de novo" velho. */
  const sync = () => {
    const now = mode();
    if (now === lastMode) return;
    if (isPanel(lastMode) && !isPanel(now)) relock = false;
    if (!isPanel(lastMode) && isPanel(now)) releaseAll();
    lastMode = now;
  };

  const dispatch = (a: Action, closingGesture = false) => {
    sync();
    onAction(a);
    afterAction(closingGesture);
  };

  /* ------------------------------------------------ teclado */
  on(win, "keydown", (ev) => {
    const e = ev as KeyboardEvent;
    if (isBrowserChord(e)) return;
    if (e.code === "ShiftRight") rightShift = true;
    if (isTextField(e.target)) return;
    sync();
    if (isControl(e.target) && (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space")) return;
    const m = mode();
    // a seta vertical é o que era ao ser apertada: Shift no meio do caminho não troca andar por olhar (nem o contrário)
    const looks = shiftLooks(e.shiftKey, preset(), rightShift);
    const turn = m === "walk" ? turnFor(e.code, turning.has(e.code) || (looks && !e.repeat && !heldMove.has(e.code))) : null;
    if (turn) {
      e.preventDefault();
      turning.press(e.code, turn);
      // o Shift segurado virou olhar (R7): não conta como apertar para correr
      if (held.run && e.shiftKey && !Object.hasOwn(TURN_KEYS, e.code)) onAction({ type: "run", on: false, undo: true });
      return;
    }
    const a = keyToAction(e.code, true, m, preset());
    if (!a || !moveEnabled(a, opts.moves?.())) return;
    // Tab abre/fecha o celular (T11): o foco do navegador não anda junto.
    e.preventDefault();
    // girar e ampliar o exame repetem enquanto a tecla está segurada; o resto só conta a primeira batida
    if (a.type === "rotate" || a.type === "zoom") {
      onAction(a);
      return;
    }
    if (e.repeat) return;
    switch (a.type) {
      case "move":
        heldMove.set(e.code, { x: a.x, z: a.z });
        emitMove();
        return;
      case "run":
        held.run = true;
        if (preset() === "arrows" && e.code === "ShiftLeft") {
          dispatch({ ...a, look: true });
          return;
        }
        break;
      case "crouch":
        held.crouch = true;
        break;
      case "peek":
        held.peek = a.dir;
        break;
      case "interact":
        held.interact = a.down;
        break;
    }
    dispatch(a, a.type === "back" || a.type === "places" || a.type === "phone" || a.type === "read");
  });

  on(win, "keyup", (ev) => {
    const e = ev as KeyboardEvent;
    if (e.code === "ShiftRight") rightShift = false;
    if (turning.release(e.code)) return;
    if (heldMove.delete(e.code)) {
      emitMove();
      return;
    }
    // Soltar vale em qualquer modo (a tecla foi apertada andando): o mapa de "andar" diz o que ela segurava.
    const a = keyToAction(e.code, false, "walk");
    if (!a || a.type === "move") return;
    if (a.type === "run") {
      if (!held.run) return;
      held.run = false;
    } else if (a.type === "crouch") {
      if (!held.crouch) return;
      held.crouch = false;
    } else if (a.type === "peek") {
      // soltar Z com X ainda apertado não volta ao centro
      const dir = e.code === "KeyZ" ? -1 : 1;
      if (held.peek !== dir) return;
      held.peek = 0;
    } else if (a.type === "interact") {
      if (!held.interact) return;
      held.interact = false;
    }
    onAction(a);
  });

  on(win, "blur", () => {
    rightShift = false;
    releaseAll();
    opts.onBlur?.();
  });

  /* ------------------------------------------------ mouse e toque */
  // botões da casca ficam fora do palco: o ponteiro deles também diz com o que se joga
  on(win, "pointerdown", (ev) => pointer.note((ev as PointerEvent).pointerType), { capture: true });
  on(target, "pointerdown", (ev) => {
    const e = ev as PointerEvent;
    pointer.note(e.pointerType);
    sync();
    const m = mode();
    const touch = pointer.coarse();
    // o dedo entrou com o mouse travado (notebook de toque): solta, sem virar "pausado"
    if (touch && lock.locked()) lock.release();
    if (e.button === 2) {
      if (isPanel(m)) dispatch({ type: "back" }, true);
      return;
    }
    if (e.button !== 0) return;
    // Mouse e toque no mesmo aparelho: depois do Esc o dedo também retoma, sem pedir o travamento. Andando, o toque
    // que retoma só retoma (não vira toque, arrasto nem segurar).
    if (e.pointerType !== "mouse" && paused) {
      setPaused(false);
      if (m === "walk") return;
    }
    if (gestures.intercept(e)) return;
    if (!touch && m === "walk" && lock.canLock()) {
      if (lock.locked()) {
        held.interact = true;
        dispatch({ type: "interact", down: true });
        return;
      }
      // todo clique tenta travar; no modo arrastar, o mesmo gesto também começa a arrastar
      lock.request();
      if (lock.locked() || !lock.dragLook()) return;
    }
    gestures.begin(e);
  });

  on(doc, "pointermove", (ev) => {
    const e = ev as PointerEvent;
    if (lock.locked() && (ev as PointerEvent).pointerType !== "touch") {
      // no close de leitura (06/12) o mouse travado passeia o olhar pela página
      if ((mode() === "walk" || mode() === "focus") && (e.movementX || e.movementY)) onAction({ type: "look", dx: e.movementX, dy: e.movementY });
      return;
    }
    // mouse solto no close de leitura: passar o ponteiro (sem botão) já passeia o olhar, como no protótipo
    if (mode() === "focus" && e.pointerType === "mouse" && e.buttons === 0 && (e.movementX || e.movementY)) onAction({ type: "look", dx: e.movementX, dy: e.movementY });
    gestures.move(e);
  });

  const endDown = (ev: Event) => {
    const e = ev as PointerEvent;
    if (lock.locked() && e.type === "pointerup" && e.button === 0 && held.interact) {
      held.interact = false;
      onAction({ type: "interact", down: false });
      return;
    }
    gestures.end(e);
  };
  on(doc, "pointerup", endDown);
  on(doc, "pointercancel", endDown);
  on(target, "contextmenu", (e) => e.preventDefault());
  // Exame: a roda amplia e a página atrás não rola.
  on(
    target,
    "wheel",
    (ev) => {
      sync();
      if (mode() !== "examine" && mode() !== "focus") return;
      const delta = (ev as WheelEvent).deltaY;
      if (delta === 0) return;
      ev.preventDefault();
      onAction({ type: "zoom", delta: Math.sign(delta) });
    },
    { passive: false },
  );

  /* ------------------------------------------------ tela cheia: prende o Esc */
  const unlockEscape = bindEscapeLock(win, doc, on);

  const dispose = () => {
    releaseAll();
    turning.dispose();
    if (!opts.pointer) pointer.dispose();
    for (const off of listeners.splice(0)) off();
    lock.release();
    unlockEscape();
  };
  return Object.assign(dispose, {
    dispose,
    panelOpened() {
      const now = mode();
      if (isPanel(lastMode) || !isPanel(now)) return;
      lastMode = now;
      releaseAll();
      if (lock.locked()) {
        relock = true;
        lock.release();
      }
    },
    panelClosed() {
      const was = lastMode;
      const now = mode();
      lastMode = now;
      if (isPanel(was) && !isPanel(now) && relock) lock.request(true);
      relock = false;
    },
  });
}
