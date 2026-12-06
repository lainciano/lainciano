import { rotationForDigit, STEP, WHEELS } from "../antessala/models/padlock";
import { COUNTER_DRAWER, PADLOCK_AT } from "../antessala/models/counter";
import type { ActApi, Doc, FocusApi, FocusPanel, FocusPiece, GameCtx, InteractiveObject, Line } from "../types";
import type { SaveV1 } from "../../save/schema";
import { nightOf } from "../../save/nights";
import { seeFact } from "../ala/deduce";
import { canTravel, enterTrip } from "../ala/trip";
import { nextUnseen, readEp1, reduceEp1, type CoffeeStep, type Ep1Action, type Ep1Effect, type Ep1State } from "./episode";
import { FACT_PLACE } from "./dog";
import { HOTEL_PLACES } from "./places";
import { reservationDraw } from "./pieces/desk";
import type { HotelScene } from "./scene";
import { BILHETE_GAVETA, CARTAO_MESTRA, CARTAO_REGISTRO, FALAS, MENSAGENS, PLAQUETA, RESERVA, RONDAS, RONDAS_ALA, VERBOS } from "./texts";

/**
 * O jogo do Episódio 1 na camada `hotel` (T5b): os objetos interativos, o despacho do redutor (`episode.ts`) e o estado
 * visual que acompanha o save (gaveta, cadeado, portinhola, relógio, chaves, porta norte, fogareiro). O cachorro (T5c),
 * o som e a luz do mundo (T5d) e as cenas (T5e) entram pelos ganchos `hooks`.
 */

export const EP1_KEY = "ep1";

/** Gaveta: quanto leva para abrir (s); portinhola: quanto abre (rad) e em quanto tempo (s); pêndulo: amplitude (rad) e período (s). */
const DRAWER_OPEN_S = 0.9;
const HATCH_OPEN = 1.9;
const HATCH_S = 1.0;
const PENDULUM_AMP = 0.1;
const PENDULUM_PERIOD = 2;
/** A água da chaleira canta depois disto (s, spec §7). */
const KETTLE_S = 25;
const TAU = Math.PI * 2;

/** Os sons do redutor nas receitas do jogo (`audio/recipes.ts`, T5d). */
const SFX_OF: Record<string, string> = {
  "cadeado-roda": "roda",
  "cadeado-preso": "knock",
  "cadeado-abre": "unlock",
  gaveta: "gaveta",
  portinhola: "portinhola",
  fechadura: "knock",
  mosquetao: "key",
  "fita-volta": "wind",
  filtro: "agua",
  "agua-tigela": "agua",
  "cafe-kettle": "agua",
  "cafe-match": "fosforo",
  "cafe-stove": "fosforo",
  "cafe-sing": "chaleira",
  "cafe-pour": "agua",
};

export type HotelHooks = {
  /** Um latido num dos três momentos (T5c faz o cachorro latir; sem ele, só a legenda). */
  bark?(moment: "chuva" | "relogio" | "porta"): void;
  /** Mudança de tempo lá fora (T5d: cigarras, chuva, luz da janela). */
  weather?(to: "silencio" | "chuva"): void;
  /** A cena do cigarro (T5e). */
  cigarette?(o: Extract<Ep1Effect, { type: "cigarette" }>): void;
  /** O fecho do episódio (T5e). */
  end?(): void;
  /** O nome escrito apareceu na tela (o Observador). */
  screen?(name: string): void;
};

/** O cachorro visto pelo jogo (o rig do T5c, `dogRig.ts`): onde está, o corpo para mirar, chamar e a chave na coleira. */
export type PlayDog = {
  readonly place: string;
  root: import("three").Object3D;
  call(fact: string, trust: number, factAt: { x: number; z: number } | null): boolean;
  setKey(visible: boolean): void;
};

