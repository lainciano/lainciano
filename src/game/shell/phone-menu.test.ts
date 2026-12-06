import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../save/schema";
import { cycleSetting, openPhone, phoneReducer, phoneRows, withData, type PhoneData, type PhoneState } from "./phone-menu";

const DATA: PhoneData = {
  messages: [{ id: "boas-vindas", from: "rede", at: "16:44", text: "bem-vindo à rede.", read: false }],
  items: [{ id: "chave", name: "chave pequena", desc: "cabe num relógio." }],
  docs: [{ id: "bilhete", title: "bilhete" }],
  places: [
    { id: "entrada", name: "entrada", here: true },
    { id: "mesa", name: "mesa", here: false },
  ],
  hasMap: false,
  settings: DEFAULT_SETTINGS,
};

const run = (s: PhoneState, ...types: ("up" | "down" | "ok" | "back")[]) => types.reduce((st, type) => phoneReducer(st, { type }), s);
const rowIds = (s: PhoneState) => phoneRows(s).map((r) => r.id);

describe("celular · menu", () => {
  it("abre no menu, no primeiro item, sem efeito", () => {
    const s = openPhone(DATA);
    expect(s).toMatchObject({ screen: "menu", index: 0, detail: null, closed: false, effect: null });
    expect(rowIds(s)).toEqual(["mensagens", "itens", "mapa", "arquivo", "ajustes"]);
  });

  it("down no último item volta ao primeiro; up no primeiro vai ao último", () => {
    const s = openPhone(DATA);
    expect(run(s, "down", "down", "down", "down").index).toBe(4);
    expect(run(s, "down", "down", "down", "down", "down").index).toBe(0);
    expect(run(s, "up").index).toBe(4);
  });

  it("back em itens volta a menu (com o item de onde veio marcado); back em menu fecha (closed: true)", () => {
    const itens = run(openPhone(DATA), "down", "ok");
    expect(itens.screen).toBe("itens");
    const back = run(itens, "back");
    expect(back).toMatchObject({ screen: "menu", index: 1, closed: false });
    expect(run(back, "back").closed).toBe(true);
  });

  it("mapa desabilitado quando o save não tem o item mapa: ok não entra; com o mapa, entra", () => {
    const s = run(openPhone(DATA), "down", "down");
    expect(phoneRows(s)[2]).toMatchObject({ id: "mapa", disabled: true });
    expect(run(s, "ok").screen).toBe("menu");
    const withMap = run(openPhone({ ...DATA, hasMap: true }), "down", "down");
    expect(phoneRows(withMap)[2]).not.toHaveProperty("disabled");
    expect(run(withMap, "ok").screen).toBe("mapa");
  });

  it("select(i) marca a linha e age como ok (clique ou toque)", () => {
    const s = phoneReducer(openPhone(DATA), { type: "select", index: 3 });
    expect(s).toMatchObject({ screen: "arquivo", index: 0 });
    // fora da lista: nada
    expect(phoneReducer(openPhone(DATA), { type: "select", index: 9 })).toMatchObject({ screen: "menu", index: 0 });
  });

  it("o efeito vale só para o passo que o criou", () => {
    const s = run(openPhone(DATA), "down", "down", "down", "ok", "ok");
    expect(s.effect).toEqual({ kind: "read", doc: "bilhete" });
    expect(run(s, "down").effect).toBeNull();
  });
});

