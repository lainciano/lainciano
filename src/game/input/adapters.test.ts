import { describe, expect, it, vi } from "vitest";
import { isRelease, type Action, type InputMode } from "./actions";
import { bindInput, type BindOptions } from "./adapters";

// Sem DOM no Vitest (ambiente node): o adaptador roda sobre falsos feitos de EventTarget, com o mínimo que ele
// usa (documento com pointerLockElement/exitPointerLock, janela com rAF, alvo com requestPointerLock).

type Fake = {
  target: HTMLElement;
  doc: EventTarget & { pointerLockElement: unknown; fullscreenElement: unknown; exitPointerLock(): void; defaultView: unknown };
  win: EventTarget;
  actions: Action[];
  paused: boolean[];
  taps: number;
  requestLock: ReturnType<typeof vi.fn>;
  setMode(m: InputMode): void;
  /** Próximo `requestPointerLock`: trava, falha (evento `pointerlockerror`) ou não responde (resolve depois). */
  nextLock: "ok" | "error" | "silent";
  /** Completa um pedido "silent" (o navegador trava num quadro seguinte). */
  grantLock(): void;
  binding: ReturnType<typeof bindInput>;
};

function setup(coarse = false, extra: Partial<BindOptions> = {}): Fake {
  let mode: InputMode = "walk";
  const win = Object.assign(new EventTarget(), {
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    navigator: {},
  });
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    fullscreenElement: null,
    defaultView: win,
    exitPointerLock() {
      doc.pointerLockElement = null;
      doc.dispatchEvent(new Event("pointerlockchange"));
    },
  });
  const fake = { nextLock: "ok" } as Fake;
  const requestLock = vi.fn(() => {
    if (fake.nextLock === "ok") {
      doc.pointerLockElement = target;
      doc.dispatchEvent(new Event("pointerlockchange"));
    } else if (fake.nextLock === "error") {
      doc.dispatchEvent(new Event("pointerlockerror"));
    }
    return Promise.resolve();
  });
  const target = Object.assign(new EventTarget(), {
    ownerDocument: doc,
    requestPointerLock: requestLock,
    setPointerCapture() {},
  }) as unknown as HTMLElement;
  const actions: Action[] = [];
  const paused: boolean[] = [];
  const grantLock = () => {
    doc.pointerLockElement = target;
    doc.dispatchEvent(new Event("pointerlockchange"));
  };
  Object.assign(fake, { target, doc, win, actions, paused, taps: 0, requestLock, grantLock, setMode: (m: InputMode) => (mode = m) });
  fake.binding = bindInput(target, (a) => actions.push(a), {
    coarse,
    moves: () => ({ crouch: true, peek: true, flash: true }),
    mode: () => mode,
    onPause: (p) => paused.push(p),
    onTap: () => {
      fake.taps += 1;
    },
    ...extra,
  });
  return fake;
}

function key(f: Fake, type: "keydown" | "keyup", code: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; repeat: boolean }> = {}) {
  const e = Object.assign(new Event(type, { cancelable: true }), { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });
  f.win.dispatchEvent(e);
  return e;
}

