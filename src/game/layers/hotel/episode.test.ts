import { describe, expect, it } from "vitest";
import { EP1_INITIAL, nextUnseen, readEp1, reduceEp1, type Ep1Action, type Ep1State } from "./episode";

const run = (actions: Ep1Action[], from: Ep1State = EP1_INITIAL) => {
  let s = from;
  const effects: ReturnType<typeof reduceEp1>["effects"] = [];
  for (const a of actions) {
    const r = reduceEp1(s, a);
    s = r.state;
    effects.push(...r.effects);
  }
  return { s, effects };
};

/** 0·4·4·4 a partir de 0000. */
const SET_0444: Ep1Action[] = [1, 2, 3].flatMap((i) => Array.from({ length: 4 }, () => ({ type: "wheel" as const, index: i, dir: 1 as const })));

describe("episódio 1 · o relógio (§5.2)", () => {
  it("as rodas giram dando a volta e só 0444 abre a gaveta", () => {
    let { s } = run([{ type: "wheel", index: 0, dir: -1 }]);
    expect(s.digits).toEqual([9, 0, 0, 0]);
    s = run([{ type: "open-drawer" }], EP1_INITIAL).s;
    expect(s.drawer).toBe(false);
    const ok = run([...SET_0444, { type: "open-drawer" }]);
    expect(ok.s.digits).toEqual([0, 4, 4, 4]);
    expect(ok.s.drawer).toBe(true);
    expect(ok.effects).toContainEqual({ type: "sfx", name: "cadeado-abre" });
  });

  it("chave do relógio → portinhola → chave 12: o relógio volta, com tique, luz, impressora e latido", () => {
    const blocked = run([{ type: "open-hatch" }, { type: "take-key12" }]);
    expect(blocked.s.hatch).toBe(false);
    expect(blocked.s.key12).toBe(false);
    expect(blocked.effects).toContainEqual({ type: "say", text: "A portinhola tem fechadura." });
    const { s, effects } = run([...SET_0444, { type: "open-drawer" }, { type: "take-clock-key" }, { type: "open-hatch" }, { type: "take-key12" }]);
    expect(s).toMatchObject({ clockKey: true, hatch: true, key12: true, clock: true });
    expect(effects).toEqual(
      expect.arrayContaining([
        { type: "item", add: "chave-relogio" },
        { type: "item", add: "chave-12" },
        { type: "clock", running: true },
        { type: "light", id: "balcao-pisca" },
        { type: "printer" },
        { type: "bark", moment: "relogio" },
        { type: "weather", to: "silencio" },
        { type: "weather", to: "chuva", in: 8 },
      ]),
    );
  });

  it("a ordem é livre (emenda 4): quem abre a gaveta antes de ver a reserva pega a chave do relógio do mesmo jeito", () => {
    const { s } = run([...SET_0444, { type: "open-drawer" }, { type: "take-clock-key" }]);
    expect(s.seen).not.toContain("reserva");
    expect(s.clockKey).toBe(true);
  });
});

describe("episódio 1 · a mestra (§5.3, emenda 1)", () => {
  const clockBack = [...SET_0444, { type: "open-drawer" }, { type: "take-clock-key" }, { type: "open-hatch" }, { type: "take-key12" }] as Ep1Action[];

  it("a chave 12 entra na porta norte e não gira; sem chave, trancada", () => {
    expect(run([{ type: "try-north" }]).effects).toContainEqual({ type: "say", text: "Trancada." });
    const r = run([...clockBack, { type: "try-north" }]);
    expect(r.effects).toContainEqual({ type: "say", text: "A chave entra e não gira." });
    expect(r.s.seen).toContain("chave12-nao-gira");
    expect(r.s.north).toBe(false);
  });

  it("a confiança sobe por degraus e o último só vem com o relógio andando e a chuva", () => {
    let { s } = run([{ type: "fill-mug" }, { type: "pour-bowl" }, { type: "dog", event: "drank" }, { type: "dog", event: "near" }, { type: "dog", event: "trust" }]);
    expect(s.bowl).toBe(true);
    expect(s.trust).toBe(2);
    s = run([...clockBack, { type: "rain" }, { type: "dog", event: "trust" }], s).s;
    expect(s.trust).toBe(3);
  });

  it("perto não pula degrau: 'near' sem ter bebido não conta", () => {
    expect(run([{ type: "dog", event: "near" }]).s.trust).toBe(0);
  });

  it("a mestra só sai com confiança; com ela a porta norte abre e o episódio fecha", () => {
    expect(run([{ type: "take-master" }]).s.master).toBe(false);
    const { s, effects } = run([
      ...clockBack,
      { type: "rain" },
      { type: "fill-mug" },
      { type: "pour-bowl" },
      { type: "dog", event: "drank" },
      { type: "dog", event: "near" },
      { type: "dog", event: "trust" },
      { type: "take-master" },
      { type: "try-north" },
    ]);
    expect(s).toMatchObject({ master: true, north: true, ended: true });
    expect(effects).toEqual(expect.arrayContaining([{ type: "door", id: "porta-norte" }, { type: "bark", moment: "porta" }, { type: "end" }]));
  });

  it("chuva: latido da chegada e o estado muda uma vez só", () => {
    const r = run([{ type: "rain" }, { type: "rain" }]);
    expect(r.s.rain).toBe(true);
    expect(r.effects.filter((e) => e.type === "bark")).toEqual([{ type: "bark", moment: "chuva" }]);
  });
});