describe("celular · telas", () => {
  it("mensagens: ok abre a mensagem (efeito de lida), back volta à lista no mesmo item", () => {
    const list = run(openPhone(DATA), "ok");
    expect(list.screen).toBe("mensagens");
    expect(rowIds(list)).toEqual(["msg:boas-vindas"]);
    const open = run(list, "ok");
    expect(open).toMatchObject({ screen: "mensagens", detail: "boas-vindas", effect: { kind: "readMessage", id: "boas-vindas" } });
    expect(phoneRows(open)).toEqual([]);
    expect(run(open, "back")).toMatchObject({ screen: "mensagens", detail: null, index: 0 });
  });

  it("itens: ok mostra o item (detalhe); listas vazias não quebram (sem linhas, up/down/ok sem efeito)", () => {
    const item = run(openPhone(DATA), "down", "ok", "ok");
    expect(item).toMatchObject({ screen: "itens", detail: "chave" });
    const empty = run(openPhone({ ...DATA, items: [] }), "down", "ok");
    expect(phoneRows(empty)).toEqual([]);
    expect(run(empty, "down", "up", "ok")).toMatchObject({ screen: "itens", index: 0, detail: null, effect: null });
  });

  it("arquivo: ok num documento pede a leitura e o celular continua aberto na mesma tela e item", () => {
    const s = run(openPhone({ ...DATA, docs: [...DATA.docs, { id: "carta", title: "carta" }] }), "down", "down", "down", "ok", "down", "ok");
    expect(s).toMatchObject({ screen: "arquivo", index: 1, closed: false, effect: { kind: "read", doc: "carta" } });
  });

  it("mapa: ok num lugar leva até ele e fecha; o lugar de agora não está na lista", () => {
    const s = run(openPhone({ ...DATA, hasMap: true }), "down", "down", "ok");
    expect(rowIds(s)).toEqual(["place:mesa"]);
    expect(run(s, "ok")).toMatchObject({ closed: true, effect: { kind: "goTo", place: "mesa" } });
  });
});

describe("celular · ajustes", () => {
  const ajustes = () => run(openPhone(DATA), "up", "ok");

  it("lista os ajustes e o sair do jogo", () => {
    expect(rowIds(ajustes())).toEqual(["volume", "fov", "quality", "motion", "bob", "inertia", "sensitivity", "touchSensitivity", "invertY", "holdMode", "sprintMode", "keyPreset", "bigReticle", "scares", "subtitles", "restore", "reading", "exit"]);
  });

  it("ok gira o valor e devolve os ajustes inteiros (save.patch com o valor completo); o celular segue no mesmo item", () => {
    const s = run(ajustes(), "down", "ok");
    expect(s.effect).toEqual({ kind: "settings", settings: { ...DEFAULT_SETTINGS, fov: 67.7 } });
    expect(s.index).toBe(1);
    expect(s.data.settings.fov).toBe(67.7);
    expect(phoneRows(s)[1]).toMatchObject({ value: 67.7 });
  });

  it("FOV gira pelos degraus horizontais (guardando o vertical) e dá a volta; qualidade passa por auto, alto, medio, baixo", () => {
    const fovs: number[] = [];
    let st = DEFAULT_SETTINGS;
    for (let i = 0; i < 6; i++) fovs.push((st = cycleSetting(st, "fov")).fov);
    // 100 · 105 · 80 · 90 · 95 · 100
    expect(fovs).toEqual([67.7, 72.5, 50.5, 58.7, 63.1, 67.7]);
    const q: unknown[] = [];
    st = DEFAULT_SETTINGS;
    for (let i = 0; i < 4; i++) q.push((st = cycleSetting(st, "quality")).quality);
    expect(q).toEqual(["alto", "medio", "baixo", "auto"]);
    // vertical de save antigo (62 v = 94 h; 80 v passa do teto): vai ao próximo degrau, ou dá a volta
    expect(cycleSetting({ ...DEFAULT_SETTINGS, fov: 62 }, "fov").fov).toBe(63.1);
    expect(cycleSetting({ ...DEFAULT_SETTINGS, fov: 80 }, "fov").fov).toBe(50.5);
  });

  it("booleanos alternam; volume e sensibilidade giram em degraus", () => {
    expect(cycleSetting(DEFAULT_SETTINGS, "bob").bob).toBe(false);
    expect(cycleSetting(DEFAULT_SETTINGS, "subtitles").subtitles).toBe(false);
    expect(cycleSetting(DEFAULT_SETTINGS, "scares").scares).toBe(false);
    expect(cycleSetting(DEFAULT_SETTINGS, "volume").volume).toBe(0);
    expect(cycleSetting({ ...DEFAULT_SETTINGS, volume: 0 }, "volume").volume).toBe(0.1);
    expect(cycleSetting(DEFAULT_SETTINGS, "sensitivity").sensitivity).toBe(1.1);
  });

  it("sair do jogo: efeito de saída e o celular fecha", () => {
    const s = run(ajustes(), "up", "ok");
    expect(s).toMatchObject({ closed: true, effect: { kind: "exit" } });
  });
});

