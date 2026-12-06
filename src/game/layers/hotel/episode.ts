import { FALAS, MENSAGENS } from "./texts";

/**
 * O Episódio 1 "A reserva" como redutor puro (spec §3–§8, emendas §14; espinha: sem represa). O estado mora em
 * `save.puzzles.ep1`; a camada traduz o que a pessoa faz (E num objeto, um segurar que completa, o cachorro que
 * bebe ou chega perto, a chuva que o relógio chama) em `Ep1Action`, aplica `reduceEp1` e executa os efeitos.
 * Nada aqui toca three, DOM ou relógio.
 *
 * Regras que não quebram: sem pistas (só "chamar", que aponta o próximo fato não visto); ordem livre (emenda 4);
 * a confiança completa só com o relógio andando e a chuva (emenda 1); acender o cigarro não tem volta (D11). O fogo
 * é o isqueiro (achado na copa; 06/12 trocou os fósforos): o fogareiro e o cigarro pedem ele.
 */

export type Coffee = "nada" | "chaleira" | "fosforo" | "fogo" | "cantou" | "po" | "coado" | "caneca" | "bebido";
const COFFEE_ORDER: readonly Coffee[] = ["nada", "chaleira", "fosforo", "fogo", "cantou", "po", "coado", "caneca", "bebido"];
const COFFEE_STEP = { kettle: "chaleira", match: "fosforo", stove: "fogo", sing: "cantou", grounds: "po", pour: "coado", mug: "caneca", drink: "bebido" } as const;
export type CoffeeStep = keyof typeof COFFEE_STEP;

export type Ep1State = {
  /** Fatos já vistos de perto (ids estáveis; "chamar" aponta o primeiro de `FACT_ORDER` que falta). */
  seen: string[];
  digits: [number, number, number, number];
  drawer: boolean;
  clockKey: boolean;
  hatch: boolean;
  key12: boolean;
  /** O relógio alto anda (tirada a chave 12 do pêndulo). */
  clock: boolean;
  rain: boolean;
  /** 0 longe · 1 bebeu · 2 chega a 1,5 m · 3 confia (senta ao alcance; a mestra pode sair). */
  trust: 0 | 1 | 2 | 3;
  /** Carregando água na caneca esmaltada (do filtro para a tigela). */
  water: boolean;
  bowl: boolean;
  master: boolean;
  north: boolean;
  ended: boolean;
  name: string | null;
  face: boolean;
  coffee: Coffee;
  pack: "casaco" | "mao" | "aceso";
  /** O isqueiro (na copa, no lugar dos fósforos): acende o fogareiro e o último cigarro. */
  lighter: boolean;
  /** Mensagens da fita já tocadas (0..3). */
  tape: number;
  /** A noite do ciclo (Episódio 2): da 2ª em diante a porta norte não fecha o episódio, leva à ala. */
  night: number;
};

export const EP1_INITIAL: Ep1State = {
  seen: [],
  digits: [0, 0, 0, 0],
  drawer: false,
  clockKey: false,
  hatch: false,
  key12: false,
  clock: false,
  rain: false,
  trust: 0,
  water: false,
  bowl: false,
  master: false,
  north: false,
  ended: false,
  name: null,
  face: false,
  coffee: "nada",
  pack: "casaco",
  lighter: false,
  tape: 0,
  night: 1,
};

/**
 * Como a noite começa (spec do Episódio 2 §3, Q1/Q2): da 2ª em diante a chave do relógio está no gancho dele (a gaveta
 * não importa mais) e o Vigia já confia (lembra de todas as noites): a mestra sai quando ela pede.
 */
export function nightStart(night: number): Ep1State {
  if (night < 2) return EP1_INITIAL;
  return { ...EP1_INITIAL, night, drawer: true, clockKey: true, trust: 3, seen: ["gaveta"] };
}

export const CODE = [0, 4, 4, 4] as const;

/** Ordem em que "chamar" aponta os fatos (do motivo à mestra). */
export const FACT_ORDER = ["reserva", "gancho12", "relogio", "rondas", "gaveta", "chave12-nao-gira", "mestra", "tigela", "coleira"] as const;