function pointer(f: Fake, type: string, o: Partial<{ button: number; pointerType: string; clientX: number; clientY: number; movementX: number; movementY: number; pointerId: number; isPrimary: boolean }> = {}) {
  const e = Object.assign(new Event(type, { cancelable: true }), { button: 0, pointerType: "mouse", clientX: 0, clientY: 0, movementX: 0, movementY: 0, pointerId: 1, ...o });
  (type === "pointerdown" ? f.target : f.doc).dispatchEvent(e);
  return e;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("bindInput · travar de novo ao fechar painel (bíblia 12b.5)", () => {
  it("abrir a lista com o mouse travado solta; escolher um lugar (clique na lista) trava de novo no mesmo gesto", () => {
    const g = setup();
    pointer(g, "pointerdown");
    expect(g.requestLock).toHaveBeenCalledTimes(1);
    expect(g.doc.pointerLockElement).toBe(g.target);
    // L abre a lista: o shell muda o modo dentro do onAction
    const open = setupMenuOnPlaces(g);
    key(g, "keydown", "KeyL");
    expect(open()).toBe(true);
    expect(g.doc.pointerLockElement).toBeNull();
    // nenhum "pausado": a soltura foi pedida pelo jogo
    expect(g.paused).not.toContain(true);
    // o clique em "a mesa" é do React (fora do adaptador): o shell muda o modo e avisa o adaptador
    g.setMode("walk");
    g.binding.panelClosed();
    expect(g.requestLock).toHaveBeenCalledTimes(2);
    expect(g.doc.pointerLockElement).toBe(g.target);
  });

  it("fechar com L também trava de novo; um relock velho não sobrevive a uma troca de modo por fora", () => {
    const f = setup();
    pointer(f, "pointerdown");
    setupMenuOnPlaces(f);
    key(f, "keydown", "KeyL");
    expect(f.doc.pointerLockElement).toBeNull();
    key(f, "keydown", "KeyL");
    expect(f.requestLock).toHaveBeenCalledTimes(2);
    // agora: abre travado, o modo volta a walk por fora (sem panelClosed), e um ciclo destravado depois não trava
    key(f, "keydown", "KeyL");
    expect(f.doc.pointerLockElement).toBeNull();
    f.setMode("walk");
    key(f, "keydown", "KeyW");
    key(f, "keyup", "KeyW");
    key(f, "keydown", "KeyL");
    key(f, "keydown", "KeyL");
    expect(f.requestLock).toHaveBeenCalledTimes(2);
  });

  it("panelClosed sem relock pendente não trava (o mouse estava solto quando a lista abriu)", () => {
    const f = setup();
    setupMenuOnPlaces(f);
    key(f, "keydown", "KeyL");
    f.setMode("walk");
    f.binding.panelClosed();
    expect(f.requestLock).not.toHaveBeenCalled();
  });
});

describe("bindInput · falha ao travar não é para sempre", () => {
  it("depois de já ter travado, só cai para arrastar-olha após 3 falhas seguidas; cada clique tenta de novo", async () => {
    const f = setup();
    pointer(f, "pointerdown");
    // Esc do navegador solta
    f.doc.pointerLockElement = null;
    f.doc.dispatchEvent(new Event("pointerlockchange"));
    expect(f.paused.at(-1)).toBe(true);
    f.nextLock = "error";
    for (let i = 0; i < 2; i++) {
      pointer(f, "pointerdown");
      await tick();
      pointer(f, "pointerup");
    }
    expect(f.requestLock).toHaveBeenCalledTimes(3);
    // ainda não arrasta para olhar
    pointer(f, "pointerdown");
    await tick();
    expect(f.requestLock).toHaveBeenCalledTimes(4);
    // 3ª falha seguida: modo arrastar, e o "pausado" sai da tela
    expect(f.paused.at(-1)).toBe(false);
    pointer(f, "pointerup");
    f.actions.length = 0;
    pointer(f, "pointerdown", { clientX: 100, clientY: 100 });
    pointer(f, "pointermove", { clientX: 130, clientY: 100 });
    expect(f.actions.some((a) => a.type === "look")).toBe(true);
    // e o próximo gesto ainda tenta travar; se travar, volta ao normal
    expect(f.requestLock).toHaveBeenCalledTimes(5);
    f.nextLock = "ok";
    pointer(f, "pointerup");
    pointer(f, "pointerdown");
    expect(f.doc.pointerLockElement).toBe(f.target);
  });

  it("erro sem nunca ter travado (navegador sem pointer lock): arrastar-olha já no primeiro gesto", async () => {
    const f = setup();
    f.nextLock = "error";
    pointer(f, "pointerdown");
    await tick();
    pointer(f, "pointerup");
    expect(f.paused).toContain(false);
    f.actions.length = 0;
    pointer(f, "pointerdown", { clientX: 10, clientY: 10 });
    pointer(f, "pointermove", { clientX: 40, clientY: 10 });
    expect(f.actions.find((a) => a.type === "look")).toEqual({ type: "look", dx: 30, dy: 0 });
  });
});

describe("bindInput · teclado", () => {
  it("atalhos com Ctrl, ⌘ ou Alt passam direto (sem ação, sem preventDefault)", () => {
    const f = setup();
    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      for (const code of ["KeyW", "KeyL", "KeyF"]) {
        const e = key(f, "keydown", code, mods);
        expect(e.defaultPrevented, `${code} ${JSON.stringify(mods)}`).toBe(false);
      }
    }
    expect(f.actions).toEqual([]);
  });

  it("C agacha enquanto segura; Shift continua segurado e a corrida volta ao soltar o C", () => {
    const f = setup();
    key(f, "keydown", "ShiftLeft", { shiftKey: true });
    key(f, "keydown", "KeyC", { shiftKey: true });
    key(f, "keyup", "KeyC", { shiftKey: true });
    expect(f.actions).toEqual([
      { type: "run", on: true },
      { type: "crouch", on: true },
      { type: "crouch", on: false },
    ]);
  });
});

