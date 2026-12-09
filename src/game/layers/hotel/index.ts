import type * as THREE from "three";
import { createMaker } from "../../render/kit";
import { ANTESSALA_LIGHT } from "../antessala/hd";
import { lightUpRoom } from "../hdLight";
import type { Doc, InteractiveObject, Layer, LayerInstance } from "../types";
import { HOTEL_COLLIDERS, HOTEL_PLACES, HOTEL_SURFACES } from "./places";
import { visibleDigits } from "../antessala/models/padlock";
import type { Ep1Action } from "./episode";
import { debugEnabled } from "../../runtime/debug";
import { createDogRig } from "./dogRig";
import { CLOCK_TALL } from "./pieces/walls";
import { createHotelPlay, docs, readClose } from "./play";
import { buildBus } from "./pieces/bus";
import { createPrologue } from "./prologue";
import { ARRIVAL_FLAG, BUS_DOCS, clockTime, fechoDoc, PROLOGUE_FLAG } from "./story";
import { nightOf } from "../../save/nights";
import { CHEGADA, FALAS } from "./texts";
import { buildHotelScene } from "./scene";
import { HOTEL_ENV_AT, HOTEL_FOG } from "./fog";
import { BOUNCE, buildHotelLights } from "./lights";
import { HOTEL_FLOOR } from "./floor";
import { createHotelLife, lifeDebug, type OutsidePaint } from "./life";

/**
 * Camada `hotel`: o térreo do Episódio 1 (portaria, copa, varanda), só na alta fidelidade. T3 monta as peças; o jogo do
 * episódio entra no T5: o redutor em `episode.ts`, os objetos e o estado visual em `play.ts`. Abre por debug com
 * `?jogo=1&debug=1&camada=hotel` (o motor sobe em alta fidelidade sozinho para esta camada).
 */