export type Ep1Action =
  | { type: "look"; fact: string }
  | { type: "wheel"; index: number; dir: 1 | -1 }
  | { type: "open-drawer" }
  | { type: "take-clock-key" }
  | { type: "open-hatch" }
  | { type: "take-key12" }
  | { type: "rain" }
  | { type: "try-north" }
  | { type: "fill-mug" }
  | { type: "pour-bowl" }
  | { type: "dog"; event: "drank" | "near" | "trust" }
  | { type: "take-master" }
  | { type: "write-name"; name: string }
  | { type: "draw-face" }
  | { type: "erase-face" }
  | { type: "coffee"; step: CoffeeStep }
  | { type: "take-pack" }
  | { type: "take-lighter" }
  | { type: "light"; where: "portaria" | "copa" | "varanda" }
  | { type: "tape" }
  | { type: "rewind" };

export type Ep1Effect =
  | { type: "say"; text: string }
  | { type: "sfx"; name: string }
  | { type: "item"; add?: string; remove?: string }
  | { type: "clock"; running: boolean }
  | { type: "light"; id: string }
  | { type: "printer" }
  | { type: "bark"; moment: "chuva" | "relogio" | "porta" }
  | { type: "weather"; to: "silencio" | "chuva"; in?: number }
  | { type: "door"; id: string }
  | { type: "screen"; name: string }
  | { type: "message"; id: string }
  | { type: "cigarette"; where: "portaria" | "copa" | "varanda"; rain: boolean; coffee: boolean; dog: boolean }
  | { type: "end" };

type R = { state: Ep1State; effects: Ep1Effect[] };
const same = (state: Ep1State): R => ({ state, effects: [] });
const see = (s: Ep1State, fact: string): Ep1State => (s.seen.includes(fact) ? s : { ...s, seen: [...s.seen, fact] });

