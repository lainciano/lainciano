import type * as THREE from "three";
import { rotationForDigit, STEP, WHEELS } from "../antessala/models/padlock";
import { drawGuestbookSpread, type GuestRow } from "../antessala/models/guestbook.textures";
import { createBeacon } from "../../interaction/beacon";
import { createLighterQte, type QtePhase } from "../../puzzles/lighterQte";
import { COUNTER_DRAWER, PADLOCK_AT } from "../antessala/models/counter";
import type { ActApi, Doc, FocusApi, FocusPanel, FocusPiece, GameCtx, InteractiveObject, Line } from "../types";
import type { SaveV1 } from "../../save/schema";
import { nightOf } from "../../save/nights";
import { seeFact } from "../ala/deduce";
import { canTravel, enterTrip } from "../ala/trip";
import { nextUnseen, readEp1, reduceEp1, type CoffeeStep, type Ep1Action, type Ep1Effect, type Ep1State } from "./episode";
import { CALLED_FACT, GUIDE, guideBeat, type Beat } from "./guide";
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
  // o isqueiro (F6 troca pelos sons dele; até lá, as receitas mais próximas)
  "isqueiro-pega": "key",
  "isqueiro-pedra": "roda",
  "isqueiro-chama": "fosforo",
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
  /**
   * O isqueiro nas mãos (gancho da F4, que desenha as mãos e a pedra): "pronto" ao sentar com o maço e o isqueiro,
   * "faisca" a cada riscada, "aceso" quando pega, "guardado" ao levantar sem acender.
   */
  lighter?(phase: QtePhase | "guardado", o: { streak: number; inRhythm: boolean }): void;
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

function loadFace(): string | null {
  try {
    return localStorage.getItem(FACE_KEY);
  } catch {
    return null;
  }
}
function dropFace() {
  try {
    localStorage.removeItem(FACE_KEY);
  } catch {
    // nada a apagar
  }
}

/** As linhas antigas do livro (as mesmas do leitor) e a da pessoa, com o quarto. */
const OLD_GUESTS: readonly GuestRow[] = [
  { name: "Sr. e Sra. Avelar", time: "7" },
  { name: "Dr. Nonato", time: "3" },
  { name: "(ilegível)", time: "9" },
  { name: "hóspede 0451", time: "12" },
];
export const GUESTBOOK_HEAD: GuestRow = { name: "Nome", time: "Quarto" };
/** Tinta da caneta do balcão: a mesma da linha da hóspede 0451 (a pessoa escreve com a letra dela). */
const PEN_INK = "#1d2b4f";

/**
 * As linhas da página do livro na cena (achado do dono, 06/12: a assinatura e o retrato não apareciam): as antigas, as
 * da noite 1 e 3 na mesma letra (da noite 2 em diante) e a da pessoa, quando assinou, com o retrato.
 */
export function guestRows(s: Ep1State, past: string | null, face: CanvasImageSource | null = null): GuestRow[] {
  const rows: GuestRow[] = [...OLD_GUESTS];
  if (s.night >= 2) rows.push({ name: past ?? "hóspede 0451", time: "12", ink: PEN_INK }, { name: past ?? "hóspede 0451", time: "12", ink: PEN_INK });
  if (s.name) rows.push({ name: s.name, time: "12", ink: PEN_INK, face: s.face ? face : null });
  return rows;
}

/**
 * A porta norte (achado do dono, 06/12: "não vi esse cartão, fui direto pra ala"): entre a mestra girar e o cartão do fim
 * aparecer (4 s de escuro) a porta já está aberta; um E a mais trocava de camada e pulava o fim. Pura.
 */
export function northDoorAction(s: { north: boolean }, endPending: boolean): "tentar" | "esperar" | "entrar" {
  if (!s.north) return "tentar";
  return endPending ? "esperar" : "entrar";
}

/** Leitura em close (achado do dono, 06/12; a prova B2, `FOCUS`): a câmera sobe acima da página e olha para baixo. */
/** `exposure`: a página clara pede menos (prova B2: livro 0,72 contra 1,28 andando; o close já acende o papel). */
export const CLOSE = { lift: 0.34, back: 0.13, exposure: 0.7 } as const;