export const docs = {
  reserva: (s: Ep1State): Doc => ({
    id: "reserva",
    title: RESERVA.title,
    text: RESERVA.lines.map((l) => l.replace("{nome}", s.name ?? RESERVA.noName)).join("\n"),
    look: { tone: "#1d2a22", seed: 11, ruled: false },
  }),
  cartao: { id: "cartao-registro", title: "cartão de registro", text: CARTAO_REGISTRO } satisfies Doc,
  rondas: {
    id: "rondas",
    title: "livro de rondas",
    text: RONDAS.map((n) => [`noite ${n.night}`, ...n.lines].join("\n")).join("\n\n"),
    look: { tone: "#d8cfb7", seed: 31, ruled: true },
  } satisfies Doc,
  mestra: { id: "cartao-mestra", title: "gancho da mestra", text: CARTAO_MESTRA } satisfies Doc,
  bilhete: { id: "bilhete-gaveta", title: "bilhete", text: BILHETE_GAVETA, look: { tone: "#d9cdb0", seed: 58, ruled: false } } satisfies Doc,
};

/** A viagem pelo diário: a mão vai vazia; o resto do caminho é da camada da ala. */
function startTrip(ctx: GameCtx) {
  const { layer, place, ...rest } = enterTrip(ctx.save.get());
  ctx.save.patch(rest);
  ctx.switchLayer?.(layer ?? "ala", place ?? "porta-12");
}

/** Fato do Episódio 2 visto na portaria (o livro, as rondas): as flags que a ala lê (`ala/deduce.ts`). */
function seeEp2(save: GameCtx["save"], f: "livro" | "rondas") {
  const s = save.get();
  const add = seeFact(s.flags, f);
  if (Object.keys(add).length) save.patch({ flags: { ...s.flags, ...add } });
}

export const readEp1Save = (s: SaveV1): Ep1State => readEp1(s.puzzles[EP1_KEY], nightOf(s));

/** O retrato desenhado no livro (D9): só neste navegador; `wipeGame` apaga junto (prefixo `lainciano:jogo:`). */
export const FACE_KEY = "lainciano:jogo:rosto:v1";
function saveFace(dataUrl: string) {
  try {
    if (dataUrl.length < 60_000) localStorage.setItem(FACE_KEY, dataUrl);
  } catch {
    // armazenamento cheio ou bloqueado: o rosto não fica, o resto segue
  }
}

/** O livro de hóspedes aberto na linha da pessoa: as linhas antigas e o campo do nome com o retrato. */
function guestbookDoc(s: Ep1State, sign: (name: string, face: string | null) => void, past: string | null = null, remember?: () => void): Doc {
  // da noite 2 em diante (Episódio 2 §3): duas linhas antigas na letra dela, com noites diferentes (a 3 vem "antes")
  const old = s.night >= 2 ? [`noite 1 · ${past ?? "hóspede 0451"} · 12 · (a mesma letra)`, `noite 3 · ${past ?? "hóspede 0451"} · 12 · (a mesma letra)`] : [];
  return {
    id: "livro-hospedes",
    title: "livro de hóspedes",
    text: ["noite · nome · quarto · retrato", "", "— · Sr. e Sra. Avelar · 7 · (rabiscado)", "— · Dr. Nonato · 3 · (uma foto 3×4 arrancada)", "— · ilegível · 9 · —", "— · hóspede 0451 · 12 · (a letra é a mesma desta caneta)", ...old, "", s.name ? `esta noite · ${s.name} · 12` : "esta noite · ______ · 12"].join("\n"),
    look: { tone: "#e3d9c1", seed: 451, ruled: true },
    form: { kind: "guestbook", name: s.name, sign },
    // a linha da noite 3 leva a ela (a viagem pelo diário, Episódio 2 §6)
    ...(remember ? { actions: [{ label: VERBOS.lembrar, run: remember }] } : {}),
  };
}