export function reduceEp1(s: Ep1State, a: Ep1Action): R {
  switch (a.type) {
    case "look":
      return same(see(s, a.fact));
    case "wheel": {
      if (s.drawer || a.index < 0 || a.index > 3) return same(s);
      const digits = [...s.digits] as Ep1State["digits"];
      digits[a.index] = (digits[a.index] + a.dir + 10) % 10;
      return { state: { ...s, digits }, effects: [{ type: "sfx", name: "cadeado-roda" }] };
    }
    case "open-drawer": {
      if (s.drawer) return same(s);
      const ok = s.digits.every((d, i) => d === CODE[i]);
      if (!ok) return { state: see(s, "gaveta"), effects: [{ type: "say", text: FALAS.gavetaTrancada }, { type: "sfx", name: "cadeado-preso" }] };
      return { state: see({ ...s, drawer: true }, "gaveta"), effects: [{ type: "sfx", name: "cadeado-abre" }, { type: "sfx", name: "gaveta" }] };
    }
    case "take-clock-key":
      if (!s.drawer || s.clockKey) return same(s);
      return { state: { ...s, clockKey: true }, effects: [{ type: "item", add: "chave-relogio" }] };
    case "open-hatch":
      if (s.hatch) return same(s);
      if (!s.clockKey) return { state: see(s, "relogio"), effects: [{ type: "say", text: FALAS.portinholaTrancada }] };
      return { state: see({ ...s, hatch: true }, "relogio"), effects: [{ type: "item", remove: "chave-relogio" }, { type: "sfx", name: "portinhola" }] };
    case "take-key12":
      if (!s.hatch || s.key12) return same(s);
      return {
        state: { ...s, key12: true, clock: true },
        effects: [
          { type: "item", add: "chave-12" },
          { type: "clock", running: true },
          { type: "say", text: FALAS.tique },
          { type: "light", id: "balcao-pisca" },
          { type: "printer" },
          { type: "bark", moment: "relogio" },
          { type: "weather", to: "silencio" },
          { type: "weather", to: "chuva", in: 8 },
        ],
      };
    case "rain":
      if (s.rain) return same(s);
      return { state: { ...s, rain: true }, effects: [{ type: "bark", moment: "chuva" }, { type: "say", text: FALAS.chuva }] };
    case "try-north":
      if (s.north) return same(s);
      if (s.master && s.night >= 2) {
        return { state: { ...s, north: true }, effects: [{ type: "say", text: FALAS.mestraGira }, { type: "door", id: "porta-norte" }, { type: "bark", moment: "porta" }] };
      }
      if (s.master) {
        return {
          state: { ...s, north: true, ended: true },
          effects: [{ type: "say", text: FALAS.mestraGira }, { type: "door", id: "porta-norte" }, { type: "bark", moment: "porta" }, { type: "end" }],
        };
      }
      if (s.key12) return { state: see(s, "chave12-nao-gira"), effects: [{ type: "say", text: FALAS.chave12NaoGira }, { type: "sfx", name: "fechadura" }] };
      return { state: s, effects: [{ type: "say", text: FALAS.portaTrancada }, { type: "sfx", name: "fechadura" }] };
    case "fill-mug":
      return s.water ? same(s) : { state: { ...s, water: true }, effects: [{ type: "sfx", name: "filtro" }] };
    case "pour-bowl":
      if (!s.water) return same(see(s, "tigela"));
      return { state: see({ ...s, water: false, bowl: true }, "tigela"), effects: [{ type: "sfx", name: "agua-tigela" }] };
    case "dog": {
      const next = a.event === "drank" ? (s.bowl ? 1 : 0) : a.event === "near" ? 2 : 3;
      // um degrau por vez; o último só com o relógio andando e a chuva (emenda 1)
      if (next !== s.trust + 1) return same(s);
      if (next === 3 && !(s.clock && s.rain)) return same(s);
      return same({ ...s, trust: next as Ep1State["trust"] });
    }
    case "take-master":
      if (s.trust < 3 || s.master) return same(s);
      return { state: see({ ...s, master: true }, "coleira"), effects: [{ type: "item", add: "chave-mestra" }, { type: "sfx", name: "mosquetao" }] };
    case "write-name": {
      const name = a.name.trim().slice(0, 40);
      if (!name) return same(s);
      return { state: { ...s, name }, effects: [{ type: "screen", name }] };
    }
    case "draw-face":
      return s.face ? same(s) : same({ ...s, face: true });
    case "erase-face":
      return s.face ? same({ ...s, face: false }) : same(s);
    case "coffee": {
      const to = COFFEE_STEP[a.step];
      if (COFFEE_ORDER.indexOf(to) !== COFFEE_ORDER.indexOf(s.coffee) + 1) return same(s);
      // o fogareiro acende com o isqueiro (troca dos fósforos, ideia do dono de 06/12)
      if (a.step === "match" && !s.lighter) return { state: s, effects: [{ type: "say", text: FALAS.semFogo }] };
      return { state: { ...s, coffee: to }, effects: [{ type: "sfx", name: `cafe-${a.step}` }] };
    }
    case "take-pack":
      return s.pack === "casaco" ? { state: { ...s, pack: "mao" }, effects: [{ type: "item", add: "cigarro" }] } : same(s);
    case "take-lighter":
      return s.lighter ? same(s) : { state: { ...s, lighter: true }, effects: [{ type: "item", add: "isqueiro" }, { type: "sfx", name: "isqueiro-pega" }] };
    case "light": {
      if (s.pack !== "mao") return same(s);
      if (!s.lighter) return { state: s, effects: [{ type: "say", text: FALAS.semFogo }] };
      return {
        state: { ...s, pack: "aceso" },
        effects: [{ type: "item", remove: "cigarro" }, { type: "cigarette", where: a.where, rain: s.rain, coffee: s.coffee === "caneca", dog: s.trust === 3 }],
      };
    }
    case "tape": {
      if (s.tape >= MENSAGENS.length) return { state: s, effects: [{ type: "say", text: FALAS.fitaFim }] };
      return { state: { ...s, tape: s.tape + 1 }, effects: [{ type: "message", id: MENSAGENS[s.tape].id }] };
    }
    case "rewind":
      return s.tape === 0 ? same(s) : { state: { ...s, tape: 0 }, effects: [{ type: "sfx", name: "fita-volta" }] };
  }
}

/** "Chamar" o cachorro (emenda 2): o primeiro fato da ordem que a pessoa ainda não viu, ou null. */
export function nextUnseen(s: Ep1State): string | null {
  return FACT_ORDER.find((f) => !s.seen.includes(f)) ?? null;
}

/** Lê o estado do save (tolerante: campo faltando vem do inicial). */
export function readEp1(raw: unknown, night = 1): Ep1State {
  const base = nightStart(night);
  if (!raw || typeof raw !== "object") return base;
  return { ...base, ...(raw as Partial<Ep1State>) };
}