describe("celular · dados novos com o celular aberto", () => {
  it("withData troca os dados e mantém tela e item (o índice cabe na lista nova)", () => {
    const s = run(openPhone({ ...DATA, docs: [{ id: "a", title: "a" }, { id: "b", title: "b" }] }), "down", "down", "down", "ok", "down");
    const fewer = withData(s, { ...DATA, docs: [{ id: "a", title: "a" }] });
    expect(fewer).toMatchObject({ screen: "arquivo", index: 0 });
    // o detalhe que sumiu (mensagem apagada) volta à lista
    const msg = run(openPhone(DATA), "ok", "ok");
    expect(withData(msg, { ...DATA, messages: [] })).toMatchObject({ screen: "mensagens", detail: null });
  });
});

describe("celular · sensibilidade volta e avança (V0.3.2, R6)", () => {
  const onSensitivity = (sensitivity = 1) => {
    let s = run(openPhone({ ...DATA, settings: { ...DEFAULT_SETTINGS, sensitivity } }), "up", "ok");
    s = { ...s, index: phoneRows(s).findIndex((r) => r.id === "sensitivity") };
    expect(phoneRows(s)[s.index]).toMatchObject({ id: "sensitivity" });
    return s;
  };

  it("sensibilidade: 1,0 → 0,9 → 1,0 (volta e avança)", () => {
    const down = phoneReducer(onSensitivity(), { type: "left" });
    expect(down.effect).toMatchObject({ kind: "settings", settings: { sensitivity: 0.9 } });
    expect(phoneRows(down)[down.index]).toMatchObject({ id: "sensitivity", value: 0.9 });
    expect(phoneReducer(down, { type: "right" }).data.settings.sensitivity).toBe(1);
  });

  it("degraus de 0,1 entre 0,3 e 3,0: nas pontas ← e → param; ok avança e dá a volta", () => {
    let st = { ...DEFAULT_SETTINGS, sensitivity: 3 };
    const seen = [(st = cycleSetting(st, "sensitivity")).sensitivity];
    for (let i = 0; i < 27; i++) seen.push((st = cycleSetting(st, "sensitivity")).sensitivity);
    expect(seen).toEqual(Array.from({ length: 28 }, (_, i) => (i + 3) / 10));
    expect(phoneReducer(onSensitivity(3), { type: "right" }).data.settings.sensitivity).toBe(3);
    expect(phoneReducer(onSensitivity(0.3), { type: "left" }).data.settings.sensitivity).toBe(0.3);
    // valor de um save antigo fora da grade
    expect(phoneReducer(onSensitivity(1.25), { type: "left" }).data.settings.sensitivity).toBe(1.2);
    expect(phoneReducer(onSensitivity(1.25), { type: "right" }).data.settings.sensitivity).toBe(1.3);
  });

  it("fora dos ajustes, ← e → andam na lista como antes", () => {
    expect(phoneReducer(openPhone(DATA), { type: "right" }).index).toBe(1);
    expect(phoneReducer(openPhone(DATA), { type: "left" }).index).toBe(4);
  });
});

