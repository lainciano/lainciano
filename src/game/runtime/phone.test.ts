import { describe, expect, it, vi } from "vitest";
import type { Doc, LayerInstance } from "../layers/types";
import { DEFAULT_SETTINGS, type Settings } from "../save/schema";
import { createSaveStore } from "../save/store";
import { createPanels } from "./panels";
import { ITEM_NAMES } from "../shell/strings";
import { phoneRows } from "../shell/phone-menu";
import { createPhoneFlow, phoneData, readFlag, type PhoneView } from "./phone";

const BILHETE: Doc = { id: "bilhete", title: "bilhete", text: "x" };

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

function setup(o: { flags?: Record<string, boolean>; items?: string[] } = {}) {
  const save = createSaveStore(memory(), () => 0);
  save.patch({ flags: o.flags ?? {}, items: o.items ?? [] });
  const place = (id: string) => ({ id, x: 0, z: 0, face: { x: 0, z: -1 }, pitch: 0, name: id });
  const layer = {
    places: { places: { entrada: place("entrada"), mesa: place("mesa") }, edges: {} },
    catalog: { docs: [BILHETE] },
  } as unknown as LayerInstance;
  const player = { place: "entrada", goTo: vi.fn((place: string) => Promise.resolve(place !== "")), apply: vi.fn(), setPanel: vi.fn() };
  const views: (PhoneView | null)[] = [];
  const readerViews: unknown[] = [];
  const ui = {
    phone: (v: PhoneView | null) => views.push(v),
    settings: vi.fn(),
    exit: vi.fn(),
    reading: vi.fn(),
    places: vi.fn(),
    examine: vi.fn(),
    focus: vi.fn(),
    reader: (v: unknown) => readerViews.push(v),
  };
  const panels = createPanels({
    ui,
    save,
    player: () => player as never,
    interaction: () => null,
    examine: () => null,
    input: () => null,
    layer: () => layer,
  });
  const applySettings = vi.fn((s: Settings) => s);
  const flow = createPhoneFlow({
    panels,
    ui,
    save,
    player: () => player,
    input: () => ({ panelOpened: vi.fn() }),
    layer: () => layer,
    applySettings,
  });
  return { save, flow, panels, player, ui, views, readerViews, applySettings, layer };
}

const ajustes = (f: ReturnType<typeof setup>["flow"]) => {
  f.nav({ type: "up" });
  f.nav({ type: "ok" });
};