export function createHotelPlay(ctx: GameCtx, scene: HotelScene, hooks: HotelHooks = {}, dog: PlayDog | null = null) {
  const remember = () => startTrip(ctx);
  let endHook: (() => void) | null = null;
  const { padlock, drawer, drawerContents, clock, keyBoard, desk, copa, porch, pack, lockPieces, lockShackle } = scene;
  const reduced = () => ctx.reducedMotion?.() ?? false;
  // Legendas do episódio em fila (achado do beta tester: o relógio voltando soltava tique, latido e cigarras no mesmo
  // quadro e só a última aparecia). Uma sai na hora se a fila está livre; as outras esperam a anterior ser lida.
  const captions: Line[] = [];
  let captionWait = 0;
  const readTime = (l: Line) => Math.min(6, 1.4 + l.text.length / 22);
  const say = (line: Line) => {
    if (captions.length === 0 && captionWait <= 0) {
      ctx.say(line);
      captionWait = readTime(line);
    } else captions.push(line);
  };
  const speak = (_api: unknown, text: string) => say({ text, kind: text.startsWith("[") ? "sound" : "speech" });
  const sfx = (api: Pick<ActApi, "sfx">, name: string) => api.sfx(SFX_OF[name] ?? name);

  // --- estado visual
  const drawerX0 = drawer.position.x;
  const anim = { drawer: { k: 0, to: 0 }, hatch: { k: 0, to: 0 }, swing: 0, clock: false, clockT: 0, tickAt: 0, rainIn: -1, kettle: -1, blink: 0 };
  const ease = (k: number) => k * k * (3 - 2 * k);
  const wheelTarget = readEp1Save(ctx.save.get()).digits.map(rotationForDigit);
  const wheelAngle = [...wheelTarget];
  const applyDrawer = () => {
    drawer.position.x = drawerX0 + COUNTER_DRAWER.travel * ease(anim.drawer.k);
    drawer.updateMatrixWorld(true);
  };
  const applyHatch = () => {
    clock.door.rotation.y = -HATCH_OPEN * ease(anim.hatch.k);
    clock.door.updateMatrixWorld(true);
  };
  const openDrawer = (animate: boolean) => {
    padlock.root.visible = false;
    anim.drawer.to = 1;
    if (!animate || reduced()) anim.drawer.k = 1;
    applyDrawer();
  };
  const openHatch = (animate: boolean) => {
    anim.hatch.to = 1;
    if (!animate || reduced()) anim.hatch.k = 1;
    applyHatch();
  };
  const startClock = (animate: boolean) => {
    anim.clock = true;
    anim.swing = animate && !reduced() ? 0 : 1;
    clock.key12.visible = false;
  };
  const openNorth = () => {
    for (const leaf of scene.northLeaves) {
      leaf.rotation.y = leaf.position.x < 0 ? -1.35 : 1.35;
      leaf.updateMatrixWorld(true);
    }
  };
  const showState = (s: Ep1State) => {
    drawerContents.key.visible = !s.clockKey;
    copa.flame.visible = s.coffee !== "nada" && ["fogo", "cantou", "po", "coado", "caneca", "bebido"].includes(s.coffee);
    pack.root.visible = s.pack === "mao";
    dog?.setKey(!s.master);
    keyBoard.masterCard.visible = true;
    desk.printerCard.visible = !s.seen.includes("cartao");
  };

  /** O nome na tela de reservas (o Observador): repinta o canvas da textura da tela. */
  const repaintScreen = (name: string | null) => {
    const mat = desk.screen.material as { emissiveMap?: { image?: HTMLCanvasElement; needsUpdate: boolean } | null };
    const canvas = mat.emissiveMap?.image;
    if (!canvas || typeof canvas.getContext !== "function" || !mat.emissiveMap) return;
    const g = canvas.getContext("2d");
    if (!g) return;
    reservationDraw(name)(g, canvas.width, canvas.height);
    mat.emissiveMap.needsUpdate = true;
  };

  // --- despacho
  const dispatch = (api: Pick<ActApi, "save" | "say" | "sfx">, a: Ep1Action) => {
    const save = api.save.get();
    const prev = readEp1Save(save);
    const { state, effects } = reduceEp1(prev, a);
    if (a.type === "wheel" && state !== prev) wheelTarget[a.index] += a.dir * STEP;
    if (state !== prev) {
      let items = save.items;
      for (const e of effects) {
        if (e.type !== "item") continue;
        if (e.add && !items.includes(e.add)) items = [...items, e.add];
        if (e.remove) items = items.filter((i) => i !== e.remove);
      }
      api.save.patch({ puzzles: { ...save.puzzles, [EP1_KEY]: state }, items });
    }
    for (const e of effects) run(api, e, state);
    showState(state);
    return state;
  };
  const run = (api: Pick<ActApi, "say" | "sfx">, e: Ep1Effect, s: Ep1State) => {
    switch (e.type) {
      case "say":
        return speak(api, e.text);
      case "sfx":
        return sfx(api, e.name);
      case "item":
        return;
      case "clock":
        return startClock(true);
      case "light":
        anim.blink = 0.35;
        return;
      case "printer":
        return api.sfx("impressora");
      case "bark":
        if (hooks.bark) hooks.bark(e.moment);
        else speak(api, FALAS.latido);
        return;
      case "weather":
        if (e.to === "chuva" && e.in !== undefined) anim.rainIn = e.in;
        else {
          ctx.audio.weather(e.to);
          hooks.weather?.(e.to);
        }
        if (e.to === "silencio" && e.in === undefined) speak(api, FALAS.cigarras);
        return;
      case "door":
        return openNorth();
      case "screen":
        repaintScreen(e.name);
        return hooks.screen?.(e.name);
      case "message": {
        api.sfx("fita");
        const m = MENSAGENS.find((x) => x.id === e.id);
        if (m) say({ text: m.text, kind: "speech", label: "secretária" });
        return;
      }
      case "cigarette":
        return hooks.cigarette?.(e);
      case "end":
        void s;
        hooks.end?.();
        endHook?.();
        return;
    }
  };
  const world = () => ({ save: ctx.save, say: ctx.say, sfx: (n: string) => ctx.audio.sfx(n) });

  // --- painel do cadeado (foco): esquerda/direita escolhem a roda, cima/baixo giram, E puxa a argola
  const wheelId = (i: number) => `roda-${i}`;
  const wheelOf = (id: string) => (id.startsWith("roda-") ? Number(id.slice(5)) : -1);
  const pieces: FocusPiece[] = [
    ...Array.from({ length: WHEELS }, (_, i): FocusPiece => ({
      id: wheelId(i),
      root: lockPieces[i],
      label: `roda ${i + 1} de ${WHEELS}`,
      left: i > 0 ? wheelId(i - 1) : undefined,
      right: i < WHEELS - 1 ? wheelId(i + 1) : undefined,
      down: "argola",
    })),
    { id: "argola", root: lockShackle, label: "argola: puxar para abrir", tap: true, up: wheelId(1), left: wheelId(0), right: wheelId(WHEELS - 1) },
  ];
  const y = PADLOCK_AT.y + 0.02;
  const lockPanel: FocusPanel = {
    id: "cadeado",
    pose: { position: [PADLOCK_AT.x + 0.24, y + 0.01, PADLOCK_AT.z], target: [PADLOCK_AT.x, y, PADLOCK_AT.z] },
    pieces,
    start: wheelId(0),
    fill: [padlock.root],
    act(_id, api: FocusApi) {
      dispatch(api, { type: "open-drawer" });
      if (readEp1Save(api.save.get()).drawer) {
        openDrawer(true);
        api.close();
      }
    },
    nav(id, _dx, dy, api) {
      const wheel = wheelOf(id);
      if (wheel < 0 || dy === 0) return false;
      dispatch(api, { type: "wheel", index: wheel, dir: dy });
      return true;
    },
    announce(id, s) {
      const wheel = wheelOf(id);
      return wheel < 0 ? pieces[pieces.length - 1].label : `roda ${wheel + 1} de ${WHEELS}, dígito ${readEp1Save(s).digits[wheel]}`;
    },
  };

  // --- objetos
  const ep = (s: SaveV1) => readEp1Save(s);
  const obj = (o: Omit<InteractiveObject, "enabled"> & { enabled?: InteractiveObject["enabled"] }): InteractiveObject => ({ enabled: () => true, ...o });
  const objects: InteractiveObject[] = [
    obj({
      id: "monitor",
      place: "balcao",
      roots: [desk.screen],
      material: "vidro",
      verb: () => `${VERBOS.ler} a tela`,
      act: (api) => {
        dispatch(api, { type: "look", fact: "reserva" });
        api.read(docs.reserva(ep(api.save.get())));
      },
    }),
    obj({
      id: "cartao",
      place: "balcao",
      roots: [desk.printerCard],
      material: "papel",
      verb: () => `${VERBOS.ler} o cartão`,
      act: (api) => {
        dispatch(api, { type: "look", fact: "cartao" });
        api.read(docs.cartao);
      },
    }),
    obj({
      id: "secretaria",
      place: "balcao",
      roots: [scene.hits.machine],
      material: "metal",
      verb: (s) => (ep(s).tape >= MENSAGENS.length ? VERBOS.voltar : VERBOS.ouvir),
      act: (api) => {
        const s = ep(api.save.get());
        dispatch(api, s.tape >= MENSAGENS.length ? { type: "rewind" } : { type: "tape" });
      },
    }),
    obj({
      id: "computador",
      place: "balcao",
      roots: [desk.keyboard],
      material: "metal",
      verb: () => VERBOS.sentarPc,
      act: (api) => api.menu?.(),
    }),
    obj({
      id: "livro",
      place: "balcao",
      roots: [scene.guestbook.root],
      material: "papel",
      verb: (s) => (ep(s).name ? `${VERBOS.olhar} o livro de hóspedes` : `${VERBOS.escrever} no livro de hóspedes`),
      act: (api) => {
        dispatch(api, { type: "look", fact: "livro" });
        if (nightOf(api.save.get()) >= 2) seeEp2(api.save, "livro");
        api.read(guestbookDoc(ep(api.save.get()), (name, face) => {
          dispatch(api, { type: "write-name", name });
          if (face) {
            dispatch(api, { type: "draw-face" });
            saveFace(face);
          }
        }, ((api.save.get().puzzles.hospede ?? {}) as { name?: string | null }).name ?? null, canTravel(api.save.get()) ? () => remember() : undefined));
      },
    }),
    obj({
      id: "rondas",
      place: "balcao",
      roots: [desk.logbook],
      material: "papel",
      verb: () => `${VERBOS.ler} o livro de rondas`,
      act: (api) => {
        dispatch(api, { type: "look", fact: "rondas" });
        const night2 = nightOf(api.save.get()) >= 2;
        if (night2) seeEp2(api.save, "rondas");
        api.read(night2 ? { ...docs.rondas, text: `${docs.rondas.text}\n\n${RONDAS_ALA.join("\n")}` } : docs.rondas);
      },
    }),
    obj({
      id: "campainha",
      place: "balcao",
      roots: [desk.bell],
      material: "metal",
      verb: () => "tocar a campainha",
      act: (api) => api.sfx("campainha"),
    }),
    obj({
      id: "quadro-chaves",
      place: "quadro-chaves",
      roots: [scene.hits.keyBoard],
      material: "madeira",
      verb: () => `${VERBOS.olhar} o quadro de chaves`,
      act: (api) => {
        dispatch(api, { type: "look", fact: "gancho12" });
        dispatch(api, { type: "look", fact: "mestra" });
        api.read(docs.mestra);
      },
    }),
    obj({
      id: "cadeado",
      place: "atras-balcao",
      roots: [padlock.root],
      material: "metal",
      verb: () => "girar as rodas",
      enabled: (s) => !ep(s).drawer,
      act: (api) => {
        dispatch(api, { type: "look", fact: "gaveta" });
        api.focus?.(lockPanel);
      },
    }),
    obj({
      id: "gaveta",
      place: "atras-balcao",
      // a gaveta inteira é o alvo: a chave e o bilhete ficam sob o tampo e o raio bateria no balcão
      roots: [drawer],
      material: "metal",
      verb: (s) => (ep(s).clockKey ? `${VERBOS.ler} o bilhete` : `${VERBOS.pegar} a chave`),
      enabled: (s) => ep(s).drawer,
      act: (api) => {
        if (!ep(api.save.get()).clockKey) dispatch(api, { type: "take-clock-key" });
        else api.read(docs.bilhete);
      },
    }),
    obj({
      id: "relogio",
      place: "relogio",
      roots: [scene.hits.clock, clock.door, clock.pendulum],
      material: "madeira",
      verb: (s) => {
        const e = ep(s);
        if (e.key12) return `${VERBOS.olhar} o relógio`;
        return e.hatch ? `${VERBOS.pegar} a chave do pêndulo` : `${VERBOS.abrir} a portinhola`;
      },
      act: (api) => {
        const e = ep(api.save.get());
        if (e.key12) return speak(api, FALAS.tique);
        if (!e.hatch) {
          const next = dispatch(api, { type: "open-hatch" });
          if (next.hatch) openHatch(true);
          return;
        }
        dispatch(api, { type: "take-key12" });
      },
    }),
    obj({
      id: "porta-norte",
      place: "porta-norte",
      roots: [scene.northHit, ...scene.northLeaves],
      material: "madeira",
      verb: (s) => (ep(s).north ? `${VERBOS.entrar} no saguão` : VERBOS.tentar),
      // aberta (o fim do Episódio 1 já passou): atravessar troca de camada para a ala dos quartos (Episódio 2, E1)
      act: (api) => (ep(api.save.get()).north ? ctx.switchLayer?.("ala", "saguao-entrada") : void dispatch(api, { type: "try-north" })),
    }),
    obj({
      id: "filtro",
      place: "copa-filtro",
      roots: [scene.hits.filter],
      material: "ceramica",
      verb: (s) => (ep(s).coffee === "nada" ? `${VERBOS.encher} a chaleira` : ep(s).water ? "a caneca está cheia" : `${VERBOS.encher} a caneca`),
      act: (api) => {
        const e = ep(api.save.get());
        dispatch(api, e.coffee === "nada" ? { type: "coffee", step: "kettle" } : { type: "fill-mug" });
      },
    }),
    obj({
      id: "fogareiro",
      place: "copa-fogareiro",
      roots: [copa.kettle, copa.coffeeTin],
      material: "metal",
      verb: (s) => {
        const e = ep(s);
        return (
          ({ nada: "olhar o fogareiro", chaleira: "riscar o fósforo", fosforo: "acender o fogareiro", fogo: "esperar a água", cantou: "pôr o pó", po: VERBOS.coar, coado: `${VERBOS.pegar} a caneca`, caneca: VERBOS.beber, bebido: "olhar o fogareiro" } as const)[e.coffee]
        );
      },
      hold: (s) => (ep(s).coffee === "po" ? { seconds: 2.5, verb: VERBOS.coar } : undefined),
      act: (api) => {
        const e = ep(api.save.get());
        const steps: Partial<Record<Ep1State["coffee"], CoffeeStep>> = { chaleira: "match", fosforo: "stove", cantou: "grounds", po: "pour", coado: "mug", caneca: "drink" };
        const step = steps[e.coffee];
        if (step) {
          dispatch(api, { type: "coffee", step });
          if (step === "stove") anim.kettle = KETTLE_S;
        }
      },
    }),
    obj({
      // o último cigarro na copa: os fósforos ao lado do fogareiro (separado do café, que não trava com o maço na mão)
      id: "fosforos",
      place: "copa-fogareiro",
      roots: [copa.matches],
      material: "papel",
      verb: (s) => (ep(s).pack === "mao" ? FALAS.acenderAgora : "olhar os fósforos"),
      hold: (s) => (ep(s).pack === "mao" ? { seconds: 1.2, verb: FALAS.acenderAgora } : undefined),
      act: (api) => {
        if (ep(api.save.get()).pack !== "mao") return;
        // o fósforo é o fogo: risca na hora, mesmo sem o café
        dispatch(api, { type: "light", where: "copa", fire: true });
      },
    }),
    obj({
      id: "tigela",
      place: "varanda",
      roots: [porch.bowl],
      material: "metal",
      verb: (s) => (ep(s).water ? `${VERBOS.despejar} a água` : `${VERBOS.olhar} a tigela`),
      act: (api) => void dispatch(api, { type: "pour-bowl" }),
    }),
    obj({
      id: "casaco",
      place: "cabideiro",
      roots: [scene.hits.coat],
      material: "tecido",
      verb: (s) => (ep(s).pack === "casaco" ? `${VERBOS.pegar} o maço` : `${VERBOS.olhar} o casaco`),
      act: (api) => void dispatch(api, { type: "take-pack" }),
    }),
    obj({
      id: "cadeira",
      place: "varanda-cadeira",
      roots: [porch.chair],
      material: "madeira",
      verb: (s) => (ep(s).pack === "mao" ? FALAS.acenderAgora : VERBOS.sentar),
      hold: (s) => (ep(s).pack === "mao" ? { seconds: 1.2, verb: FALAS.acenderAgora } : undefined),
      act: (api) => {
        if (ep(api.save.get()).pack === "mao") return void dispatch(api, { type: "light", where: "varanda" });
        api.sit?.(true);
      },
    }),
  ];
  if (dog) {
    const placeAt = (id: string) => {
      const p = HOTEL_PLACES.places[id];
      return p ? { x: p.x, z: p.z } : null;
    };
    objects.push({
      id: "cachorro",
      get place() {
        return dog.place;
      },
      roots: [dog.root],
      material: "tecido",
      enabled: () => true,
      verb: (s) => {
        const e = ep(s);
        return e.trust === 3 ? (e.master ? VERBOS.carinho : VERBOS.soltar) : VERBOS.chamar;
      },
      hold: (s) => {
        const e = ep(s);
        return { seconds: e.trust === 3 && !e.master ? 1.4 : 1.0, verb: e.trust === 3 ? (e.master ? VERBOS.carinho : VERBOS.soltar) : VERBOS.chamar };
      },
      act: (api) => {
        const e = ep(api.save.get());
        if (e.trust >= 2) dispatch(api, { type: "look", fact: "coleira" });
        if (e.trust === 3 && !e.master) {
          dispatch(api, { type: "take-master" });
          // de perto, a plaqueta da coleira corrige quem pensava no homem (§5.3)
          return api.read({ id: "plaqueta", title: "a plaqueta da coleira", text: PLAQUETA, look: { tone: "#b9a77a", seed: 7, ruled: false } });
        }
        if (e.trust === 3) return api.sfx("wind");
        const fact = nextUnseen(e);
        if (fact) dog.call(fact, e.trust, placeAt(FACT_PLACE[fact] ?? ""));
      },
    });
  }

  return {
    objects,
    lockPanel,
    dispatch: (a: Ep1Action) => dispatch(world(), a),
    state: () => readEp1Save(ctx.save.get()),
    enter(save: SaveV1) {
      const s = readEp1Save(save);
      padlock.setAngles(wheelTarget);
      if (s.drawer) openDrawer(false);
      if (s.hatch) openHatch(false);
      if (s.clock) startClock(false);
      if (s.north) openNorth();
      if (s.name) repaintScreen(s.name);
      if (s.clock && !s.rain) anim.rainIn = 8;
      // o tempo lá fora: cigarras até o relógio voltar; silêncio; chuva
      ctx.audio.weather(s.rain ? "chuva" : s.clock ? "silencio" : "cigarras");
      showState(s);
    },
    /** A fila de legendas (o prólogo e a camada também falam por ela). */
    say,
    update(dt: number, t: number) {
      captionWait -= dt;
      if (captionWait <= 0 && captions.length > 0) {
        const next = captions.shift()!;
        ctx.say(next);
        captionWait = readTime(next);
      }
      // cadeado: as rodas giram até o dígito (suave; corte com movimento reduzido)
      let turning = false;
      for (let i = 0; i < wheelAngle.length; i++) {
        const d = wheelTarget[i] - wheelAngle[i];
        if (Math.abs(d) > 1e-4) {
          wheelAngle[i] = reduced() || Math.abs(d) < 1e-3 ? wheelTarget[i] : wheelAngle[i] + d * Math.min(1, dt * 18);
          turning = true;
        }
      }
      if (turning) padlock.setAngles(wheelAngle);
      if (anim.drawer.k < anim.drawer.to) {
        anim.drawer.k = Math.min(1, anim.drawer.k + dt / DRAWER_OPEN_S);
        applyDrawer();
      }
      if (anim.hatch.k < anim.hatch.to) {
        anim.hatch.k = Math.min(1, anim.hatch.k + dt / HATCH_S);
        applyHatch();
      }
      // o relógio andando: pêndulo (amplitude sobe em 1,5 s), ponteiros do 04:45 em diante, pesos descendo devagar
      if (anim.clock) {
        anim.swing = Math.min(1, anim.swing + dt / 1.5);
        anim.clockT += dt;
        clock.pendulum.rotation.z = Math.sin((t / PENDULUM_PERIOD) * TAU) * PENDULUM_AMP * anim.swing * (reduced() ? 0.4 : 1);
        // o tique, um por segundo (no balanço do pêndulo)
        if (anim.clockT >= anim.tickAt) {
          anim.tickAt = Math.floor(anim.clockT) + 1;
          ctx.audio.sfx("tique");
        }
        const minutes = 45 + anim.clockT / 60; // anda a partir de 04:45 (o prólogo começa em 04:43: clockT −120)
        clock.minuteHand.rotation.z = -(minutes / 60) * TAU;
        clock.hourHand.rotation.z = -((4 + minutes / 60) / 12) * TAU;
      }
      // a chuva chega alguns segundos depois do relógio (o cachorro percebe antes, T5c)
      if (anim.rainIn >= 0) {
        anim.rainIn -= dt;
        if (anim.rainIn < 0) {
          dispatch(world(), { type: "rain" });
          ctx.audio.weather("chuva");
          hooks.weather?.("chuva");
        }
      }
      if (anim.kettle >= 0) {
        anim.kettle -= dt;
        if (anim.kettle < 0) dispatch(world(), { type: "coffee", step: "sing" });
      }
    },
    /**
     * O relógio do prólogo (04:43, andando; a chave não está no pêndulo): liga ao começar e desliga ao acabar, voltando
     * ao relógio parado com a chave 12 do começo da noite.
     */
    prologueClock(on: boolean) {
      if (on) {
        startClock(false);
        anim.clockT = -120;
        anim.tickAt = -120;
        return;
      }
      anim.clock = false;
      anim.clockT = 0;
      anim.tickAt = 0;
      clock.key12.visible = true;
      clock.pendulum.rotation.z = (6 * Math.PI) / 180;
      clock.minuteHand.rotation.z = -(44 / 60) * TAU;
      clock.hourHand.rotation.z = -((4 + 44 / 60) / 12) * TAU;
    },
    /** A lâmpada do balcão piscando (0..1 de escuro), para a camada multiplicar no peso da luz. */
    blink(dt: number) {
      if (anim.blink <= 0) return 0;
      anim.blink = Math.max(0, anim.blink - dt);
      return anim.blink > 0.12 ? 0.85 : 0;
    },
    /** O fecho do episódio (a camada mostra o cartão). */
    setEnd(fn: () => void) {
      endHook = fn;
    },
    /** Minutos depois das 04:00 no relógio alto (44 parado; anda depois da chave). */
    minutes: () => (anim.clock ? 45 + anim.clockT / 60 : 44),
    /** Só debug/testes: o estado do relógio visual. */
    debug: () => ({ wheels: [...wheelAngle], drawer: anim.drawer.k, hatch: anim.hatch.k, clock: anim.clock, rainIn: anim.rainIn }),
  };
}

export type HotelPlay = ReturnType<typeof createHotelPlay>;
