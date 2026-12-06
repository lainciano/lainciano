import type * as THREE from "three";
import { createLockPanel } from "./lockPanel";
import { fetchBook, type BookEntry } from "@/interaction/platinum/api";
import { createMaker } from "../../render/kit";
import { debugEnabled } from "../../runtime/debug";
import type { ActApi, Doc, InteractiveObject, Layer, LayerInstance } from "../types";
import { createDoubleTap, createGaze, FLAGS, GAZE_COS, GAZE_REACH, hhmm } from "./interact";
import { COUNTER_DRAWER } from "./models/counter";
import { CLOCK_AT, PLAQUE_AT } from "./models/walls";
import { STEP, rotationForDigit, visibleDigits } from "./models/padlock";
import { clockPatch, clockPuzzle, clockSeen, clockSteps, CLOCK_KEY, NOTE_ID, OPEN_DRAWER, OPEN_HATCH, readClock, SEEN_FLAG, type ClockAction } from "./puzzleClock";
import { DOOR_TARGET, MAIN_HINTS, MAIN_KEY, mainPatch, mainPuzzle, mainSteps, MAIN_FLAGS, playMinutes, readMain, type MainAction } from "./puzzleMain";
import {
  BIBLIA,
  CLOCK_HINTS,
  CLOCK_VERBS,
  NOTE_TEXT,
  NOTE_TITLE,
  RADIO_LABEL,
  RELIC_TEXT,
  cartaText,
  CARTA_ID,
  diarioLine,
  fimText,
  FIM_ID,
  MAIN_LINES,
  DIARIO_ID,
  guestbookText,
  guestRowsFrom,
  LIVRO_ID,
  OBJETOS,
  projectsText,
  RASCUNHO,
  QUADRO_ID,
} from "./texts";
import { SOFA_FRONT, SOFA_SEATED_LOOK, windowLightAt, type WindowLight } from "./places";
import { HOTEL_COLLIDERS, HOTEL_GRAPH, HOTEL_SURFACES } from "./annex";
import { buildAntessalaScene } from "./scene";
import { lightUpRoom } from "../hdLight";
import { ANTESSALA_LIGHT, ANTESSALA_LIGHT_URL } from "./hd";
import { buildWater } from "./water";
import { systemReducedMotion } from "../../runtime/motion";

/**
 * Camada 01 · Antessala (Fase 1B), a antiga recepção do Sanatório do Descoberto que o lainciano virou sala de estar.
 * B8 é a CASCA: a sala vazia, composta e andável (planta, paredes, portas, janela, luz, lugares, colisão, superfícies);
 * os objetos chegam nas B9–B13 e as interações na B16. Molde da sala cinza:
 * - `load` constrói tudo num `Group` privado (nunca toca `ctx.scene`), cada geometria e luz pelo `own`, cedendo o
 *   quadro entre as partes, e para no primeiro abort;
 * - `enter` anexa o grupo, `dispose` solta (o runner drena o `own` depois);
 * - `update` balança a lâmpada âmbar, faz ela respirar e desliza a névoa da janela, de forma determinística no tempo
 *   (a foto com o tempo preso sai igual); com movimento reduzido, quase parado.
 *
 * Debug (só com `?debug=1`): `luz=dia|entardecer|noite` força a janela (as fotos `?shot=` usam a noite, o plano de
 * entrada da bíblia); `placeholders=1` mostra as caixas cinza onde virão os objetos.
 */

const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));


/** Quanto o ranking tem para responder antes de o livro ficar com a página em branco (s). */
const BOOK_TIMEOUT_MS = 3000;
/** Duração do kickflip (s). */
const KICKFLIP_S = 0.65;
/** Quanto a porta norte abre (rad, para o corredor) e em quanto tempo (s); o cartão final vem logo depois. */
const NORTH_SWING = 1.5;
const NORTH_OPEN_S = 2.2;
const END_CARD_DELAY_S = 1.2;
/** Tom do papel do cartão de fim da camada (paleta nomeada; a V5.1 converte para `render/palette`). */
const END_CARD_TONE = "#cfc9bd";
/** O celular vibra no balcão depois disto, se ninguém o pegou (s). */
const BUZZ_AT_S = 30;
const DIARIO_KEY = "antessala:diario";
/** Gaveta: quanto leva para abrir (s); portinhola: quanto abre (rad) e em quanto tempo (s); pêndulo: amplitude (rad) e período (s). */
const DRAWER_OPEN_S = 0.9;
const HATCH_OPEN = 1.9;
const HATCH_S = 1.0;
const PENDULUM_AMP = 0.1;
const PENDULUM_PERIOD = 2;
/** "Viu o relógio ou a gaveta": a mira dentro deste cone e alcance por este tempo (s). */
const SEEN_COS = 0.9;
const SEEN_REACH = 4.5;
const SEEN_AFTER_S = 1.5;