describe("menu de pausa na sessão (runtime/phone.ts)", () => {
  it("open empilha `phone` e mostra o menu já à vista; recusa com outro painel na pilha", () => {
    const s = setup();
    expect(s.flow.open()).toBe(true);
    expect(s.panels.stack.mode()).toBe("phone");
    expect(s.views.at(-1)).toMatchObject({ state: { screen: "menu" }, lcd: true });
    s.flow.close();
    s.panels.openPlaces();
    expect(s.flow.open()).toBe(false);
    expect(s.panels.stack.size()).toBe(1);
  });

  it("ajuste: grava os ajustes INTEIROS no save, aplica e avisa a casca", () => {
    const s = setup();
    s.flow.open();
    ajustes(s.flow);
    s.flow.nav({ type: "down" });
    s.flow.nav({ type: "ok" });
    const expected = { ...DEFAULT_SETTINGS, fov: 67.7 };
    expect(s.save.get().settings).toEqual(expected);
    expect(s.applySettings).toHaveBeenLastCalledWith(expected);
    expect(s.ui.settings).toHaveBeenLastCalledWith(expected);
  });

  it("nav (setas/WASD) move a seleção e interact confirma, sem andar o jogador (V0.0.5)", () => {
    const s = setup();
    s.flow.open();
    s.flow.handle({ type: "nav", dx: 0, dy: -1 });
    expect(s.flow.state()?.index).toBe(1);
    s.flow.handle({ type: "nav", dx: 1, dy: 0 });
    expect(s.flow.state()?.index).toBe(2);
    s.flow.handle({ type: "nav", dx: 0, dy: 1 });
    s.flow.handle({ type: "nav", dx: -1, dy: 0 });
    expect(s.flow.state()?.index).toBe(0);
    s.flow.handle({ type: "interact", down: true });
    expect(s.flow.state()?.screen).toBe("mensagens");
    expect(s.player.apply).not.toHaveBeenCalled();
  });

  it("voltar no menu fecha na hora e diz se a pilha esvaziou", () => {
    const s = setup();
    s.flow.open();
    expect(s.flow.nav({ type: "back" })).toEqual({ closed: true, emptied: true });
    expect(s.panels.stack.size()).toBe(0);
    expect(s.views.at(-1)).toBeNull();
  });

  it("sem mensagens na 1A: a lista abre vazia e ok nela não faz nada (nenhuma flag sms:)", () => {
    const s = setup();
    s.flow.open();
    s.flow.nav({ type: "ok" });
    expect(s.flow.state()?.screen).toBe("mensagens");
    s.flow.nav({ type: "ok" });
    expect(s.flow.state()).toMatchObject({ screen: "mensagens", detail: null });
    expect(Object.keys(s.save.get().flags).filter((k) => k.startsWith("sms:"))).toEqual([]);
  });

  it("voltar + voltar em arquivo: o 2º fecha e diz que esvaziou", () => {
    const s = setup({ flags: { [readFlag("bilhete")]: true } });
    s.flow.open();
    for (const a of ["down", "down", "down", "ok"] as const) s.flow.nav({ type: a });
    expect(s.flow.state()?.screen).toBe("arquivo");
    expect(s.flow.nav({ type: "back" })).toEqual({ closed: false, emptied: false });
    expect(s.flow.nav({ type: "back" })).toEqual({ closed: true, emptied: true });
    expect(s.panels.stack.size()).toBe(0);
  });

  it("ir a um lugar: fecha primeiro, depois anda", () => {
    const s = setup({ items: ["mapa"] });
    s.flow.open();
    s.flow.nav({ type: "down" });
    s.flow.nav({ type: "down" });
    s.flow.nav({ type: "ok" });
    const order: string[] = [];
    s.player.goTo.mockImplementation((p: string) => {
      order.push(`goTo:${p}:${s.panels.stack.size()}`);
      return Promise.resolve(true);
    });
    expect(s.flow.nav({ type: "ok" })).toEqual({ closed: true, emptied: true });
    expect(order).toEqual(["goTo:mesa:0"]);
  });

  it("sair do jogo: fecha e chama exit", () => {
    const s = setup();
    s.flow.open();
    ajustes(s.flow);
    s.flow.nav({ type: "up" });
    s.flow.nav({ type: "ok" });
    expect(s.ui.exit).toHaveBeenCalledTimes(1);
    expect(s.panels.stack.size()).toBe(0);
  });

  it("documento do Arquivo abre o leitor por cima (returnTo phone); fora do catálogo, nada", () => {
    const s = setup({ flags: { [readFlag("bilhete")]: true, [readFlag("carta")]: true } });
    s.flow.open();
    s.flow.nav({ type: "down" });
    s.flow.nav({ type: "down" });
    s.flow.nav({ type: "down" });
    s.flow.nav({ type: "ok" });
    expect(s.flow.state()?.screen).toBe("arquivo");
    // só o bilhete está no catálogo (a carta lida de outra camada não aparece)
    expect(s.flow.state()?.data.docs.map((d) => d.id)).toEqual(["bilhete"]);
    s.flow.nav({ type: "ok" });
    expect(s.panels.stack.mode()).toBe("read");
    expect(s.panels.reader.view()).toMatchObject({ doc: { id: "bilhete" }, returnTo: "phone" });
    // fechar o leitor volta ao celular, mesma tela
    expect(s.panels.closeReader()).toMatchObject({ closed: true, emptied: false, back: "phone" });
    expect(s.flow.state()).toMatchObject({ screen: "arquivo", index: 0 });
  });

  it("Tab (ação phone) fecha de qualquer tela e a pilha esvazia (o adaptador trava de novo); soltar chega ao jogador", () => {
    const s = setup();
    s.flow.open();
    s.flow.nav({ type: "down" });
    s.flow.handle({ type: "move", x: 0, z: 0 });
    expect(s.player.apply).toHaveBeenCalledWith({ type: "move", x: 0, z: 0 });
    expect(s.flow.handle({ type: "phone" })).toEqual({ closed: true, emptied: true });
    expect(s.flow.state()).toBeNull();
    expect(s.views.at(-1)).toBeNull();
  });
});

describe("pilha celular → leitor (R16) e nomes dos itens", () => {
  it("pilha: celular → leitor → fechar volta ao celular com o mesmo documento em foco", () => {
    const s = setup({ flags: { [readFlag("bilhete")]: true } });
    s.flow.open();
    s.flow.nav({ type: "select", index: 3 });
    s.flow.nav({ type: "select", index: 0 });
    expect(s.panels.stack.size()).toBe(2);
    expect(s.panels.mode()).toBe("read");
    // o 3º nível não existe
    s.panels.openPlaces();
    expect(s.panels.stack.size()).toBe(2);
    expect(s.panels.closeReader()).toMatchObject({ closed: true, emptied: false, back: "phone" });
    expect(s.flow.state()).toMatchObject({ screen: "arquivo", index: 0 });
    expect(phoneRows(s.flow.state()!)[0]).toMatchObject({ id: "doc:bilhete" });
  });

  it("a lista de itens do celular nunca mostra o id cru", () => {
    const ids = ["cartao", "chave-corda", "mapa", "radio", "regador"];
    const s = setup({ items: ids });
    const items = phoneData(s.save.get(), null, null).items;
    expect(items.map((i) => i.id)).toEqual(ids);
    expect(items.map((i) => i.name)).toEqual(["cartão de reconhecimento", "chave de corda", "mapa", "rádio de bolso", "regador"]);
    expect(items.find((i) => i.id === "chave-corda")).toMatchObject({ name: "chave de corda", desc: expect.stringContaining("Latão") });
    // sem entrada no catálogo, vale o nome do jogo (ITEM_NAMES)
    for (const id of ids) expect(ITEM_NAMES[id], id).toBeTruthy();
  });
});