describe("episódio 1 · café, cigarro, livro, fita", () => {
  it("o café anda em ordem; fora de ordem não faz nada", () => {
    expect(run([{ type: "coffee", step: "pour" }]).s.coffee).toBe("nada");
    const steps = ["kettle", "match", "stove", "sing", "grounds", "pour", "mug"] as const;
    const { s } = run([{ type: "take-lighter" }, ...steps.map((step): Ep1Action => ({ type: "coffee", step }))]);
    expect(s.coffee).toBe("caneca");
    expect(run([{ type: "coffee", step: "drink" }], s).s.coffee).toBe("bebido");
  });

  it("o fogareiro acende com o isqueiro: sem ele, a chaleira espera", () => {
    const sem = run([{ type: "coffee", step: "kettle" }, { type: "coffee", step: "match" }]);
    expect(sem.s.coffee).toBe("chaleira");
    expect(sem.effects).toContainEqual({ type: "say", text: "Precisa de fogo." });
    const com = run([{ type: "take-lighter" }, { type: "coffee", step: "kettle" }, { type: "coffee", step: "match" }]);
    expect(com.s.coffee).toBe("fosforo");
  });

  it("o último cigarro: o maço no casaco e o isqueiro na copa; acender pede os dois e não tem volta", () => {
    let { s } = run([{ type: "take-pack" }]);
    expect(s.pack).toBe("mao");
    const noFire = run([{ type: "light", where: "varanda" }], s);
    expect(noFire.s.pack).toBe("mao");
    expect(noFire.effects).toContainEqual({ type: "say", text: "Precisa de fogo." });
    const taken = run([{ type: "take-lighter" }], s);
    expect(taken.s.lighter).toBe(true);
    expect(taken.effects).toContainEqual({ type: "item", add: "isqueiro" });
    expect(run([{ type: "take-lighter" }], taken.s).effects).toEqual([]);
    s = taken.s;
    const lit = run([{ type: "light", where: "varanda" }], s);
    expect(lit.s.pack).toBe("aceso");
    expect(lit.effects).toContainEqual({ type: "cigarette", where: "varanda", rain: false, coffee: false, dog: false });
    expect(run([{ type: "light", where: "portaria" }], lit.s).s.pack).toBe("aceso");
    expect(run([{ type: "take-pack" }], lit.s).s.pack).toBe("aceso");
  });

  it("sem o maço na mão o isqueiro não acende nada", () => {
    expect(run([{ type: "take-lighter" }, { type: "light", where: "varanda" }]).s.pack).toBe("casaco");
  });

  it("o retrato se apaga e se refaz (o livro aceita assinar de novo)", () => {
    const { s } = run([{ type: "write-name", name: "Lain" }, { type: "draw-face" }, { type: "erase-face" }]);
    expect(s.face).toBe(false);
    expect(run([{ type: "write-name", name: "Lain C." }, { type: "draw-face" }], s).s).toMatchObject({ name: "Lain C.", face: true });
  });

  it("escrever o nome muda a reserva (Observador); o rosto fica marcado", () => {
    const { s, effects } = run([{ type: "write-name", name: "  Lain  " }, { type: "draw-face" }]);
    expect(s.name).toBe("Lain");
    expect(s.face).toBe(true);
    expect(effects).toContainEqual({ type: "screen", name: "Lain" });
    expect(run([{ type: "write-name", name: "   " }]).s.name).toBeNull();
  });

  it("a fita: três mensagens em ordem, depois o fim; voltar recomeça", () => {
    const r = run([{ type: "tape" }, { type: "tape" }, { type: "tape" }, { type: "tape" }]);
    expect(r.effects.filter((e) => e.type === "message").map((e) => (e as { id: string }).id)).toEqual(["m1", "m4", "m7"]);
    expect(r.effects.at(-1)).toEqual({ type: "say", text: "[a fita chia e para]" });
    expect(run([{ type: "rewind" }], r.s).s.tape).toBe(0);
  });
});

describe("episódio 1 · chamar (emenda 2)", () => {
  it("aponta o próximo fato não visto, na ordem do episódio", () => {
    expect(nextUnseen(EP1_INITIAL)).toBe("reserva");
    const s = run([{ type: "look", fact: "reserva" }, { type: "look", fact: "gancho12" }]).s;
    expect(nextUnseen(s)).toBe("relogio");
    const all = run(
      ["reserva", "gancho12", "relogio", "rondas", "gaveta", "chave12-nao-gira", "mestra", "tigela", "coleira"].map((fact) => ({ type: "look", fact }) as Ep1Action),
    ).s;
    expect(nextUnseen(all)).toBeNull();
  });
});

describe("noite 2 (Episódio 2, E3): a rotina", () => {
  it("começa com a chave do relógio no gancho dele, a gaveta já sem papel e o Vigia confiando (lembra)", () => {
    const s = readEp1(undefined, 2);
    expect(s).toMatchObject({ night: 2, clockKey: true, trust: 3, master: false, north: false, ended: false });
    expect(readEp1(undefined)).toMatchObject({ night: 1, clockKey: false, trust: 0 });
    // o que a noite já gravou vale por cima do começo
    expect(readEp1({ master: true }, 2)).toMatchObject({ night: 2, master: true, trust: 3 });
  });

  it("a mestra abre a porta norte sem fim de episódio (a noite segue para a ala)", () => {
    let s = readEp1(undefined, 2);
    s = reduceEp1(s, { type: "take-master" }).state;
    const r = reduceEp1(s, { type: "try-north" });
    expect(r.state).toMatchObject({ north: true, ended: false });
    expect(r.effects.some((e) => e.type === "end")).toBe(false);
    expect(r.effects).toContainEqual({ type: "door", id: "porta-norte" });
  });
});