describe("bindInput · revisão 2", () => {
  it("abrir a lista com W, Shift e C segurados solta tudo (e soltar as teclas no menu não deixa nada preso)", () => {
    const f = setup();
    setupMenuOnPlaces(f);
    key(f, "keydown", "KeyW");
    key(f, "keydown", "ShiftLeft", { shiftKey: true });
    key(f, "keydown", "KeyC", { shiftKey: true });
    key(f, "keydown", "KeyZ", { shiftKey: true });
    f.actions.length = 0;
    key(f, "keydown", "KeyL", { shiftKey: true });
    // as solturas vêm depois do places (já com o modo em menu): quem recebe deve aplicá-las mesmo assim
    expect(f.actions[0]).toEqual({ type: "places" });
    expect(f.actions).toContainEqual({ type: "move", x: 0, z: 0 });
    expect(f.actions).toContainEqual({ type: "run", on: false });
    expect(f.actions).toContainEqual({ type: "crouch", on: false });
    expect(f.actions).toContainEqual({ type: "peek", dir: 0 });
    f.actions.length = 0;
    for (const code of ["KeyW", "ShiftLeft", "KeyC", "KeyZ"]) key(f, "keyup", code);
    // nada pendente: nenhuma ação que ligue algo de volta
    expect(f.actions.every((a) => isRelease(a))).toBe(true);
  });

  it("no menu, soltar uma tecla segurada desde antes solta (keyup não volta cedo)", () => {
    const f = setup();
    key(f, "keydown", "ShiftLeft", { shiftKey: true });
    // o modo vira menu por fora (sem o adaptador ver o L): o keyup do Shift ainda solta a corrida
    f.setMode("menu");
    f.actions.length = 0;
    key(f, "keyup", "ShiftLeft");
    expect(f.actions).toContainEqual({ type: "run", on: false });
  });

  it("no arrastar-olha, o clique que consegue travar não vira toque (não anda)", async () => {
    const f = setup();
    f.nextLock = "error";
    pointer(f, "pointerdown");
    await tick();
    pointer(f, "pointerup");
    // modo arrastar ligado (no arrastar, clicar no chão anda: esse toque de preparo não conta)
    f.taps = 0;
    // o próximo clique pede o lock, que chega depois (assíncrono)
    f.nextLock = "silent";
    pointer(f, "pointerdown", { clientX: 50, clientY: 50 });
    f.grantLock();
    pointer(f, "pointerup", { clientX: 50, clientY: 50 });
    expect(f.taps).toBe(0);
  });

  it("travar de novo ao fechar a lista e falhar (Esc não dá gesto) mostra o pausado", async () => {
    const f = setup();
    pointer(f, "pointerdown");
    setupMenuOnPlaces(f);
    key(f, "keydown", "KeyL");
    expect(f.doc.pointerLockElement).toBeNull();
    f.nextLock = "error";
    key(f, "keydown", "Escape");
    await tick();
    expect(f.requestLock).toHaveBeenCalledTimes(2);
    expect(f.paused.at(-1)).toBe(true);
  });

  it("o mesmo pelo panelClosed (clique na lista) quando o navegador recusa", async () => {
    const f = setup();
    pointer(f, "pointerdown");
    setupMenuOnPlaces(f);
    key(f, "keydown", "KeyL");
    f.nextLock = "error";
    f.setMode("walk");
    f.binding.panelClosed();
    await tick();
    expect(f.paused.at(-1)).toBe(true);
  });
});