/** Pose da câmera para ler de perto: acima do centro da página, um pouco para o lado de quem olha. Pura. */
export function closePose(center: { x: number; y: number; z: number }, eye: { x: number; z: number }, lift: number = CLOSE.lift, back: number = CLOSE.back): FocusPanel["pose"] {
  const dx = eye.x - center.x;
  const dz = eye.z - center.z;
  const l = Math.hypot(dx, dz) || 1;
  return { position: [center.x + (dx / l) * back, center.y + lift, center.z + (dz / l) * back], target: [center.x, center.y, center.z], exposure: CLOSE.exposure };
}

/**
 * Painel de foco de leitura: a câmera vai à página pintada (o emissivo do foco a deixa legível) e E (ou R) abre o leitor
 * DOM, a versão limpa e acessível. Sem painel de foco (testes), abre o leitor direto.
 */
export function readClose(api: Pick<ActApi, "focus" | "read">, T: typeof THREE, camera: THREE.Camera, o: { id: string; root: THREE.Object3D; fill?: THREE.Object3D[]; label: string; lift?: number; back?: number; doc: () => Doc }) {
  if (!api.focus) return api.read(o.doc());
  o.root.updateWorldMatrix(true, true);
  const center = new T.Box3().setFromObject(o.root).getCenter(new T.Vector3());
  const eye = camera.getWorldPosition(new T.Vector3());
  api.focus({
    id: `ler-${o.id}`,
    pose: closePose(center, eye, o.lift, o.back),
    pieces: [{ id: "pagina", root: o.root, label: o.label, tap: true }],
    start: "pagina",
    fill: o.fill ?? [o.root],
    act: () => api.read(o.doc()),
    announce: () => o.label,
  });
}

/** O livro de hóspedes aberto na linha da pessoa: as linhas antigas e o campo do nome com o retrato. */
function guestbookDoc(s: Ep1State, sign: (name: string, face: string | null) => void, past: string | null = null, remember?: () => void, face: string | null = null): Doc {
  // da noite 2 em diante (Episódio 2 §3): duas linhas antigas na letra dela, com noites diferentes (a 3 vem "antes")
  const old = s.night >= 2 ? [`noite 1 · ${past ?? "hóspede 0451"} · 12 · (a mesma letra)`, `noite 3 · ${past ?? "hóspede 0451"} · 12 · (a mesma letra)`] : [];
  return {
    id: "livro-hospedes",
    title: "livro de hóspedes",
    text: ["noite · nome · quarto · retrato", "", "— · Sr. e Sra. Avelar · 7 · (rabiscado)", "— · Dr. Nonato · 3 · (uma foto 3×4 arrancada)", "— · ilegível · 9 · —", "— · hóspede 0451 · 12 · (a letra é a mesma desta caneta)", ...old, "", s.name ? `esta noite · ${s.name} · 12` : "esta noite · ______ · 12"].join("\n"),
    look: { tone: "#e3d9c1", seed: 451, ruled: true },
    form: { kind: "guestbook", name: s.name, face: s.face ? face : null, sign },
    // a linha da noite 3 leva a ela (a viagem pelo diário, Episódio 2 §6)
    ...(remember ? { actions: [{ label: VERBOS.lembrar, run: remember }] } : {}),
  };
}