export const HOTEL_LIGHT_URL = "/game/hotel/sala.light.bin";
const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const hotelLayer: Layer = {
  id: "hotel",
  manifest: { id: "hotel", textures: [], models: [], audio: [], budget: { triangles: 300_000, textureBytes: 256 * 1024 * 1024 } },
  async load(ctx, signal, own) {
    signal.throwIfAborted();
    if (!ctx.hd) throw new Error("hotel: a camada só existe na alta fidelidade");
    const root: THREE.Group = new ctx.three.Group();
    root.name = "camada-hotel";
    const maker = createMaker(ctx.three, ctx.kit, own, "hotel");
    const step = async () => {
      await yieldFrame();
      signal.throwIfAborted();
    };
    const scene = await buildHotelScene(maker, root, step);
    // F1: onde o vapor nasce e o lá fora que o relâmpago clareia, lidos antes de o lote levar as malhas
    const lifeAnchors = lifeAnchorsOf(ctx.three, root, scene);
    scene.finish();
    const light = await lightUpRoom(ctx.three, ctx.hd, root, own, signal, { prefix: "hotel", url: HOTEL_LIGHT_URL, spec: ANTESSALA_LIGHT });
    // o fogareiro da copa só acende com o café (T5)
    ctx.hd.light.uGroupS.value.z = 0;
    // a copa vista da portaria estourava (lâmpada nua forte demais para a sala sem material): mais baixa, como luz de fundo
    ctx.hd.light.uGroupS.value.y = 0.5;
    signal.throwIfAborted();
    // o Vigia (T5c): modelo do T1 no degrau B, guiado pelo cérebro do episódio
    const dogRig = await createDogRig(ctx, own, root, { graph: HOTEL_PLACES, colliders: HOTEL_COLLIDERS, clockAt: { x: CLOCK_TALL.x, z: CLOCK_TALL.z } });
    signal.throwIfAborted();
    const play = createHotelPlay(
      ctx,
      scene,
      {
        bark: () => {
          dogRig?.bark();
          ctx.audio.sfx("latido");
          play.say({ text: FALAS.latido, kind: "sound" });
        },
        // o último cigarro (D11, emenda 5): a cena se monta por camadas: lugar × chuva × café × o cachorro
        cigarette: (o) => cigaretteScene(o),
      },
      dogRig,
      { root },
    );
    // o ônibus do prólogo (longe da casa, luz em tempo real só enquanto se está nele)
    const bus = buildBus(maker, ctx.hd.kit);
    bus.light.visible = false;
    // o ônibus só existe no prólogo: fora dele não é desenhado (são ~50 malhas longe da casa, no quadro, no espelho e na sombra)
    bus.root.visible = false;
    root.add(bus.root);
    // M3: a direta da lâmpada e da lua é de luzes reais (sombra, brilho); o assado fica com o rebatimento
    const lights = buildHotelLights(ctx.three);
    root.add(lights.root);
    // F1: a vida (chuva no vidro e lá fora, relâmpago, vapor, poeira), com o trovão do áudio
    const q = typeof window === "undefined" ? "" : window.location.search;
    const life = createHotelLife(ctx.three, lifeAnchors.at, lifeAnchors.outside, { debug: debugEnabled(q) ? lifeDebug(q) : undefined });
    root.add(life.root);
    own.add(() => life.dispose());
    const offThunder = ctx.audio.onThunder?.((s) => life.strike(s));
    if (offThunder) own.add(offThunder);
    /** O tempo do prólogo (ele manda na chuva até o jogo começar). */
    let prologueWeather: "cigarras" | "silencio" | "chuva" = "cigarras";
    let lamp = 1;
    const prologue = createPrologue({
      say: (text, kind, label) => play.say({ text, kind, label }),
      fade: (v, s) => ctx.post.fade(v, s),
      weather: (w) => {
        prologueWeather = w;
        ctx.audio.weather(w);
      },
      travel: (place) => {
        bus.light.visible = bus.root.visible = place.startsWith("onibus");
        if (place === "varanda") play.prologueClock(false);
        ctx.travel?.(place);
      },
      // descer do ônibus andando pelo corredor; chegou (ou desistiu), o fade da porta começa
      walk: (place) => {
        if (!ctx.walk) return prologue.atDoor();
        void ctx.walk(place).then(() => prologue.atDoor());
      },
      sfx: (n) => ctx.audio.sfx(n),
      lamp: (v) => (lamp = v),
      bark: () => {
        dogRig?.bark();
        ctx.audio.sfx("latido");
        play.say({ text: FALAS.latido, kind: "sound" });
      },
      done: () => {
        const s = ctx.save.get();
        ctx.save.patch({ flags: { ...s.flags, [PROLOGUE_FLAG]: true } });
      },
    });
    // a carta e o mapa se leem de perto (a câmera vai até o papel; E abre o leitor limpo); lidos os dois, a ponte vem logo
    const busRead = (id: "carta" | "mapa", root: THREE.Object3D, doc: Doc): InteractiveObject["act"] => (api) => {
      prologue.read(id);
      readClose(api, ctx.three, ctx.camera, { id, root, label: doc.title, doc: () => doc });
    };
    play.objects.push(
      { id: "carta", place: "onibus-banco", roots: [bus.letter], material: "papel", verb: () => "ler a carta", enabled: () => prologue.stage() === "onibus", act: busRead("carta", bus.letter, BUS_DOCS.carta) },
      { id: "mapa", place: "onibus-banco", roots: [bus.map], material: "papel", verb: () => "abrir o mapa", enabled: () => prologue.stage() === "onibus", act: busRead("mapa", bus.map, BUS_DOCS.mapa) },
      {
        id: "cordinha",
        place: "onibus-banco",
        roots: [bus.cordHit],
        material: "tecido",
        verb: () => "puxar a cordinha",
        hold: { seconds: 0.6, verb: "puxar a cordinha" },
        enabled: () => prologue.stage() === "onibus",
        act: () => prologue.pull(),
      },
    );
    // a cena do cigarro por camadas (spec §7, emenda 5): o que se ouve e o que o mundo faz; a completa (varanda, chuva,
    // café, o Vigia confiando) baixa o resto do mundo por um tempo e ele deita encostado na cadeira
    let hushFor = 0;
    function cigaretteScene(o: { where: "portaria" | "copa" | "varanda"; rain: boolean; coffee: boolean; dog: boolean }) {
      const lines: string[] = ["[a chama do isqueiro; a brasa acende]"];
      if (o.where === "varanda") lines.push(o.rain ? "[a chuva no telhado da varanda]" : "[o vale escuro; as cigarras]");
      else if (o.where === "copa") lines.push("[a fumaça sobe reta na luz da copa]");
      else lines.push("[a fumaça sobe reta na luz do balcão]");
      if (o.coffee) lines.push("[o café ainda quente na outra mão]");
      if (o.dog) lines.push(o.where === "varanda" ? "[o Vigia deita encostado na cadeira]" : "[o Vigia olha a brasa]");
      for (const text of lines) play.say({ text, kind: "sound" });
      if (o.where === "varanda" && o.rain && o.coffee && o.dog) {
        ctx.audio.hush(true);
        hushFor = 40;
      }
    }
    // pular o prólogo (spec §4: as cenas se pulam): segurar Enter por um segundo, sem rótulo
    let enterHeld = -1;
    // o isqueiro (sentado na varanda): cada E é uma riscada da pedra. Na captura e sem deixar o E seguir: o mesmo E, no
    // teclado do jogo, levantaria a pessoa da cadeira (sentado, E "levantar") e desarmaria o isqueiro na 2ª riscada.
    const onStrike = (e: KeyboardEvent) => {
      if (e.code !== "KeyE" || !play.lighterArmed()) return;
      e.stopImmediatePropagation();
      if (!e.repeat) play.strike();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Enter" && e.code !== "NumpadEnter") return;
      if (e.type === "keydown" && !e.repeat && (prologue.stage() !== "jogo" || arrival >= 0)) enterHeld = 0;
      if (e.type === "keyup") enterHeld = -1;
    };
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", onStrike, true);
      window.addEventListener("keydown", onKey);
      window.addEventListener("keyup", onKey);
      own.add(() => {
        window.removeEventListener("keydown", onStrike, true);
        window.removeEventListener("keydown", onKey);
        window.removeEventListener("keyup", onKey);
      });
    }
    // o fecho (spec §4, espinha: sem jardim alagado): a porta abre, escurece e vem o cartão; depois, continuar andando
    let ending = -1;
    let pendingPrologue: "prologo" | "onibus" | null = null;
    /** A chegada da noite 2 (segundos desde o começo; −1 = parada). Enter segurado pula, como o prólogo. */
    let arrival = -1;
    const ARRIVAL_STEP = 7;
    const endArrival = () => {
      arrival = -1;
      ctx.post.fade(1, 0.8);
      const s = ctx.save.get();
      ctx.save.patch({ flags: { ...s.flags, [ARRIVAL_FLAG]: true } });
    };
    play.setEnd(() => (ending = 0));
    // a pessoa vista pelo cachorro: parada há quanto tempo, sentada (o olho baixo)
    const eye = new ctx.three.Vector3();
    const lastEye = new ctx.three.Vector3(Infinity, 0, 0);
    let still = 0;
    const instance: LayerInstance = {
      light,
      places: HOTEL_PLACES,
      moves: { crouch: true, peek: true, flash: true },
      colliders: HOTEL_COLLIDERS,
      surfaces: HOTEL_SURFACES,
      objects: play.objects,
      debug: {
        lockDigits: () => visibleDigits(ctx.three, scene.padlock.wheels, ctx.camera),
        game: () => ({ ...play.state(), visual: play.debug(), dog: dogRig?.state() ?? null, prologue: prologue.stage(), life: life.debug() }),
        gameAct: (a) => {
          // F1: `__cripta.gameAct({ type: "raio" })` faz cair um raio agora
          if ((a as { type?: string }).type === "raio") return life.strike(1);
          play.dispatch(a as Ep1Action);
        },
      },
      catalog: { docs: [docs.cartao, docs.rondas, docs.mestra, docs.bilhete] },
      enter(save) {
        play.enter(save);
        // primeira vez no episódio: o prólogo (04:43 na portaria, depois o ônibus); `?prologo=0` pula e
        // `?prologo=onibus` começa no ônibus (os dois só com o debug ligado)
        const q = typeof window === "undefined" ? "" : window.location.search;
        const forced = debugEnabled(q) ? new URLSearchParams(q).get("prologo") : null;
        // começa no 1º quadro: a sessão põe o jogador no lugar salvo depois do `enter` (o ônibus teleporta)
        if (!save.flags[PROLOGUE_FLAG] && forced !== "0") pendingPrologue = forced === "onibus" ? "onibus" : "prologo";
        // a noite 2 em diante: a chegada (sem ônibus; o prólogo é só do 1)
        if (nightOf(save) >= 2 && !save.flags[ARRIVAL_FLAG]) arrival = 0;
        ctx.scene.add(root);
        root.updateMatrixWorld(true);
        // a atmosfera da prova B (M1): névoa da lâmpada e do luar, reflexo da sala
        ctx.hd?.fog?.(HOTEL_FOG);
        ctx.hd?.env?.(HOTEL_ENV_AT);
        // o piso molhado depois da captura (o espelho não entra no reflexo da sala)
        ctx.hd?.wetFloor?.(HOTEL_FLOOR);
      },
      update(dt, t) {
        play.update(dt, t);
        if (pendingPrologue) {
          if (pendingPrologue === "prologo") play.prologueClock(true);
          prologue.start(pendingPrologue);
          pendingPrologue = null;
        }
        if (hushFor > 0) {
          hushFor -= dt;
          if (hushFor <= 0) ctx.audio.hush(false);
        }
        if (enterHeld >= 0) {
          enterHeld += dt;
          if (enterHeld >= 1) {
            enterHeld = -1;
            if (arrival >= 0) endArrival();
            else prologue.skip();
          }
        }
        prologue.update(dt);
        // a condução: no ônibus o halo chama a carta, o mapa e a cordinha; no hotel, o próximo ponto do episódio
        const beat = prologue.busBeat();
        play.guide({
          on: prologue.stage() === "jogo" && arrival < 0 && ending < 0,
          target: prologue.stage() === "onibus" ? (beat === "carta" ? bus.letter : beat === "mapa" ? bus.map : beat === "cordinha" ? bus.cordHit : null) : undefined,
        });
        if (arrival >= 0) {
          const before = arrival;
          arrival += dt;
          if (before === 0) {
            ctx.post.fade(0, 0.01);
            ctx.travel?.("varanda");
            ctx.post.fade(1, ctx.reducedMotion?.() ? 0.3 : 3);
          }
          const i = Math.floor(arrival / ARRIVAL_STEP);
          if (i !== Math.floor(before / ARRIVAL_STEP) || before === 0) {
            if (i < CHEGADA.length) play.say({ text: CHEGADA[i], kind: "sound" });
            else endArrival();
          }
        }
        bus.road.offset.x = (t * 0.35) % 1;
        if (ending >= 0) {
          const before = ending;
          ending += dt;
          if (before < 1.5 && ending >= 1.5) ctx.post.fade(0, 2);
          if (before < 4 && ending >= 4) {
            ctx.read?.(fechoDoc(play.state(), clockTime(play), ctx.newNight ? () => ctx.newNight?.() : undefined));
            play.endShown();
            ctx.post.fade(1, 2);
            ending = -1;
          }
        }
        if (dogRig) {
          ctx.camera.getWorldPosition(eye);
          still = eye.distanceTo(lastEye) < 0.01 ? still + dt : 0;
          lastEye.copy(eye);
          const save = ctx.save.get();
          const e = play.state();
          const events = dogRig.update({ player: save.place ?? "entrada", sitting: eye.y < 1.25, still, trust: e.trust, bowl: e.bowl, clock: e.clock, rain: e.rain }, dt, t);
          for (const event of events) play.dispatch({ type: "dog", event });
        }
        // a lâmpada âmbar respira pelo peso do grupo A (a luz dela está assada)
        const dip = (Math.sin(t * 2.3) * Math.sin(t * 7.1) > 0.92 ? 0.84 : 1) * (1 - play.blink(dt)) * lamp;
        // M1 (comparação noturna com a Antessala completa): a lâmpada acende o teto e as paredes, não só o balcão
        const breathe = dip * (1 + Math.sin(t * 13) * 0.012);
        const reduced = ctx.reducedMotion?.() ?? false;
        const ep = play.state();
        const raining = prologue.stage() === "jogo" ? ep.rain : prologueWeather === "chuva";
        const { flash } = life.update(dt, t, { raining, coffee: ep.coffee, lamp: dip, level: ctx.hd?.level?.() ?? "alto", reduced });
        ctx.hd?.light.uGroupA.value.setScalar(BOUNCE.A * breathe);
        // o relâmpago: o luar assado (janela, copa, varanda) e a névoa da janela sobem junto com a lua (prova: 34 → 184)
        ctx.hd?.light.uGroupB.value.setScalar(BOUNCE.B * (1 + flash * 3));
        lights.update(breathe, 1 + flash * 4.4, t, reduced, flash);
        // apagada a lâmpada (o apagão), o olho abre devagar (prova B2: exposição 1,9× no escuro)
        ctx.hd?.dark?.(lamp < 0.3);
        scene.mist.offset.x = (t * 0.006) % 1;
      },
      exit: () => ({}),
      dispose() {
        ctx.hd?.fog?.(null);
        ctx.hd?.env?.(null);
        ctx.hd?.wetFloor?.(null);
        ctx.hd?.dark?.(false);
        play.dispose();
        dogRig?.dispose();
        root.removeFromParent();
      },
    };
    return instance;
  },
};