/** O shell de verdade: L/back alternam walk ↔ menu dentro do onAction. Devolve "a lista está aberta?". */
function setupMenuOnPlaces(f: Fake) {
  let open = false;
  const original = f.actions.push.bind(f.actions);
  f.actions.push = (...items: Action[]) => {
    for (const a of items) {
      if (a.type === "places" || a.type === "back") {
        open = a.type === "places" ? !open : false;
        f.setMode(open ? "menu" : "walk");
      }
    }
    return original(...items);
  };
  return () => open;
}

describe("bindInput · celular (T11)", () => {
  it("Tab abre e fecha o celular e não move o foco do navegador (o celular é o dono do Tab)", () => {
    const f = setup();
    const open = key(f, "keydown", "Tab");
    expect(f.actions).toContainEqual({ type: "phone" });
    expect(open.defaultPrevented).toBe(true);
    f.setMode("phone");
    const close = key(f, "keydown", "Tab");
    expect(f.actions.filter((a) => a.type === "phone")).toHaveLength(2);
    expect(close.defaultPrevented).toBe(true);
  });
});

describe("bindInput · exame (T9)", () => {
  it("setas giram e repetem enquanto seguradas (a repetição do teclado não é ignorada)", () => {
    const f = setup();
    f.setMode("examine");
    const e1 = key(f, "keydown", "ArrowLeft");
    const e2 = Object.assign(new Event("keydown", { cancelable: true }), { code: "ArrowLeft", repeat: true, ctrlKey: false, metaKey: false, altKey: false });
    f.win.dispatchEvent(e2);
    expect(f.actions.filter((a) => a.type === "rotate")).toHaveLength(2);
    expect(e1.defaultPrevented).toBe(true);
  });

  it("arrastar com o botão esquerdo gira (delta em pixels); sem arrastar nada gira e não vira toque", () => {
    const f = setup();
    f.setMode("examine");
    pointer(f, "pointerdown", { clientX: 100, clientY: 100 });
    pointer(f, "pointermove", { clientX: 130, clientY: 90 });
    pointer(f, "pointermove", { clientX: 160, clientY: 90 });
    pointer(f, "pointerup", { clientX: 160, clientY: 90 });
    const rotates = f.actions.filter((a): a is Extract<Action, { type: "rotate" }> => a.type === "rotate");
    expect(rotates.length).toBeGreaterThanOrEqual(2);
    expect(rotates.reduce((s, a) => s + a.dx, 0)).toBe(60);
    expect(rotates.reduce((s, a) => s + a.dy, 0)).toBe(-10);
    expect(f.taps).toBe(0);
    // olhar (walk) não vaza para o exame
    expect(f.actions.some((a) => a.type === "look")).toBe(false);
  });

  it("a roda amplia (e a página não rola); só no exame", () => {
    const f = setup();
    const wheel = (deltaY: number) => {
      const e = Object.assign(new Event("wheel", { cancelable: true }), { deltaY });
      f.target.dispatchEvent(e);
      return e;
    };
    wheel(100);
    expect(f.actions.filter((a) => a.type === "zoom")).toHaveLength(0);
    f.setMode("examine");
    const e = wheel(-120);
    expect(f.actions).toContainEqual({ type: "zoom", delta: -1 });
    expect(e.defaultPrevented).toBe(true);
    wheel(120);
    expect(f.actions).toContainEqual({ type: "zoom", delta: 1 });
  });

  it("botão direito fecha o exame e o mouse volta travado no mesmo gesto", () => {
    const f = setup();
    pointer(f, "pointerdown");
    expect(f.doc.pointerLockElement).toBe(f.target);
    // painel aberto por fora do adaptador (o ato do objeto abre o exame): o shell avisa
    f.setMode("examine");
    f.binding.panelOpened();
    expect(f.doc.pointerLockElement, "abrir solta o mouse").toBeNull();
    expect(f.paused).not.toContain(true);
    const origPush = f.actions.push.bind(f.actions);
    f.actions.push = (...items: Action[]) => {
      if (items.some((a) => a.type === "back")) f.setMode("walk");
      return origPush(...items);
    };
    pointer(f, "pointerdown", { button: 2 });
    expect(f.actions).toContainEqual({ type: "back" });
    expect(f.requestLock).toHaveBeenCalledTimes(2);
    expect(f.doc.pointerLockElement).toBe(f.target);
  });
});