describe("celular · ajustes que voltam (V0.3.6b, controles §5.4)", () => {
  const on = (id: string, settings = DEFAULT_SETTINGS) => {
    const s = run(openPhone({ ...DATA, settings }), "up", "ok");
    const index = phoneRows(s).findIndex((r) => r.id === id);
    expect(index, id).toBeGreaterThanOrEqual(0);
    return { ...s, index };
  };
  const turn = (id: string, type: "left" | "right", settings = DEFAULT_SETTINGS) => phoneReducer(on(id, settings), { type }).data.settings;

  it("ajustes giram para os dois lados; restaurar devolve os padrões do schema", () => {
    expect(turn("volume", "left").volume).toBe(0.9);
    expect(turn("volume", "right", { ...DEFAULT_SETTINGS, volume: 0.5 }).volume).toBe(0.6);
    expect(turn("fov", "left").fov).toBe(58.7);
    expect(turn("fov", "right").fov).toBe(67.7);
    expect(turn("quality", "left").quality).toBe("baixo");
    expect(turn("quality", "right").quality).toBe("alto");
    expect(turn("motion", "right").motion).toBe("full");
    expect(turn("motion", "left").motion).toBe("reduced");
    expect(turn("touchSensitivity", "left").touchSensitivity).toBe(0.9);
    expect(turn("touchSensitivity", "right").touchSensitivity).toBe(1.1);
    for (const type of ["left", "right"] as const) {
      expect(turn("bob", type).bob).toBe(false);
      expect(turn("inertia", type).inertia).toBe(false);
      expect(turn("invertY", type).invertY).toBe(true);
      expect(turn("scares", type).scares).toBe(false);
      expect(turn("bigReticle", type).bigReticle).toBe(true);
      expect(turn("bigReticle", type, { ...DEFAULT_SETTINGS, bigReticle: true }).bigReticle).toBe(false);
      expect(turn("holdMode", type).holdMode).toBe("toggle");
      expect(turn("sprintMode", type).sprintMode).toBe("toggle");
      expect(turn("keyPreset", type).keyPreset).toBe("arrows");
    }
    // restaurar: tudo volta ao padrão, inclusive o que não tem linha
    const changed = { ...DEFAULT_SETTINGS, fov: 50.5, volume: 0.2, motion: "reduced" as const, invertY: true, holdMode: "toggle" as const, keyPreset: "arrows" as const, bigReticle: true };
    const s = phoneReducer(on("restore", changed), { type: "ok" });
    expect(s.effect).toEqual({ kind: "settings", settings: DEFAULT_SETTINGS });
    expect(s.data.settings.bigReticle).toBe(false);
    expect(s.closed).toBe(false);
    expect(DEFAULT_SETTINGS).toMatchObject({ motion: "system", inertia: true, invertY: false, sprintMode: "hold" });
  });

  it("faixas param nas pontas (volume, campo de visão, sensibilidade do toque); ok dá a volta", () => {
    expect(turn("volume", "right").volume).toBe(1);
    expect(turn("volume", "left", { ...DEFAULT_SETTINGS, volume: 0 }).volume).toBe(0);
    expect(turn("fov", "right", { ...DEFAULT_SETTINGS, fov: 72.5 }).fov).toBe(72.5);
    expect(turn("fov", "left", { ...DEFAULT_SETTINGS, fov: 50.5 }).fov).toBe(50.5);
    expect(turn("touchSensitivity", "left", { ...DEFAULT_SETTINGS, touchSensitivity: 0.5 }).touchSensitivity).toBe(0.5);
    expect(turn("touchSensitivity", "right", { ...DEFAULT_SETTINGS, touchSensitivity: 2 }).touchSensitivity).toBe(2);
    expect(cycleSetting({ ...DEFAULT_SETTINGS, touchSensitivity: 2 }, "touchSensitivity").touchSensitivity).toBe(0.5);
  });

  it("nas linhas de ação (restaurar, modo leitura, sair) ← e → andam na lista", () => {
    const s = on("reading");
    expect(phoneReducer(s, { type: "right" }).index).toBe(s.index + 1);
    expect(phoneReducer(s, { type: "left" }).index).toBe(s.index - 1);
  });

  it("modo leitura: efeito próprio e o celular fecha", () => {
    expect(phoneReducer(on("reading"), { type: "ok" })).toMatchObject({ closed: true, effect: { kind: "reading" } });
  });
});