/** Lê o livro do ranking (só GET) com prazo de 3 s; qualquer falha vira `null` (página em branco). */
async function loadBook(): Promise<BookEntry[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BOOK_TIMEOUT_MS);
  try {
    return await fetchBook((input, init) => fetch(input, { ...init, signal: controller.signal }));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const LIGHTS: readonly WindowLight[] = ["dia", "entardecer", "noite"];

/** Estado da janela: o de debug (`luz=`, ou a noite nas fotos), senão a hora LOCAL de agora. */
export function windowLightFor(search: string, now: Date): WindowLight {
  if (debugEnabled(search)) {
    const q = new URLSearchParams(search);
    const forced = q.get("luz");
    if (forced && (LIGHTS as readonly string[]).includes(forced)) return forced as WindowLight;
    if (q.get("shot")) return "noite";
  }
  return windowLightAt(now.getHours() + now.getMinutes() / 60);
}

/** `?debug=1&placeholders=1`: as caixas cinza dos objetos que ainda não existem. */
export const blockoutRequested = (search: string) => debugEnabled(search) && new URLSearchParams(search).get("blockout") === "1";
export const placeholdersRequested = (search: string) => debugEnabled(search) && new URLSearchParams(search).get("placeholders") === "1";

export const antessalaLayer: Layer = {
  id: "antessala",
  manifest: {
    id: "antessala",
    textures: [],
    models: [],
    audio: [],
    // Tudo procedural. Orçamento da sala inteira (bíblia §12): 25 mil triângulos; texturas de canvas ≤ 256² (a casca usa ~26).
    budget: { triangles: 25_000, textureBytes: 40 * 256 * 256 * 4 * (4 / 3) },
  },
  async load(ctx, signal, own) {
    signal.throwIfAborted();
    const search = typeof window === "undefined" ? "" : window.location.search;
    const root = new ctx.three.Group();
    root.name = "camada-antessala";
    const maker = createMaker(ctx.three, ctx.kit, own, "antessala");
    const step = async () => {
      await yieldFrame();
      signal.throwIfAborted();
    };
    await step();
    const built = await buildAntessalaScene(maker, root, step, { light: windowLightFor(search, new Date()), placeholders: placeholdersRequested(search), blockout: blockoutRequested(search), hd: !!ctx.hd });
    // Alta fidelidade: a luz assada da sala (lâmpada do balcão, luar da janela, aquecedor) no lugar das luzes do three.
    // o fogareiro da copa (secundário 2) só acende com o café (T5)
    if (ctx.hd) ctx.hd.light.uGroupS.value.z = 0;
    const light = ctx.hd ? await lightUpRoom(ctx.three, ctx.hd, root, own, signal, { prefix: "antessala", url: ANTESSALA_LIGHT_URL, spec: ANTESSALA_LIGHT }) : undefined;
    // prova da água (T2, só debug com a alta fidelidade: `&agua=0..1`); a abertura do prólogo (T5) anima o nível
    const waterLevel = ctx.hd && debugEnabled(search) ? Number(new URLSearchParams(search).get("agua") ?? NaN) : NaN;
    const water = ctx.hd && Number.isFinite(waterLevel) ? buildWater(ctx.three, ctx.hd.kit, own) : null;
    if (water) {
      water.setLevel(waterLevel);
      // depois do assado: a água se move e recebe a luz plana, não a assada
      root.add(water.mesh);
    }
    signal.throwIfAborted();

    // ajuste do jogo ou sistema, ao vivo (a sessão manda; sem ela, o sistema)
    const reduced = () => ctx.reducedMotion?.() ?? systemReducedMotion();
    const { lampPivot, lamp, mist } = built;
    const baseIntensity = lamp.intensity;
    const { parts, props, walls, living, fixtures, northLeaves } = built;
    const site = ctx.site;

    // --- helpers do save ---
    const has = (s: { items: string[] }, id: string) => s.items.includes(id);
    const flagOn = (s: { flags: Record<string, boolean> }, key: string) => s.flags[key] === true;
    const give = (api: Pick<ActApi, "save">, id: string) => {
      const s = api.save.get();
      if (!has(s, id)) api.save.patch({ items: [...s.items, id] });
    };
    const setFlag = (api: Pick<ActApi, "save">, key: string) => api.save.patch({ flags: { [key]: true } });
    const speak = (api: Pick<ActApi, "say">, text: string) => api.say({ text, kind: "speech" });

    // --- puzzle principal (B17): a porta norte abre num ponto só (`openNorth`), onde a Fase 2 pluga a troca de camada ---
    let swing: { t: number } | null = null;
    let doorShown = false;
    let pendingEnd: { api: ActApi; wait: number } | null = null;
    const setSwing = (k: number) => {
      northLeaves.forEach((pivot, i) => {
        pivot.rotation.y = (i === 0 ? 1 : -1) * NORTH_SWING * k;
        pivot.updateMatrixWorld(true);
      });
    };
    const openNorth = (api: ActApi | null) => {
      if (doorShown) return;
      doorShown = true;
      walls.reader.setLed("verde");
      if (api && !reduced()) swing = { t: 0 };
      else setSwing(1);
      if (api) pendingEnd = { api, wait: (reduced() ? 0 : NORTH_OPEN_S) + END_CARD_DELAY_S };
    };
    const dispatch = (api: ActApi, a: MainAction) => {
      const save = api.save.get();
      const prev = readMain(save);
      const { state, effects } = mainPuzzle.reduce(prev, a);
      if (state !== prev) api.save.patch(mainPatch(save, state));
      for (const e of effects) {
        if (e.type === "say") speak(api, e.text);
        else if (e.type === "sfx") api.sfx(e.name);
        else if (e.type === "open" && e.target === DOOR_TARGET) openNorth(api);
      }
    };
    const showEnd = (api: ActApi) => {
      const s = api.save.get();
      if (s.flags[MAIN_FLAGS.fim] !== true) setFlag(api, MAIN_FLAGS.fim);
      api.read({ id: FIM_ID, title: "camada 01", text: fimText(playMinutes(s.playMs)), look: { tone: END_CARD_TONE, seed: 5, ruled: false } });
    };

    // --- puzzle opcional do relógio (B18): cadeado → gaveta → chave de corda → corda → portinhola → relíquia ---
    const { padlock, drawer: counterDrawer, winding, relic, lockPieces, lockShackle } = parts;
    const clockParts = built.walls.clock;
    const wheelTarget = readClock(ctx.save.get()).wheels.map(rotationForDigit);
    const wheelAngle = [...wheelTarget];
    const drawerX0 = counterDrawer.position.x;
    const anim = { drawer: { k: 0, to: 0 }, hatch: { k: 0, to: 0 }, swing: 0 };
    const easeK = (k: number) => k * k * (3 - 2 * k);
    const applyDrawer = () => {
      counterDrawer.position.x = drawerX0 + COUNTER_DRAWER.travel * easeK(anim.drawer.k);
      counterDrawer.updateMatrixWorld(true);
    };
    const applyHatch = () => {
      clockParts.door.rotation.y = -HATCH_OPEN * easeK(anim.hatch.k);
      clockParts.door.updateMatrixWorld(true);
    };
    const openDrawer = (animate: boolean) => {
      padlock.root.visible = false;
      anim.drawer.to = 1;
      if (!animate || reduced()) anim.drawer.k = 1;
      applyDrawer();
    };
    const openHatch = (animate: boolean, s: ReturnType<typeof readClock>) => {
      anim.hatch.to = 1;
      if (!animate || reduced()) anim.hatch.k = 1;
      anim.swing = animate && !reduced() ? 0 : 1;
      relic.root.visible = !s.relicTaken;
      applyHatch();
    };
    const dispatchClock = (api: Pick<ActApi, "save" | "say" | "sfx">, a: ClockAction) => {
      const save = api.save.get();
      const prev = readClock(save);
      const { state, effects } = clockPuzzle.reduce(prev, a);
      const grant = effects.find((e) => e.type === "relic");
      if (state !== prev) api.save.patch(clockPatch(save, state, grant && grant.type === "relic" ? { clean: grant.clean } : undefined));
      if (a.type === "turn" && state !== prev) wheelTarget[a.wheel] += a.dir * STEP;
      for (const e of effects) {
        if (e.type === "say") speak(api, e.text);
        else if (e.type === "sfx") api.sfx(e.name);
        else if (e.type === "open" && e.target === OPEN_DRAWER) openDrawer(true);
        else if (e.type === "open" && e.target === OPEN_HATCH) openHatch(true, state);
      }
      if (state.keyTaken) winding.key.visible = false;
      if (state.relicTaken) relic.root.visible = false;
    };
    const lockPanel = createLockPanel({ padlock, pieces: lockPieces, shackle: lockShackle, dispatch: dispatchClock });
    const noteDoc: Doc = { id: NOTE_ID, title: NOTE_TITLE, text: NOTE_TEXT, look: { tone: "#d9cdb0", seed: 58, ruled: false, signature: "· l." } };
    let seenFor = 0;
    const clockAim = new ctx.three.Vector3(CLOCK_AT.x, CLOCK_AT.y + 0.55, CLOCK_AT.z);
    const drawerAim = new ctx.three.Vector3(COUNTER_DRAWER.x, COUNTER_DRAWER.y, COUNTER_DRAWER.z);
    const toAim = new ctx.three.Vector3();

    // --- documentos ---
    const diarioEntries = (): string[] => {
      const v = ctx.save.get().puzzles[DIARIO_KEY] as { entries?: unknown } | undefined;
      return Array.isArray(v?.entries) ? (v.entries as string[]) : [];
    };
    const carta: Doc = { id: CARTA_ID, title: "carta", text: cartaText(site), look: { tone: "#d9cdb0", seed: 77, folds: 2, signature: "· l." } };
    const diario: Doc = {
      id: DIARIO_ID,
      title: "diário",
      get text() {
        return diarioEntries().map(diarioLine).join("\n");
      },
      look: { tone: "#d2c8ad", seed: 91, ruled: true },
    };
    let bookRows: { name: string; time: string }[] = [];
    const livro: Doc = {
      id: LIVRO_ID,
      title: "livro de visitas",
      get text() {
        return guestbookText(bookRows);
      },
      look: { tone: "#cfc4a4", seed: 33, ruled: true },
    };
    const quadro: Doc = { id: QUADRO_ID, title: OBJETOS.quadroTitulo, text: site && site.projects.length > 0 ? projectsText(site.projects) : OBJETOS.quadroVazio, look: { tone: "#b89a6a", seed: 12 } };

    // O livro de visitas: o ranking real (só leitura, prazo de 3 s); em falha, a página fica em branco. Nada disto roda nas fotos de debug.
    let bookDone = false;
    const wantBook = typeof window !== "undefined" && !(debugEnabled(search) && new URLSearchParams(search).get("shot"));
    if (wantBook) {
      const ac = new AbortController();
      own.add(() => ac.abort());
      void loadBook().then((entries) => {
        if (ac.signal.aborted || bookDone) return;
        bookDone = true;
        bookRows = guestRowsFrom(entries);
        props.guestbook.spread.setRows(bookRows);
      });
    }

    // --- movimentos do shape: virar (exame, depois de 0,4 s) e kickflip (dois E) ---
    const tap = createDoubleTap();
    let clock = 0;
    let pendingFlip: { api: ActApi; at: number } | null = null;
    let flip: { t: number } | null = null;
    const deck = living.shape.deck;
    const rest = { x: deck.rotation.x, z: deck.position.z };
    const flipDeck = (api: ActApi) => {
      const s = api.save.get();
      if (!has(s, "mapa")) {
        give(api, "mapa");
        setFlag(api, FLAGS.verso);
      }
      api.examine({ root: deck, distance: 0.55, title: "shape", text: OBJETOS.shapeVerso });
    };

    // --- a placa vira gravura quando se para diante dela ---
    const gaze = createGaze();
    let engraved = false;
    const plaque = new ctx.three.Vector3(PLAQUE_AT.x, PLAQUE_AT.y, PLAQUE_AT.z);
    const fwd = new ctx.three.Vector3();
    const toPlaque = new ctx.three.Vector3();
    const last = { x: NaN, y: NaN, z: NaN, yaw: NaN, pitch: NaN };

    // --- objetos ---
    const obj = (o: Omit<InteractiveObject, "enabled"> & { enabled?: InteractiveObject["enabled"] }): InteractiveObject => ({ enabled: () => true, ...o });
    const hit = (id: string): THREE.Object3D[] => (parts.hits[id] ? [parts.hits[id]] : []);
    const V = OBJETOS.verbs;
    const CV = CLOCK_VERBS;
    const objects: InteractiveObject[] = [
      obj({
        id: "celular",
        place: "balcao",
        roots: [parts.seat],
        material: "metal",
        verb: () => V.celular,
        enabled: (s) => !flagOn(s, FLAGS.celular),
        act: (api) => {
          dispatch(api, { type: "take-phone" });
          parts.seat.visible = false;
          api.say({ text: BIBLIA.sms, label: OBJETOS.smsFrom, kind: "system" });
        },
      }),
      obj({ id: "carta", place: "balcao", roots: [props.letter.root], material: "papel", verb: () => V.carta, hiddenBy: "celular",
        act: (api) => {
          api.read(carta);
          dispatch(api, { type: "read-letter" });
        },
      }),
      obj({ id: "livro-visitas", place: "balcao", roots: [props.guestbook.root], material: "papel", verb: () => V.livro, act: (api) => api.read(livro) }),
      obj({
        id: "maquina",
        place: "balcao",
        roots: [props.typewriter.root],
        material: "metal",
        verb: () => V.maquina,
        act: (api) => {
          const s = api.save.get();
          const entries = [...diarioEntries(), hhmm(new Date())].slice(-5);
          api.save.patch({ puzzles: { ...s.puzzles, [DIARIO_KEY]: { entries } }, flags: { [`lido:${DIARIO_ID}`]: true } });
          api.sfx("key");
          api.say({ text: OBJETOS.salvo, kind: "system" });
        },
      }),
      obj({
        id: "caneca",
        place: "balcao",
        roots: [props.mug.root],
        material: "ceramica",
        verb: () => V.caneca,
        act: (api) => api.examine({ root: props.mug.root, distance: 0.32, title: "caneca", text: flagOn(api.save.get(), "antessala:caneca-morna") ? BIBLIA.canecaMorna : BIBLIA.caneca }),
      }),
      obj({ id: "cadeado", place: "atras-balcao", roots: [padlock.root], material: "metal", verb: () => CV.cadeado, enabled: (s) => !readClock(s).drawerOpen, act: (api) => api.focus?.(lockPanel) }),
      obj({
        id: "gaveta",
        place: "atras-balcao",
        roots: [counterDrawer],
        material: "madeira",
        verb: () => V.gaveta,
        enabled: (s) => !readClock(s).drawerOpen,
        // depois da 3ª pista a saída aparece: segurar para forçar o cadeado (antes disso, só diz que está trancada)
        hold: (s) => (readClock(s).hints >= 3 && !readClock(s).drawerOpen ? { seconds: 1.4, verb: CV.forcar } : undefined),
        act: (api) => (readClock(api.save.get()).hints >= 3 ? dispatchClock(api, { type: "force" }) : speak(api, OBJETOS.gaveta)),
      }),
      obj({
        id: "chave-corda",
        place: "atras-balcao",
        roots: [winding.key],
        material: "metal",
        verb: () => CV.chave,
        enabled: (s) => readClock(s).drawerOpen && !readClock(s).keyTaken,
        act: (api) => dispatchClock(api, { type: "take-key" }),
      }),
      obj({
        id: "bilhete-corda",
        place: "atras-balcao",
        roots: [winding.note],
        material: "papel",
        verb: () => CV.bilhete,
        enabled: (s) => readClock(s).drawerOpen,
        act: (api) => {
          api.read(noteDoc);
          dispatchClock(api, { type: "read-note" });
        },
      }),
      obj({
        id: "relogio",
        place: "relogio",
        roots: hit("relogio"),
        material: "madeira",
        verb: (s) => (readClock(s).keyTaken && !readClock(s).wound ? CV.corda : V.relogio),
        // com a chave na mão, dar corda é segurar (1,0 s, controles R23; no toque, o dedo parado sobre o relógio)
        hold: (s) => (readClock(s).keyTaken && !readClock(s).wound ? { seconds: 1, verb: CV.corda } : undefined),
        act: (api) => {
          const c = readClock(api.save.get());
          if (c.keyTaken && !c.wound) return dispatchClock(api, { type: "wind" });
          if (!c.keyTaken && !c.wound && c.drawerOpen) return dispatchClock(api, { type: "wind" });
          speak(api, OBJETOS.relogio);
        },
      }),
      obj({
        id: "reliquia",
        place: "relogio",
        roots: hit("reliquia"),
        material: "metal",
        verb: () => CV.reliquia,
        enabled: (s) => readClock(s).wound && !readClock(s).relicTaken,
        act: (api) => {
          dispatchClock(api, { type: "take-relic" });
          const clean = !readClock(api.save.get()).forced;
          relic.setClean(clean);
          relic.root.visible = false;
          api.examine({ root: relic.root, distance: 0.3, title: "memento mori", text: clean ? RELIC_TEXT.clean : RELIC_TEXT.cracked });
        },
      }),
      obj({
        id: "casaco",
        place: "cabideiro",
        roots: hit("casaco"),
        material: "tecido",
        verb: () => V.casaco,
        act: (api) => dispatch(api, { type: "take-card" }),
      }),
      obj({ id: "chapeu", place: "cabideiro", roots: hit("chapeu"), material: "tecido", verb: () => V.chapeu, act: (api) => speak(api, BIBLIA.chapeu) }),
      obj({
        id: "leitor",
        place: "porta-norte",
        roots: hit("leitor"),
        material: "metal",
        verb: () => V.leitor,
        act: (api) => {
          dispatch(api, { type: "use-reader" });
          // recarregou depois de abrir e antes do cartão final: o leitor (mirável, ao contrário das folhas quase de perfil) o devolve
          const s = api.save.get();
          if (readMain(s).doorOpen && s.flags[MAIN_FLAGS.fim] !== true) showEnd(api);
        },
      }),
      obj({
        id: "porta-norte",
        place: "porta-norte",
        roots: northLeaves,
        material: "metal",
        verb: (s) => (readMain(s).doorOpen ? V.portaNorteAberta : V.portaNorte),
        act: (api) => {
          if (!readMain(api.save.get()).doorOpen) {
            api.sfx("knock");
            return speak(api, MAIN_LINES.portaTrancada);
          }
          speak(api, MAIN_LINES.portaCorredor);
          if (api.save.get().flags[MAIN_FLAGS.fim] !== true) showEnd(api);
        },
      }),
      obj({ id: "quadro", place: "quadro", roots: hit("quadro"), material: "madeira", verb: () => V.quadro, act: (api) => api.read(quadro) }),
      obj({
        id: "shape",
        place: "sofa",
        roots: [deck, ...hit("shape")],
        material: "madeira",
        verb: () => V.shape,
        act: (api) => {
          if (tap.tap(clock) === "double") {
            pendingFlip = null;
            flip = reduced() ? null : { t: 0 };
            api.sfx("knock");
            return;
          }
          pendingFlip = { api, at: clock };
        },
      }),
      obj({ id: "allstar", place: "sofa", roots: hit("allstar"), material: "tecido", verb: () => V.allstar, act: (api) => speak(api, BIBLIA.allstar) }),
      obj({
        id: "radio",
        place: "sofa",
        // a antena faz a caixa da peça inteira 27 cm: o alvo é o corpo (a caixa de acerto filha do rádio, que some junto)
        roots: hit("radio"),
        material: "metal",
        verb: () => V.radio,
        enabled: (s) => !has(s, "radio"),
        act: (api) => {
          give(api, "radio");
          living.radio.root.visible = false;
          speak(api, OBJETOS.radio);
        },
      }),
      obj({ id: "sofa", place: "sofa", roots: hit("sofa"), material: "tecido", verb: () => V.sofa, act: (api) => {
        api.sit?.(true, SOFA_SEATED_LOOK, SOFA_FRONT);
        speak(api, OBJETOS.sofa);
      } }),
      obj({
        id: "muda",
        place: "janela",
        roots: hit("muda"),
        material: "ceramica",
        verb: () => V.muda,
        act: (api) => {
          const s = api.save.get();
          if (flagOn(s, FLAGS.regou)) return speak(api, OBJETOS.mudaUmida);
          if (!has(s, "regador")) {
            speak(api, BIBLIA.muda);
            speak(api, OBJETOS.mudaSemRegador);
            return;
          }
          setFlag(api, FLAGS.regou);
          api.sfx("knock");
          speak(api, OBJETOS.mudaRegada);
        },
      }),
      obj({
        id: "regador",
        place: "janela",
        roots: hit("regador"),
        material: "metal",
        verb: () => V.regador,
        enabled: (s) => !has(s, "regador"),
        act: (api) => {
          give(api, "regador");
          fixtures.can.root.visible = false;
          speak(api, OBJETOS.regador);
        },
      }),
      obj({ id: "janela", place: "janela", roots: hit("janela"), material: "vidro", verb: () => V.janela, act: (api) => speak(api, RASCUNHO.janela) }),
      obj({ id: "vitrine", place: "vitrine", roots: hit("vitrine"), material: "vidro", verb: () => V.vitrine, act: (api) => speak(api, OBJETOS.vitrine) }),
      obj({ id: "placa", place: "vitrine", roots: hit("placa"), material: "metal", verb: () => V.placa, act: (api) => speak(api, BIBLIA.placa) }),
      obj({ id: "porta-porao", place: "porta-porao", roots: [walls.basementDoor.root], material: "madeira", verb: () => V.porao, act: (api) => {
        api.sfx("knock");
        speak(api, RASCUNHO.porao);
      } }),
    ];

    let buzzed = false;
    let buzzT = -1;
    const seatRest = parts.seat.position.clone();
    const instance: LayerInstance = {
      light,
      places: HOTEL_GRAPH,
      catalog: {
        docs: [carta, diario, livro, noteDoc],
        messages: (s) => {
          if (!flagOn(s, FLAGS.celular)) return [];
          const hints = MAIN_HINTS.slice(0, readMain(s).hints).map((text, i) => ({ id: `dica-${i + 1}`, from: OBJETOS.smsFrom, at: OBJETOS.smsAt, text }));
          return [{ id: "bem-vindo", from: OBJETOS.smsFrom, at: OBJETOS.smsAt, text: BIBLIA.sms }, ...hints];
        },
      },
      colliders: HOTEL_COLLIDERS,
      surfaces: HOTEL_SURFACES,
      objects,
      phoneReady: (s) => readMain(s).phoneTaken,
      debug: { lockDigits: () => (padlock.wheels.parent ? visibleDigits(ctx.three, padlock.wheels, ctx.camera) : null) },
      optional: {
        id: CLOCK_KEY,
        hints: CLOCK_HINTS,
        given: (s) => readClock(s).hints,
        steps: (s) => clockSteps(readClock(s)),
        solved: (s) => clockPuzzle.solved(readClock(s)),
        forced: (s) => readClock(s).forced,
        ready: clockSeen,
        voice: RADIO_LABEL,
        hint: () => dispatchClock({ save: ctx.save, say: ctx.say, sfx: (n) => ctx.audio.sfx(n) }, { type: "hint" }),
      },
      puzzle: {
        id: MAIN_KEY,
        hints: MAIN_HINTS,
        given: (s) => readMain(s).hints,
        steps: (s) => mainSteps(readMain(s)),
        solved: (s) => mainPuzzle.solved(readMain(s)),
        hint: () => dispatch({ save: ctx.save, say: ctx.say, sfx: (n) => ctx.audio.sfx(n), examine() {}, read() {} }, { type: "hint" }),
      },
      enter(save) {
        // o estado salvo: o celular e o rádio já pegos, o regador, o leitor aceso
        if (flagOn(save, FLAGS.celular)) parts.seat.visible = false;
        if (has(save, "radio")) living.radio.root.visible = false;
        if (has(save, "regador")) fixtures.can.root.visible = false;
        if (readMain(save).doorOpen) openNorth(null);
        const c = readClock(save);
        padlock.setAngles(wheelTarget);
        if (c.drawerOpen) openDrawer(false);
        if (c.keyTaken) winding.key.visible = false;
        if (c.wound) openHatch(false, c);
        relic.setClean(!c.forced);
        ctx.scene.add(root);
        root.updateMatrixWorld(true);
      },
      update(dt, t) {
        clock += dt;
        built.blockout?.sync();
        // o celular vibra no balcão aos ~30 s, se ninguém o pegou (gancho; some com o celular na mão)
        if (!buzzed && clock >= BUZZ_AT_S && parts.seat.visible && !flagOn(ctx.save.get(), FLAGS.celular)) {
          buzzed = true;
          buzzT = 0;
          ctx.audio.sfx("buzz");
        }
        if (buzzT >= 0) {
          buzzT += dt;
          parts.seat.position.x = seatRest.x + (reduced() ? 0 : Math.sin(buzzT * 90) * 0.0012 * Math.max(0, 1 - buzzT / 0.9));
          if (buzzT > 0.9) {
            buzzT = -1;
            parts.seat.position.x = seatRest.x;
          }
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
        // pêndulo: depois da corda balança para sempre (a amplitude sobe em 1,5 s)
        if (anim.hatch.to === 1) {
          anim.swing = Math.min(1, anim.swing + dt / 1.5);
          clockParts.pendulum.rotation.z = Math.sin((t / PENDULUM_PERIOD) * Math.PI * 2) * PENDULUM_AMP * anim.swing * (reduced() ? 0.4 : 1);
        }
        // viu o relógio ou a gaveta (de frente, perto, por um tempo): a escada do rádio passa a correr
        if (seenFor >= 0 && !clockSeen(ctx.save.get())) {
          const cam = ctx.camera;
          cam.getWorldDirection(fwd);
          let looking = false;
          for (const aim of [clockAim, drawerAim]) {
            toAim.subVectors(aim, cam.position);
            const dist = toAim.length();
            if (dist <= SEEN_REACH && toAim.normalize().dot(fwd) >= SEEN_COS) looking = true;
          }
          seenFor = looking ? seenFor + dt : 0;
          if (seenFor >= SEEN_AFTER_S) {
            seenFor = -1;
            ctx.save.patch({ flags: { [SEEN_FLAG]: true } });
          }
        }
        if (swing) {
          swing.t = Math.min(1, swing.t + dt / NORTH_OPEN_S);
          setSwing(swing.t * swing.t * (3 - 2 * swing.t));
          if (swing.t >= 1) swing = null;
        }
        if (pendingEnd) {
          pendingEnd.wait -= dt;
          if (pendingEnd.wait <= 0) {
            const { api } = pendingEnd;
            pendingEnd = null;
            showEnd(api);
          }
        }
        const amp = reduced() ? 0.2 : 1;
        // a lâmpada que ele pendurou balança devagar (sombras que respiram)
        // respiração da lâmpada (sem Math.random: a foto com o tempo preso é reproduzível)
        const dip = Math.sin(t * 2.3) * Math.sin(t * 7.1) > 0.92 ? 0.84 : 1;
        const breath = dip * (1 + Math.sin(t * 13) * 0.012);
        if (ctx.hd) {
          // alta fidelidade: a luz da lâmpada está assada; ela não balança, mas respira pelo peso do grupo A
          ctx.hd.light.uGroupA.value.setScalar(breath);
        } else {
          lampPivot.rotation.z = Math.sin(t * 0.7) * 0.04 * amp;
          lampPivot.rotation.x = Math.sin(t * 0.5 + 1) * 0.028 * amp;
          lamp.intensity = baseIntensity * breath;
        }
        // a névoa do lago passa diante da janela
        mist.offset.x = (t * 0.006 * amp) % 1;
        water?.update(t);
        // shape: um E sozinho vira (depois da janela do toque duplo); o kickflip gira a tábua inteira e a devolve à parede
        if (pendingFlip && clock - pendingFlip.at >= 0.4) {
          const { api } = pendingFlip;
          pendingFlip = null;
          flipDeck(api);
        }
        if (flip) {
          flip.t += dt / KICKFLIP_S;
          const k = Math.min(1, flip.t);
          const e = k * k * (3 - 2 * k);
          deck.rotation.x = rest.x + Math.PI * 2 * e;
          deck.position.z = rest.z + 0.12 * Math.sin(Math.PI * k);
          if (k >= 1) {
            flip = null;
            deck.rotation.x = rest.x;
            deck.position.z = rest.z;
          }
        }
        // placa: parado diante dela por 2 s, o mundo vira gravura; ao sair, volta
        const cam = ctx.camera;
        const moved = Number.isFinite(last.x) ? Math.hypot(cam.position.x - last.x, cam.position.y - last.y, cam.position.z - last.z) : Infinity;
        const turned = Number.isFinite(last.yaw) ? Math.hypot(cam.rotation.y - last.yaw, cam.rotation.x - last.pitch) : Infinity;
        last.x = cam.position.x;
        last.y = cam.position.y;
        last.z = cam.position.z;
        last.yaw = cam.rotation.y;
        last.pitch = cam.rotation.x;
        cam.getWorldDirection(fwd);
        toPlaque.subVectors(plaque, cam.position);
        const ground = Math.hypot(toPlaque.x, toPlaque.z);
        const looking = ground <= GAZE_REACH && toPlaque.normalize().dot(fwd) >= GAZE_COS;
        const want = gaze.update(dt, looking, moved, turned);
        if (want !== engraved) {
          engraved = want;
          if (want) ctx.post.mode(0);
          else ctx.post.mode(1);
        }
      },
      exit() {
        engraved = false;
        gaze.reset();
        ctx.post.reset();
        return {};
      },
      dispose() {
        root.removeFromParent();
      },
    };
    return instance;
  },
};