describe("bindInput · painel aberto fora do adaptador (hold concluído no quadro)", () => {
  it("panelOpened solta o mouse e lembra; fechar com E trava de novo", () => {
    const f = setup();
    pointer(f, "pointerdown");
    f.setMode("examine");
    f.binding.panelOpened();
    expect(f.doc.pointerLockElement).toBeNull();
    expect(f.paused).not.toContain(true);
    f.setMode("walk");
    f.binding.panelClosed();
    expect(f.requestLock).toHaveBeenCalledTimes(2);
  });

  it("panelOpened com o mouse solto não trava nem pausa", () => {
    const f = setup();
    f.setMode("examine");
    f.binding.panelOpened();
    f.setMode("walk");
    f.binding.panelClosed();
    expect(f.requestLock).not.toHaveBeenCalled();
    expect(f.paused).not.toContain(true);
  });

  it("panelOpened é idempotente com a abertura vista pelo adaptador", () => {
    const f = setup();
    pointer(f, "pointerdown");
    setupMenuOnPlaces(f);
    key(f, "keydown", "KeyL");
    f.binding.panelOpened();
    key(f, "keydown", "KeyL");
    expect(f.requestLock).toHaveBeenCalledTimes(2);
  });
});

// A lógica de segurar, pinça e dedo fantasma é de `touchGestures.ts` (testada em `touchGestures.test.ts`); aqui só
// o que depende do adaptador: perder o foco e as opções chegarem aos gestos.
describe("bindInput · fiação do toque (T12)", () => {
  const touch = (f: Fake, type: string, x: number, y: number, id = 1) => pointer(f, type, { pointerType: "touch", clientX: x, clientY: y, pointerId: id, isPrimary: id === 1 });

  it("perder o foco cancela o segurar por toque (onHoldEnd chega ao hook)", () => {
    const log: string[] = [];
    const f = setup(true, { onHoldStart: () => (log.push("start"), true), onHoldEnd: (cancelled) => log.push(cancelled ? "cancel" : "release") });
    touch(f, "pointerdown", 100, 200);
    f.win.dispatchEvent(new Event("blur"));
    touch(f, "pointerup", 100, 200);
    expect(log).toEqual(["start", "cancel"]);
  });

  it("perder o foco da janela avisa quem segura por fora (\"tocar duas vezes\"), mesmo sem tecla nem dedo presos", () => {
    const onBlur = vi.fn();
    const f = setup(false, { onBlur });
    f.win.dispatchEvent(new Event("blur"));
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it("perder o foco no meio da pinça limpa os dedos (a próxima pinça recomeça do zero)", () => {
    const f = setup(true);
    f.setMode("examine");
    touch(f, "pointerdown", 100, 300, 1);
    touch(f, "pointerdown", 200, 300, 2);
    f.win.dispatchEvent(new Event("blur"));
    touch(f, "pointermove", 400, 300, 2);
    expect(f.actions.some((a) => a.type === "zoom")).toBe(false);
  });

  it("toque sem arrastar chega ao onTap; mouse (ponteiro fino) nunca começa a segurar", () => {
    const fine: string[] = [];
    const f = setup(true);
    touch(f, "pointerdown", 100, 200);
    touch(f, "pointerup", 100, 200);
    expect(f.taps).toBe(1);
    const g = setup(false, { onHoldStart: () => (fine.push("start"), true) });
    pointer(g, "pointerdown", { clientX: 10, clientY: 10 });
    expect(fine).toEqual([]);
  });
});

describe("bindInput · Shift com as setas verticais (V0.3.2, R7)", () => {
  const moves = (f: Fake) => f.actions.filter((a) => a.type === "move");

  it("Shift+↑ olha, ↑ anda: o que a tecla faz se decide ao apertar", () => {
    const f = setup();
    key(f, "keydown", "ShiftLeft", { shiftKey: true });
    key(f, "keydown", "ArrowUp", { shiftKey: true });
    key(f, "keyup", "ArrowUp", { shiftKey: true });
    key(f, "keyup", "ShiftLeft");
    expect(moves(f)).toEqual([]);
    key(f, "keydown", "ArrowUp");
    expect(moves(f).at(-1)).toEqual({ type: "move", x: 0, z: -1 });
    // Shift com a seta já andando: segue andando (e agora rápido)
    f.actions.length = 0;
    key(f, "keydown", "ShiftLeft", { shiftKey: true });
    key(f, "keydown", "ArrowUp", { shiftKey: true, repeat: true });
    key(f, "keyup", "ArrowUp", { shiftKey: true });
    expect(moves(f)).toEqual([{ type: "move", x: 0, z: 0 }]);
  });
});

describe("bindInput · aparelho com mouse e toque: o dedo sai do \"pausado\" (I2)", () => {
  const touch = { pointerType: "touch", pointerId: 7, isPrimary: true, clientX: 40, clientY: 40 };
  const paused = () => {
    let taps = 0;
    let holds = 0;
    const g = setup(false, { onTap: () => void (taps += 1), onHoldStart: () => ((holds += 1), false) });
    pointer(g, "pointerdown");
    pointer(g, "pointerup");
    g.doc.exitPointerLock(); // Esc do navegador
    expect(g.paused.at(-1)).toBe(true);
    return { g, taps: () => taps, holds: () => holds };
  };

  it("tocar no palco limpa a pausa sem pedir pointer lock, e esse toque não age nem anda; o seguinte vale", () => {
    const { g, taps, holds } = paused();
    const requests = g.requestLock.mock.calls.length;
    const actions = g.actions.length;
    pointer(g, "pointerdown", touch);
    expect(g.paused.at(-1)).toBe(false);
    pointer(g, "pointermove", { ...touch, clientX: 90 });
    pointer(g, "pointerup", { ...touch, clientX: 90 });
    expect(g.requestLock.mock.calls.length).toBe(requests);
    expect(g.actions.length).toBe(actions);
    expect([taps(), holds()]).toEqual([0, 0]);
    pointer(g, "pointerdown", touch);
    pointer(g, "pointerup", touch);
    expect([taps(), holds()]).toEqual([1, 1]);
  });

  it("com um painel no topo o toque limpa a pausa e segue valendo para o painel", () => {
    const { g } = paused();
    g.setMode("examine");
    pointer(g, "pointerdown", touch);
    expect(g.paused.at(-1)).toBe(false);
    pointer(g, "pointermove", { ...touch, clientX: 90 });
    expect(g.actions.at(-1)).toMatchObject({ type: "rotate" });
  });

  it("o mouse continua igual: o clique pede o travamento, e é o travamento que limpa a pausa", () => {
    const { g } = paused();
    g.nextLock = "silent";
    pointer(g, "pointerdown");
    expect(g.paused.at(-1)).toBe(true);
    g.grantLock();
    expect(g.paused.at(-1)).toBe(false);
  });
});

describe("bindInput · mecânicas por sala (V0.3.6a, R25)", () => {
  const press = (f: Fake) =>
    ["KeyC", "KeyZ", "KeyX", "KeyF"].map((code) => {
      const down = key(f, "keydown", code);
      key(f, "keyup", code);
      return down.defaultPrevented;
    });

  it("C, Z, X e F na Antessala não geram ação", () => {
    // a Antessala não declara `moves` (ver o teste da camada); sem a opção vale o mesmo: tudo desligado
    for (const extra of [{ moves: () => undefined }, { moves: () => ({}) }]) {
      const f = setup(false, extra);
      expect(press(f)).toEqual([false, false, false, false]);
      expect(f.actions).toEqual([]);
    }
  });

  it("cada camada liga só o que usa", () => {
    const f = setup(false, { moves: () => ({ flash: true }) });
    press(f);
    expect(f.actions).toEqual([{ type: "flash" }]);
    const g = setup(false, { moves: () => ({ crouch: true, peek: true }) });
    press(g);
    expect(g.actions.map((a) => a.type)).toEqual(["crouch", "crouch", "peek", "peek", "peek", "peek"]);
  });
});

describe("bindInput · modo pelo último ponteiro (V0.3.6a, R26)", () => {
  it("mouse em aparelho de toque trava; dedo em notebook toca", () => {
    const seen: boolean[] = [];
    const ipad = setup(true, { onPointerLabels: (c) => seen.push(c) });
    pointer(ipad, "pointerdown");
    expect(ipad.requestLock).toHaveBeenCalledTimes(1);

    let holds = 0;
    const note = setup(false, { onHoldStart: () => ((holds += 1), false) });
    pointer(note, "pointerdown", { pointerType: "touch", clientX: 5, clientY: 5 });
    pointer(note, "pointerup", { pointerType: "touch", clientX: 5, clientY: 5 });
    expect([holds, note.taps]).toEqual([1, 1]);
    expect(note.requestLock).not.toHaveBeenCalled();
  });

  it("os rótulos trocam 300 ms depois; o pointerdown fora do palco também conta", () => {
    vi.useFakeTimers();
    try {
      const seen: boolean[] = [];
      const f = setup(false, { onPointerLabels: (c) => seen.push(c) });
      f.win.dispatchEvent(Object.assign(new Event("pointerdown"), { pointerType: "touch" }));
      vi.advanceTimersByTime(299);
      expect(seen).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(seen).toEqual([true]);
      f.binding();
    } finally {
      vi.useRealTimers();
    }
  });

  it("o dedo com o mouse travado solta o mouse sem virar \"pausado\"", () => {
    const f = setup();
    pointer(f, "pointerdown");
    expect(f.doc.pointerLockElement).toBe(f.target);
    pointer(f, "pointerdown", { pointerType: "touch" });
    expect(f.doc.pointerLockElement).toBeNull();
    expect(f.paused).not.toContain(true);
  });
});

describe("bindInput · predefinição \"setas, uma mão\" (V0.3.6a)", () => {
  const arrows = () => setup(false, { preset: () => "arrows" });

  it("predefinição 'setas, uma mão': ↑ anda, Enter age, ] abre o celular", () => {
    const f = arrows();
    key(f, "keydown", "ArrowUp");
    key(f, "keyup", "ArrowUp");
    key(f, "keydown", "Enter");
    key(f, "keyup", "Enter");
    key(f, "keydown", "BracketRight");
    key(f, "keydown", "BracketLeft");
    expect(f.actions).toEqual([
      { type: "move", x: 0, z: -1 },
      { type: "move", x: 0, z: 0 },
      { type: "interact", down: true },
      { type: "interact", down: false },
      { type: "phone" },
      { type: "places" },
    ]);
  });

  it("no padrão, [ e ] não fazem nada", () => {
    const f = setup();
    key(f, "keydown", "BracketRight");
    key(f, "keydown", "BracketLeft");
    expect(f.actions).toEqual([]);
  });

  it("Shift direito + ↑ anda apressado, sem virar olhar (e a ordem das teclas não importa)", () => {
    const f = arrows();
    key(f, "keydown", "ShiftRight", { shiftKey: true });
    key(f, "keydown", "ArrowUp", { shiftKey: true });
    expect(f.actions).toEqual([{ type: "run", on: true }, { type: "move", x: 0, z: -1 }]);
    key(f, "keyup", "ArrowUp", { shiftKey: true });
    key(f, "keyup", "ShiftRight");
    f.actions.length = 0;
    key(f, "keydown", "ArrowUp");
    key(f, "keydown", "ShiftRight", { shiftKey: true });
    expect(f.actions).toEqual([{ type: "move", x: 0, z: -1 }, { type: "run", on: true }]);
  });

  it("Shift direito segurado através de um painel continua apressando; perder o foco esquece", () => {
    const f = arrows();
    setupMenuOnPlaces(f);
    key(f, "keydown", "ShiftRight", { shiftKey: true });
    key(f, "keydown", "BracketLeft", { shiftKey: true });
    key(f, "keydown", "BracketLeft", { shiftKey: true });
    f.actions.length = 0;
    key(f, "keydown", "ArrowUp", { shiftKey: true });
    // (cópia: o `setupMenuOnPlaces` pendura um `push` próprio na lista)
    expect([...f.actions]).toEqual([{ type: "move", x: 0, z: -1 }]);
    key(f, "keyup", "ArrowUp", { shiftKey: true });
    f.win.dispatchEvent(new Event("blur"));
    f.actions.length = 0;
    // sem saber do direito, Shift + ↑ volta a olhar
    key(f, "keydown", "ArrowUp", { shiftKey: true });
    expect(f.actions.filter((a) => a.type === "move")).toEqual([]);
  });

  it("o Shift esquerdo segue olhando na predefinição; no padrão, o direito também olha", () => {
    for (const [f, code] of [[arrows(), "ShiftLeft"], [setup(), "ShiftRight"]] as const) {
      key(f, "keydown", code, { shiftKey: true });
      key(f, "keydown", "ArrowUp", { shiftKey: true });
      expect(f.actions.filter((a) => a.type === "move"), code).toEqual([]);
    }
  });
});

describe("bindInput · Shift que vira olhar não é corrida (V0.3.6b, I1)", () => {
  const shift = { shiftKey: true };

  it.each(["ArrowUp", "ArrowDown"])("padrão: Shift + %s avisa para desfazer a alternância", (code) => {
    const f = setup();
    key(f, "keydown", "ShiftLeft", shift);
    key(f, "keydown", code, shift);
    expect(f.actions).toContainEqual({ type: "run", on: false, undo: true });
  });

  it("Shift sozinho, junto de andar, ou com Home (que olha sem ele) não desfaz nada", () => {
    const f = setup();
    key(f, "keydown", "ShiftLeft", shift);
    key(f, "keydown", "KeyW", shift);
    key(f, "keydown", "Home", shift);
    expect(f.actions).toEqual([{ type: "run", on: true }, { type: "move", x: 0, z: -1 }]);
  });

  it("setas, uma mão: o Shift esquerdo (o de olhar) vai marcado; o direito não", () => {
    const f = setup(false, { preset: () => "arrows" });
    key(f, "keydown", "ShiftLeft", shift);
    key(f, "keyup", "ShiftLeft");
    key(f, "keydown", "ShiftRight", shift);
    expect(f.actions).toEqual([{ type: "run", on: true, look: true }, { type: "run", on: false }, { type: "run", on: true }]);
  });
});