export function createHotelPlay(ctx: GameCtx, scene: HotelScene, hooks: HotelHooks = {}, dog: PlayDog | null = null, layer: { root: THREE.Object3D } | null = null) {
  const remember = () => startTrip(ctx);
  let endHook: (() => void) | null = null;
  // o fim pedido e o cartão ainda não aberto: a porta norte não atravessa (a camada solta em `endShown`)
  let endPending = false;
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
    copa.matches.visible = !s.lighter;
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

  /**
   * A página do livro na cena, em alta (1024 px: legível de perto) com as linhas do hotel, o nome escrito à mão e o
   * retrato. Repintada ao entrar e na hora em que a pessoa assina (achado do dono, 06/12).
   */
  const book = (() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const texture = new ctx.three.CanvasTexture(canvas);
    texture.colorSpace = ctx.three.SRGBColorSpace;
    texture.anisotropy = 8;
    const mat = scene.guestbook.pages.material as THREE.Material & { map?: THREE.Texture | null };
    mat.map = texture;
    mat.needsUpdate = true;
    return { canvas, texture };
  })();
  let faceImg: HTMLImageElement | null = null;
  /** Só debug/testes: a última linha pintada na página do livro e se levou o retrato. */
  let bookLine: { name: string; face: boolean } | null = null;
  const pastName = () => ((ctx.save.get().puzzles.hospede ?? {}) as { name?: string | null }).name ?? null;
  const repaintBook = (s: Ep1State) => {
    if (!book) return;
    const g = book.canvas.getContext("2d");
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, book.canvas.width, book.canvas.height);
    const rows = guestRows(s, pastName(), faceImg?.complete ? faceImg : null);
    drawGuestbookSpread(GUESTBOOK_HEAD, rows)(g, book.canvas.width, book.canvas.height);
    const last = rows.at(-1);
    bookLine = last ? { name: last.name, face: !!last.face } : null;
    book.texture.needsUpdate = true;
  };
  const setFace = (dataUrl: string | null) => {
    if (!dataUrl || typeof Image === "undefined") {
      faceImg = null;
      return repaintBook(readEp1Save(ctx.save.get()));
    }
    const img = new Image();
    img.onload = () => {
      if (faceImg === img) repaintBook(readEp1Save(ctx.save.get()));
    };
    faceImg = img;
    img.src = dataUrl;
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
        endPending = true;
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
    pose: { position: [PADLOCK_AT.x + 0.24, y + 0.01, PADLOCK_AT.z], target: [PADLOCK_AT.x, y, PADLOCK_AT.z], exposure: 1.7 },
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

  // --- o isqueiro na cadeira da varanda (o QTE de ritmo; as mãos são da F4, pelo gancho `lighter`)
  const canLight = (e: Ep1State) => e.pack === "mao" && e.lighter;
  const lighterQte = createLighterQte({ reduced });
  // o ritmo é da mão da pessoa: tempo de relógio de parede (o quadro lento não muda o compasso)
  const wall = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
  // sentar leva alguns quadros: `top` é o olho ao armar e `low` o mais baixo visto; sentou quando desceu 0,3 m e levantou
  // quando subiu 0,3 m de novo (relativo: o piso da varanda não está em y = 0)
  const qte = { armed: false, at: 0, seated: false, top: 0, low: 0 };
  const armLighter = () => {
    lighterQte.reset();
    qte.armed = true;
    qte.at = wall();
    qte.seated = false;
    ctx.camera.getWorldPosition(eyeNow);
    qte.top = qte.low = eyeNow.y;
    say({ text: FALAS.isqueiroNaMao, kind: "sound" });
    hooks.lighter?.("pronto", { streak: 0, inRhythm: true });
  };
  const disarmLighter = () => {
    if (!qte.armed) return;
    qte.armed = false;
    if (lighterQte.phase !== "aceso") hooks.lighter?.("guardado", { streak: lighterQte.streak, inRhythm: true });
  };
  /** Uma riscada da pedra (E em compasso, sentado). Errar só solta faísca. */
  const strike = () => {
    // o mesmo E que sentou não risca (o aviso e a tecla chegam no mesmo quadro)
    const now = wall();
    if (!qte.armed || now - qte.at < 0.15) return;
    const r = lighterQte.strike(now);
    ctx.audio.sfx(SFX_OF[r.phase === "aceso" ? "isqueiro-chama" : "isqueiro-pedra"]);
    hooks.lighter?.(r.phase, { streak: r.streak, inRhythm: r.inRhythm });
    if (r.phase === "aceso") {
      qte.armed = false;
      dispatch(world(), { type: "light", where: "varanda" });
    } else if (!r.inRhythm) say({ text: FALAS.faisca, kind: "sound" });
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
        const sign = (name: string, face: string | null) => {
          dispatch(api, { type: "write-name", name });
          if (face) {
            dispatch(api, { type: "draw-face" });
            saveFace(face);
          } else if (ep(api.save.get()).face) {
            dispatch(api, { type: "erase-face" });
            dropFace();
          }
          // o livro da cena muda na hora (o nome à mão e o retrato na linha)
          setFace(face);
        };
        const doc = () => guestbookDoc(ep(api.save.get()), sign, pastName(), canTravel(api.save.get()) ? () => remember() : undefined, loadFace());
        readClose(api, ctx.three, ctx.camera, { id: "livro", root: scene.guestbook.root, fill: [scene.guestbook.pages], label: "livro de hóspedes", lift: 0.36, back: 0.16, doc });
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
        const doc = () => (night2 ? { ...docs.rondas, text: `${docs.rondas.text}\n\n${RONDAS_ALA.join("\n")}` } : docs.rondas);
        readClose(api, ctx.three, ctx.camera, { id: "rondas", root: desk.logbook, label: docs.rondas.title, doc });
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
        const first = !ep(api.save.get()).seen.includes("gancho12");
        dispatch(api, { type: "look", fact: "gancho12" });
        dispatch(api, { type: "look", fact: "mestra" });
        // o gancho 12 vazio (a chave dele está no pêndulo): dito uma vez, de perto
        if (first) speak(api, FALAS.ganchoLimpo);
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
        else readClose(api, ctx.three, ctx.camera, { id: "bilhete", root: drawerContents.note, label: docs.bilhete.title, lift: 0.3, back: 0.08, doc: () => docs.bilhete });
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
      // enquanto o cartão do fim não abriu, a porta aberta não atravessa (senão o E seguinte pula o fim)
      enabled: (s) => northDoorAction(ep(s), endPending) !== "esperar",
      // aberta (o fim do Episódio 1 já passou): atravessar troca de camada para a ala dos quartos (Episódio 2, E1)
      act: (api) => {
        const what = northDoorAction(ep(api.save.get()), endPending);
        if (what === "entrar") ctx.switchLayer?.("ala", "saguao-entrada");
        else if (what === "tentar") void dispatch(api, { type: "try-north" });
      },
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
          ({ nada: "olhar o fogareiro", chaleira: e.lighter ? "riscar o isqueiro" : "olhar o fogareiro", fosforo: "acender o fogareiro", fogo: "esperar a água", cantou: "pôr o pó", po: VERBOS.coar, coado: `${VERBOS.pegar} a caneca`, caneca: VERBOS.beber, bebido: "olhar o fogareiro" } as const)[e.coffee]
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
      // o isqueiro (ideia do dono, 06/12: no lugar dos fósforos): na copa, ao lado do fogareiro; acende o fogo do café e
      // o último cigarro (sentado na cadeira da varanda). O modelo ainda é a caixa de fósforos (pedido à F3).
      id: "isqueiro",
      place: "copa-fogareiro",
      roots: [copa.matches],
      material: "metal",
      verb: () => `${VERBOS.pegar} o isqueiro`,
      enabled: (s) => !ep(s).lighter,
      act: (api) => void dispatch(api, { type: "take-lighter" }),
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
      verb: (s) => (canLight(ep(s)) ? FALAS.sentarAcender : VERBOS.sentar),
      act: (api) => {
        if (qte.armed) return;
        api.sit?.(true);
        // sentado com o maço e o isqueiro: a pedra pede ritmo (E em compasso; o gancho da F4 desenha as mãos)
        if (canLight(ep(api.save.get()))) armLighter();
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
        // chamar ficou ensinado (a 1ª vez o mundo para de chamar para ele)
        dispatch(api, { type: "look", fact: CALLED_FACT });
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

  // --- condução por sinais (06/12): a luz chama o próximo ponto, o Vigia olha (e anda, se confia), um som vem de lá
  const beacon = createBeacon(ctx.three, reduced);
  layer?.root.add(beacon.root);
  const guide: { on: boolean; target: THREE.Object3D | null | undefined; beat: string | null | undefined; idle: number; cueIn: number; cue: Beat | null } = { on: false, target: undefined, beat: undefined, idle: 0, cueIn: -1, cue: null };
  const rootOf = (id: string) => objects.find((o) => o.id === id)?.roots[0] ?? null;
  const placeOf = (fact: string) => {
    const p = HOTEL_PLACES.places[FACT_PLACE[fact] ?? ""];
    return p ? { x: p.x, z: p.z } : null;
  };
  const cue = (b: Beat) => {
    if (b.sound) say({ text: b.sound, kind: "sound" });
    if (b.sfx) ctx.audio.sfx(b.sfx);
  };
  /** O Vigia olha (e, se confia ou se é a tigela dele, anda) para o fato do ponto. */
  const pointDog = (b: Beat) => {
    if (!dog || !b.fact) return;
    dog.call(b.fact, readEp1Save(ctx.save.get()).trust, placeOf(b.fact));
  };
  const eyeNow = new ctx.three.Vector3();
  const updateGuide = (dt: number, t: number) => {
    ctx.camera.getWorldPosition(eyeNow);
    if (guide.target !== undefined) beacon.set(guide.target);
    else if (!guide.on) beacon.set(null);
    else {
      const beat = guideBeat(readEp1Save(ctx.save.get()));
      if ((beat?.id ?? null) !== guide.beat) {
        const first = guide.beat === undefined;
        guide.beat = beat?.id ?? null;
        guide.idle = 0;
        guide.cue = beat;
        // o som de lá chega um pouco depois (na 1ª vez, depois da chegada assentar)
        guide.cueIn = beat ? (first ? 5 : 1.2) : -1;
        // depois da chuva o Vigia vai até a varanda, à tigela dele (a próxima coisa)
        if (beat && (beat.id === "agua" || beat.id === "tigela")) pointDog(beat);
      }
      if (guide.cueIn >= 0) {
        guide.cueIn -= dt;
        if (guide.cueIn < 0 && guide.cue) cue(guide.cue);
      }
      if (beat) {
        guide.idle += dt;
        if (guide.idle >= GUIDE.idle) {
          guide.idle = GUIDE.idle - GUIDE.again;
          cue(beat);
          pointDog(beat);
        }
      }
      beacon.set(beat ? rootOf(beat.object) : null);
    }
    beacon.update(dt, t, eyeNow);
    // o QTE do isqueiro vale só sentado (levantar guarda o isqueiro)
    if (qte.armed) {
      qte.low = Math.min(qte.low, eyeNow.y);
      if (eyeNow.y < qte.top - 0.3) qte.seated = true;
      else if (qte.seated && eyeNow.y > qte.low + 0.3) disarmLighter();
    }
  };

  return {
    objects,
    lockPanel,
    /**
     * A condução: `on` liga os sinais do episódio (fora do prólogo e da chegada); `target` força o halo num objeto (o
     * ônibus chama a carta, o mapa e a cordinha) ou apaga (`null`).
     */
    guide(o: { on: boolean; target?: THREE.Object3D | null }) {
      guide.on = o.on;
      guide.target = o.target;
    },
    /** O isqueiro armado (sentado com o maço): a camada manda o E para cá. */
    lighterArmed: () => qte.armed,
    strike,
    dispose() {
      beacon.dispose();
      book?.texture.dispose();
    },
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
      if (s.face) setFace(loadFace());
      else repaintBook(s);
      if (s.clock && !s.rain) anim.rainIn = 8;
      // o tempo lá fora: cigarras até o relógio voltar; silêncio; chuva
      ctx.audio.weather(s.rain ? "chuva" : s.clock ? "silencio" : "cigarras");
      showState(s);
    },
    /** A fila de legendas (o prólogo e a camada também falam por ela). */
    say,
    update(dt: number, t: number) {
      updateGuide(dt, t);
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
    /** O cartão do fim abriu: a porta norte volta a atravessar (para quem escolher continuar andando). */
    endShown() {
      endPending = false;
    },
    /** Minutos depois das 04:00 no relógio alto (44 parado; anda depois da chave). */
    minutes: () => (anim.clock ? 45 + anim.clockT / 60 : 44),
    /** Só debug/testes: o estado do relógio visual. */
    debug: () => ({ wheels: [...wheelAngle], drawer: anim.drawer.k, hatch: anim.hatch.k, clock: anim.clock, rainIn: anim.rainIn, guide: { beat: guide.beat ?? null, ...beacon.state() }, book: bookLine, lighter: { armed: qte.armed, phase: lighterQte.phase, streak: lighterQte.streak } }),
  };
}

export type HotelPlay = ReturnType<typeof createHotelPlay>;