/** Onde o vapor da copa nasce (o alto da chaleira, do coador do bule e da caneca) e os materiais do lá fora pintado. */
function lifeAnchorsOf(T: typeof THREE, root: THREE.Group, scene: Awaited<ReturnType<typeof buildHotelScene>>) {
  root.updateMatrixWorld(true);
  const box = new T.Box3();
  const top = (o: THREE.Object3D, lift: number): [number, number, number] => {
    box.setFromObject(o);
    const c = box.getCenter(new T.Vector3());
    return [c.x, box.max.y + lift, c.z];
  };
  const outside: OutsidePaint[] = [];
  for (const name of ["lago", "nevoa", "ceu"]) {
    const mesh = root.getObjectByName(name) as THREE.Mesh | undefined;
    const mat = mesh?.material as OutsidePaint["mat"] | undefined;
    if (!mat || Array.isArray(mat)) continue;
    // o opaco sem luz da alta fidelidade é emissivo; o transparente é cor
    const key = (mat as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial ? "color" : "emissive";
    const c = mat[key];
    if (c) outside.push({ mat, key, base: c.clone() });
  }
  return { at: { kettle: top(scene.copa.kettle, 0.01), pot: top(scene.copa.clothFilter, 0.0), mug: top(scene.copa.cleanMug, 0.0) }, outside };
}
