import { describe, expect, it } from "vitest";
import { createPanels } from "../runtime/panels";
import { createSaveStore } from "../save/store";
import { createPanelStack, createSwipeDown, MAX_PANELS, openPanel, SWIPE } from "./panelStack";

describe("pilha de painéis", () => {
  it("vazia é andar", () => {
    const s = createPanelStack();
    expect(s.mode()).toBe("walk");
    expect(s.size()).toBe(0);
    expect(s.top()).toBeUndefined();
    expect(s.pop()).toBeUndefined();
  });

  it("empilhar muda o modo para o do topo", () => {
    const s = createPanelStack();
    s.push({ mode: "phone" });
    expect(s.mode()).toBe("phone");
    s.push({ mode: "examine", id: "bilhete" });
    expect(s.mode()).toBe("examine");
    expect(s.top()).toEqual({ mode: "examine", id: "bilhete" });
  });

  it("fechar um documento aberto pelo celular volta ao celular, e depois ao jogo", () => {
    const s = createPanelStack();
    s.push({ mode: "phone" });
    s.push({ mode: "read", id: "carta" });
    expect(s.pop()).toEqual({ mode: "read", id: "carta" });
    expect(s.mode()).toBe("phone");
    expect(s.pop()).toEqual({ mode: "phone" });
    expect(s.mode()).toBe("walk");
  });

  it("clear esvazia tudo de uma vez", () => {
    const s = createPanelStack();
    s.push({ mode: "phone" });
    s.push({ mode: "read" });
    s.clear();
    expect(s.size()).toBe(0);
    expect(s.mode()).toBe("walk");
  });

  it("has diz se há um painel daquele modo em qualquer posição", () => {
    const s = createPanelStack();
    s.push({ mode: "phone" });
    s.push({ mode: "examine" });
    expect(s.has("phone")).toBe(true);
    expect(s.has("read")).toBe(false);
  });

  it("o painel devolvido é uma cópia: mexer nele não mexe na pilha", () => {
    const s = createPanelStack();
    s.push({ mode: "examine", id: "a" });
    const top = s.top();
    if (top) top.id = "outro";
    expect(s.top()?.id).toBe("a");
  });
});

describe("openPanel: abrir com desfazer", () => {
  it("empilha, sincroniza e só então constrói (a ordem é parte do contrato)", () => {
    const s = createPanelStack();
    const calls: string[] = [];
    openPanel(s, { mode: "examine", id: "x" }, () => calls.push(`sync:${s.size()}`), () => calls.push(`build:${s.size()}`));
    expect(calls).toEqual(["sync:1", "build:1"]);
    expect(s.top()).toEqual({ mode: "examine", id: "x" });
  });

  it("se construir lançar, desempilha, sincroniza de novo e relança (nada de painel fantasma)", () => {
    const s = createPanelStack();
    s.push({ mode: "phone" });
    const sizes: number[] = [];
    const boom = new Error("falhou");
    expect(() =>
      openPanel(s, { mode: "examine" }, () => sizes.push(s.size()), () => {
        throw boom;
      }),
    ).toThrow(boom);
    expect(s.mode()).toBe("phone");
    expect(s.size()).toBe(1);
    expect(sizes).toEqual([2, 1]);
  });

  it("falha com a pilha vazia volta a andar", () => {
    const s = createPanelStack();
    expect(() =>
      openPanel(s, { mode: "examine" }, () => {}, () => {
        throw new Error("x");
      }),
    ).toThrow("x");
    expect(s.mode()).toBe("walk");
  });
});

describe("pilha: no máximo dois níveis (R16)", () => {
  it("o 3º painel não entra: push recusa, openPanel não constrói e nada sincroniza", () => {
    const s = createPanelStack();
    expect(MAX_PANELS).toBe(2);
    expect(s.push({ mode: "phone" })).toBe(true);
    expect(s.push({ mode: "read" })).toBe(true);
    expect(s.push({ mode: "examine" })).toBe(false);
    const calls: string[] = [];
    expect(openPanel(s, { mode: "examine" }, () => calls.push("sync"), () => calls.push("build"))).toBe(false);
    expect(calls).toEqual([]);
    expect(s.size()).toBe(2);
    expect(s.mode()).toBe("read");
  });
});

describe("arrastar para baixo fecha (R15)", () => {
  const gesture = (from: [number, number], to: [number, number], panelTop = 0) => {
    const swipe = createSwipeDown();
    swipe.start(from[0], from[1], panelTop);
    return swipe.end(to[0], to[1]);
  };

  it("vale a partir de 80 px, do topo do painel e mais para baixo que para o lado", () => {
    expect(SWIPE.closePx).toBe(80);
    expect(gesture([100, 20], [100, 100])).toBe(true);
    expect(gesture([100, 20], [100, 99])).toBe(false);
    expect(gesture([100, 420], [100, 520], 400)).toBe(true);
    expect(gesture([100, 400 + SWIPE.topPx + 1], [100, 700], 400)).toBe(false);
    expect(gesture([100, 20], [260, 110])).toBe(false);
    expect(gesture([100, 200], [100, 20])).toBe(false);
  });

  it("cancelado (2º dedo, gesto engolido) não fecha, e cada fim consome o gesto", () => {
    const swipe = createSwipeDown();
    swipe.start(0, 0, 0);
    swipe.cancel();
    expect(swipe.end(0, 200)).toBe(false);
    swipe.start(0, 0, 0);
    expect(swipe.end(0, 200)).toBe(true);
    expect(swipe.end(0, 200)).toBe(false);
  });

  it("swipe 80 px fecha exame, leitor, celular e foco", () => {
    const map = new Map<string, string>();
    const save = createSaveStore(
      { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k), key: () => null, length: 0 },
      () => 0,
    );
    const nothing = () => {};
    const panels = createPanels({
      ui: { places: nothing, examine: nothing, focus: nothing, reader: nothing },
      save,
      player: () => null,
      interaction: () => null,
      examine: () => ({ open: nothing, close: nothing }) as never,
      focus: () => ({ open: nothing, close: nothing }) as never,
      input: () => null,
      layer: () => null,
    });
    const swipeDown = (close: () => void) => {
      const swipe = createSwipeDown();
      swipe.start(50, 10, 0);
      if (swipe.end(50, 10 + SWIPE.closePx)) close();
    };
    const cases: [() => void, () => void][] = [
      [() => panels.openExamine({ root: {} as never, distance: 0.3, title: "caderno", text: "x" }), panels.closeExamine],
      [() => panels.openReader({ id: "bilhete", title: "bilhete", text: "x" }), () => void panels.closeReader()],
      [() => openPanel(panels.stack, { mode: "phone" }, panels.sync, nothing), () => void panels.stack.pop()],
      [() => panels.openFocus({ id: "cadeado" } as never), panels.closeFocus],
    ];
    for (const [open, close] of cases) {
      open();
      expect(panels.stack.size()).toBe(1);
      swipeDown(close);
      expect(panels.mode()).toBe("walk");
    }
  });
});
