import { soundEngine } from "@/interaction/sound/engine";
import { createGameAudio } from "../audio/game-audio";
import { combineOverrides, createOwnerSampleBank } from "../audio/ownerSamples";
import { createStepSampleBank } from "../audio/samples";
import { bindInput, type InputBinding } from "../input/adapters";
import { keyLabels, loadLayoutMap, type KeyNames, type LayoutMap } from "../input/keyLabels";
import { createPointerMode } from "../input/pointerMode";
import { isRelease, type Action } from "../input/actions";
import { browserEnv, createMemoryStore } from "../memory/store";
import { createHesitationTracker, createPlaceClock, memId } from "../memory/track";
import { createExamine, type Examine } from "../interaction/examine";
import { createFocus, type Focus } from "../interaction/focusPanel";
import { createInteraction, type Interaction, type InteractionUi } from "../interaction/interaction";
import { createAnnouncer, TOUCH_SLOP_PX, type PromptModel } from "../interaction/targeting";
import { createLayerRunner, type LayerRunner } from "../layers/loader";
import { layerEntry, layerForPath } from "../layers/route";
import { nextNight } from "../save/nights";
import type { ActApi, Doc, GameCtx, InteractiveObject, Layer, LayerPuzzle, Line, SiteInfo } from "../layers/types";
import { createPlayer, type Player } from "../player/controller";
import type { PhoneKey } from "../player/phone";
import { disconnectGame } from "../save/disconnect";
import { createSaveStore, type SaveApi } from "../save/store";
import { debugEnabled, installDebug, layerShot, phoneKindFrom } from "./debug";
import { maxDtFromSearch } from "./clock";
import { levelFromSearch } from "./level";
import { loadLight } from "../render/light/load";
import { createEngine, type Engine } from "./engine";
import { ROTATE_FLAG, shouldInviteRotate } from "./fov";
import { motionReduced } from "./motion";
import { createPostControl } from "./post";
import { createHintDriver, HINT_TIMING, hintClockRuns, hintGapFrom, type HintDriver } from "./hints";
import { announcePanels } from "./announcePanels";
import { createPauseGate, letGo, worldFreeze } from "./pause";
import { createPanels, type PanelsUi } from "./panels";
import { createSeatWatch } from "./seat";
import { createPhoneFlow, readFlag, type PhoneUi } from "./phone";
import { createSettingsApplier } from "./settingsApply";
import type { PhoneAction } from "../shell/phone-menu";
import type { Settings } from "../save/schema";
import { memoryView } from "../interaction/oddities";

/**
 * Sessão do jogo aberto (fora do React, carregada por `import()` com o three): engine, save, debug, a camada pelo
 * runner da T7, o jogador e a entrada. O shell só desenha o que a sessão manda (`SessionUi`) e repassa os cliques.
 *
 * Fluxo: engine → debug → camada pelo runner →
 * jogador no lugar salvo (ou na entrada) → entrada ligada → `engine.start()` (compileAsync com a sala e as mãos já
 * na cena) → "live". Falha de carga: "a porta emperrou" + tentar de novo (`retry`), sem derrubar o engine.
 * Qualquer erro depois que o engine existe (jogador, entrada, debug, compile) descarta TUDO antes de subir: o
 * contexto WebGL e o slot do orçamento nunca ficam presos.
 */

/** Marcas de tempo da abertura (medição de base da T13): `performance.getEntriesByName("cripta:...")`. */
const mark = (name: string) => {
  try {
    performance.mark(`cripta:${name}`);
  } catch {
    /* sem Performance API: só não mede */
  }
};

/** `lost`: o contexto WebGL caiu (celular em segundo plano); a casca oferece "continuar" (recria do save). */
export type SessionStatus = "loading" | "live" | "failed" | "stuck" | "lost";
export type { ExamineInfo, PlaceItem } from "./panels";

export type SessionUi = Omit<InteractionUi, "announce"> &
  PanelsUi &
  PhoneUi & {
    status(s: SessionStatus): void;
    /** O navegador devolveu o contexto perdido: a casca segue o mesmo caminho do "continuar". */
    restored(): void;
    /** Troca de camada (E1): a casca reabre a sessão a partir do save, sem contar como recuperação de contexto. */
    relaunch(): void;
    paused(on: boolean): void;
    /** O mundo parou ou voltou (aba escondida ou "pausado", controles R17): a fila de legendas para junto. */
    hold(on: boolean): void;
    say(line: Line): void;
    /** Texto para a região viva (leitor de tela, controles R22), já no ritmo certo. */
    announce(text: string): void;
    /** O modo de entrada dos rótulos: `true` = dedo (controles R26). */
    pointer(coarse: boolean): void;
    /** Nomes das teclas pelo layout real e pela predefinição (controles R27). */
    keys(names: KeyNames): void;
    /** Sentou (`true`) ou levantou. */
    seated(on: boolean): void;
    /** Celular em pé: o convite a girar o aparelho (uma vez por save, sem bloquear). */
    rotateInvite(): void;
  };

export type Session = {
  retry(): void;
  /** Fecha o exame pelo botão da casca (gesto: o mouse pode travar de novo aqui). */
  closeExamine(): void;
  /** Fecha o painel de foco pelo botão da casca (toque; gesto: o mouse pode travar de novo aqui). */
  closeFocus(): void;
  /** Fecha o leitor pelo botão ou pelo botão direito sobre o diálogo (gesto: o mouse pode travar de novo aqui). */
  closeReader(): void;
  /** Celular: um passo do menu (setas, Enter, toque numa linha) vindo da casca. */
  phoneNav(a: PhoneAction): void;
  /** Celular: fechar pelo botão da casca. */
  closePhone(): void;
  /** Toque: o botão "levantar" da casca. */
  standUp(): void;
  /** Toque: abre o celular / a lista de lugares pelos botões da casca (só andando, sem painel). */
  openPhone(): void;
  openPlaces(): void;
  /** Alterna papel e texto limpo pelo botão do leitor. */
  toggleReader(): void;
  /** Escolha na lista (clique/Enter num botão: é gesto, então o mouse pode travar de novo aqui). */
  choosePlace(id: string): void;
  closePlaces(): void;
  /** "Desconectar": apaga save e memória do jogo (a chave de ativação fica) e sai do jogo. A sessão aberta não regrava nada. */
  disconnect(): void;
  dispose(): void;
};

// O save lê o localStorage a cada chamada (o store já trata a exceção de storage bloqueado).
const lazyStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
  removeItem: (key: string) => window.localStorage.removeItem(key),
  key: (index: number) => window.localStorage.key(index),
  get length() {
    return window.localStorage.length;
  },
};

// A marca de "mesma aba" da memória (B7): some ao fechar a aba, sobrevive ao recarregar.
const lazySession = {
  getItem: (key: string) => window.sessionStorage.getItem(key),
  setItem: (key: string, value: string) => window.sessionStorage.setItem(key, value),
  removeItem: (key: string) => window.sessionStorage.removeItem(key),
};

/** Tempo preso das fotos de referência (grão e balanço estáveis entre capturas). */
/** Fotos com ação (V0.2.3): segundos de jogo até a ação assentar (giro de até 0,9 s, painel 0,4 s, olho ~0,8 s). */
const SHOT_SETTLE_S = 1.5;
const FROZEN_T = 1;

/** Debug: `?debug=1&falha=camada` faz a primeira carga falhar (prova o "a porta emperrou" no e2e). */
function failingOnce(layer: Layer): Layer {
  let failed = false;
  return {
    ...layer,
    load(ctx, signal, own) {
      if (!failed) {
        failed = true;
        return Promise.reject(new Error("falha de teste (?falha=camada)"));
      }
      return layer.load(ctx, signal, own);
    },
  };
}

/** Debug: `?debug=1&falha=<nome>` (só o nome pedido). */
const debugFailure = (search: string, name: string) => debugEnabled(search) && new URLSearchParams(search).get("falha") === name;

export async function startSession(host: HTMLElement, ui: SessionUi, signal: AbortSignal, site?: SiteInfo): Promise<Session | null> {
  const search = window.location.search;
  const save: SaveApi = createSaveStore(lazyStorage, Date.now);
  // Memória do site (B7): só neste navegador, nunca em modo leitura. Foto de referência não é visita.
  const memory = createMemoryStore(lazyStorage, Date.now, {
    session: lazySession,
    env: () => browserEnv({ sound: soundEngine.isEnabled(), scares: save.get().settings.scares }),
  });
  if (!layerShot(window.location.search)) memory.visit();
  /** O aparelho (qualidade do engine, memória) é o da mídia; a entrada segue o último ponteiro usado (R26). */
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const pointer = createPointerMode(coarse, (c) => ui.pointer(c));
  ui.pointer(coarse);
  let layout: LayoutMap | null = null;
  const keyNames = () => keyLabels(save.get().settings.keyPreset, layout);
  const publishKeys = () => ui.keys(keyNames());
  publishKeys();
  const shot = layerShot(search);
  /** Movimento reduzido em vigor (ajuste do jogo ou sistema), lido na hora por quem anima. */
  const systemMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reducedMotion = () => motionReduced(save.get().settings.motion, systemMotion.matches);

  let engine: Engine | null = null;
  let runner: LayerRunner | null = null;
  let player: Player | null = null;
  let input: InputBinding | null = null;
  let interaction: Interaction | null = null;
  let examine: Examine | null = null;
  let focus: Focus | null = null;
  /** Escada de pistas do puzzle da camada (T12): o relógio só corre andando, sem painel. */
  let hints: HintDriver | null = null;
  let hintsOptional: HintDriver | null = null;
  /** Quadros em que a camada foi atualizada (debug: prova que a pausa para o mundo). */
  let layerUpdates = 0;
  let lastPrompt: PromptModel | null = null;
  let lost = false;
  let disposed = false;
  let enteredOnce = false;
  /** Camada em uso: prefixa os ids da memória (`a:balcao`). */
  let layerId: string = save.get().layer;
  let disconnected = false;
  /** Troca de camada em curso (E1): uma só por sessão; a próxima sessão nasce na camada nova. */
  let switching = false;
  const cleanups: (() => void)[] = [];
  /** Sentou/levantou: a trilha baixa e volta, e a casca mostra o "levantar" no toque (também quando o controlador levanta sozinho). */
  const seat = createSeatWatch((on) => {
    audio.hush(on);
    ui.seated(on);
  });
  /** Contexto perdido: o engine (canvas e slot) fica de pé só para ouvir a restauração; `teardown` o solta. */
  let heldEngine: Engine | null = null;

  /** Descarta o mundo (entrada, jogador, camada, debug, áudio), na ordem inversa; `keepEngine` poupa só o engine. */
  const closeWorld = (keepEngine: boolean) => {
    if (disposed) return;
    disposed = true;
    const steps = [
      () => input?.(),
      () => pointer.dispose(),
      () => interaction?.dispose(),
      () => examine?.dispose(),
      () => focus?.dispose(),
      () => seat.reset(),
      () => player?.dispose(),
      () => runner?.dispose(),
      ...cleanups.splice(0).reverse(),
      () => (keepEngine ? (heldEngine = engine) : engine?.dispose()),
    ];
    for (const step of steps) {
      try {
        step();
      } catch (error) {
        console.error("[jogo] erro ao fechar a sessão", error);
      }
    }
    input = null;
    interaction = null;
    examine = null;
    focus = null;
    player = null;
    runner = null;
    engine = null;
  };
  /** Descarta tudo, engine inclusive. Idempotente: pode vir do erro, da perda, do abort e do shell. */
  const teardown = () => {
    closeWorld(false);
    try {
      heldEngine?.dispose();
    } catch (error) {
      console.error("[jogo] erro ao fechar o engine perdido", error);
    }
    heldEngine = null;
  };
  const fail = () => {
    if (!signal.aborted && !disposed) ui.status("failed");
  };
  // Abortada (o "continuar" recria a sessão, ou o jogo fechou) com o contexto já perdido: o canvas e o slot do
  // engine perdido saem agora, antes de a sessão nova pedir o dela (o mundo já foi fechado na perda).
  signal.addEventListener(
    "abort",
    () => {
      try {
        heldEngine?.dispose();
      } catch (error) {
        console.error("[jogo] erro ao fechar o engine perdido", error);
      }
      heldEngine = null;
    },
    { once: true },
  );

  const created = await createEngine(host, {
    coarse,
    settings: save.get().settings,
    reduced: reducedMotion,
    signal,
    // T4: um caminho de render só, a alta fidelidade
    level: levelFromSearch(search, debugEnabled(search)),
    maxDt: maxDtFromSearch(search, debugEnabled(search)),
    // O loop já parou. O mundo é descartado já; o engine perdido só espera o "continuar" (ou a restauração do
    // navegador), que descarta a sessão inteira e cria outra do save, sem reaproveitar nada deste contexto.
    onLost: () => {
      if (lost || disposed) return;
      lost = true;
      // O aviso antes do descarte: a casca não fala com uma sessão já descartada.
      if (!signal.aborted) ui.status("lost");
      closeWorld(true);
    },
    onRestored: () => {
      if (!signal.aborted && lost) ui.restored();
    },
    // Erro persistente por quadro (30 seguidos): o loop já parou; mesmo caminho da perda (aviso + voltar ao site).
    onBroken: () => {
      fail();
      teardown();
    },
  });
  if (signal.aborted) {
    created?.dispose();
    return null;
  }
  if (!created) {
    fail();
    return null;
  }
  engine = created;
  const eng = created;
  mark("engine");

  // Áudio da sessão (T13): procedural, mudo sem som ligado no site / em modo leitura / antes do 1º gesto. Aba escondida
  // = suspende (o loop já para; o zumbido e o contexto dormem também).
  // Passos reais CC0 (V0.0.6): a banca só busca/decodifica com barramento de áudio (som ligado, 1º gesto); sem amostra, a receita toca.
  const stepSamples = createStepSampleBank();
  // Gravações do dono (F6, 07/12): o teclado e a chave na porta, pelo mesmo ponto de troca dos passos.
  const ownerSamples = createOwnerSampleBank();
  const audio = createGameAudio(save.get().settings.volume, combineOverrides(stepSamples.overrides, ownerSamples.overrides), undefined, (c) => {
    stepSamples.warm(c);
    ownerSamples.warm(c);
  });
  // A pausa única (R17): aba escondida (o celular bloqueado chega assim) ou "pausado" param o mundo e baixam o som.
  const gate = createPauseGate(() => mode(), worldFreeze({ audio, hold: (on) => ui.hold(on), interaction: () => interaction, player: () => player }));
  const onVisibility = () => {
    gate.setHidden(document.hidden);
    if (document.hidden) audio.suspend();
    else audio.resume();
  };
  document.addEventListener("visibilitychange", onVisibility);
  cleanups.push(() => {
    document.removeEventListener("visibilitychange", onVisibility);
    audio.dispose();
    stepSamples.dispose();
    ownerSamples.dispose();
  });
  const say = (line: Line) => ui.say(line);
  /** Região viva (R22): um ritmo só para o alvo, o que se pega e os painéis. */
  const announcer = createAnnouncer((text) => ui.announce(text));
  const panelUi = announcePanels(ui, (text) => announcer.push("event", text));
  /** Painéis abertos (lista de lugares, exame, leitor; o celular da T11 entra na mesma pilha). O modo é o do topo. */
  const panels = createPanels({
    ui: panelUi,
    save,
    player: () => player,
    interaction: () => interaction,
    examine: () => examine,
    focus: () => focus,
    input: () => input,
    layer: () => runner?.current() ?? null,
  });
  const mode = panels.mode;
  const reader = panels.reader;
  if (document.hidden) onVisibility();
  void loadLayoutMap(navigator).then((map) => {
    if (!map || disposed || signal.aborted) return;
    layout = map;
    publishKeys();
  });
  const applySettings = createSettingsApplier(
    {
      fov: (v) => eng.setFov(v),
      quality: (q) => eng.setQualitySetting(q),
      volume: (v) => audio.setVolume(v),
      player: (s: Settings) => {
        player?.updateSettings(s);
        publishKeys();
      },
    },
    save.get().settings,
  );
  /** Menu de pausa (o do celular, sem o aparelho; T4): mesma pilha; o Arquivo reabre o que já foi lido (`flags["lido:<id>"]`). */
  const phone = createPhoneFlow({
    panels,
    ui: { ...ui, phone: panelUi.phone },
    arrived: () => interaction?.arrived(),
    save,
    player: () => player,
    input: () => input,
    layer: () => runner?.current() ?? null,
    applySettings,
  });
  ui.settings(save.get().settings);
  /** Objeto cujo `act` está rodando (o exame herda o material dele para o som de pegar). */
  let acting: InteractiveObject | null = null;
  /** Lido: som de papel e a flag do menu de pausa (o leitor e a leitura em close, 06/12). */
  const noteRead = (doc: Doc) => {
    audio.paper();
    if (save.get().flags[readFlag(doc.id)] !== true) save.patch({ flags: { [readFlag(doc.id)]: true } });
  };
  const actApi: ActApi = {
    save,
    say,
    sfx: (name) => audio.sfx(name),
    examine: (o) => {
      if (acting) {
        audio.object(acting.material, "pick");
        memory.record({ type: "examine", id: memId(layerId, acting.id) });
      }
      panels.openExamine(o);
    },
    read: (doc, opts) => {
      noteRead(doc);
      panels.openReader(doc, opts?.clean ? { clean: true } : undefined);
    },
    noteRead,
    sit: (on, look, front) => {
      player?.setSeated(on, look, front);
      seat.update(on);
    },
    focus: (panel) => panels.openFocus(panel),
    // o fluxo do menu já avisa a entrada (solta o mouse) ao abrir
    menu: () => void phone.open(),
  };
  const post = createPostControl(eng);
  const ctx: GameCtx = {
    three: eng.three,
    scene: eng.scene,
    camera: eng.camera,
    kit: eng.kit,
    audio,
    say,
    save,
    post,
    site,
    memory: () => memoryView(memory.get()),
    reducedMotion,
    hd: eng.hd
      ? {
          kit: eng.hd.kit,
          light: eng.hd.light,
          loadLight: (url, sig) => loadLight(url, sig),
          fog: (spec) => eng.hd?.look.setFog(spec),
          env: (at) => eng.captureEnv?.(at),
          wetFloor: (spec) => eng.wetFloor?.(spec),
          dark: (on) => eng.hd?.look.setExposureGoal({ dark: on }),
          level: () => eng.hd?.look.info().level ?? "alto",
        }
      : undefined,
    travel: (place) => player?.placeAt(place),
    walk: (place) => player?.goTo(place) ?? Promise.resolve(false),
    read: (doc) => panels.openReader(doc),
    newNight: () => {
      if (switching || disposed) return;
      switching = true;
      post.fade(0, reducedMotion() ? 0.15 : 1.2);
      window.setTimeout(
        () => {
          if (signal.aborted) return;
          // troca o save inteiro (patch funde flags e puzzles; a noite nova não herda os da anterior)
          const next = nextNight(save.get());
          save.reset();
          save.patch(next);
          ui.relaunch();
        },
        reducedMotion() ? 180 : 1300,
      );
    },
    switchLayer: (layer, place) => {
      if (switching || disposed) return;
      switching = true;
      // escurece já; o save muda e a casca reabre o mundo depois do fade (movimento reduzido: corte curto)
      post.fade(0, reducedMotion() ? 0.15 : 0.6);
      const wait = reducedMotion() ? 180 : 700;
      window.setTimeout(() => {
        if (signal.aborted) return;
        save.patch({ layer, place });
        ui.relaunch();
      }, wait);
    },
  };

  const onAction = (a: Action) => {
    if (!player) return;
    if (mode() === "phone") return phone.handle(a);
    if (mode() !== "walk") {
      if (panels.handle(a)) return;
      // O celular (T11) trata as próprias teclas; soltar sempre chega.
      if (isRelease(a)) player.apply(a);
      return;
    }
    // "Pausado" (controles R17): nada de jogo age no mundo parado; abrir painel e soltar passam.
    if (!gate.admits(a)) return;
    if (a.type === "places") return panels.openPlaces();
    if (a.type === "phone") {
      phone.open();
      return;
    }
    if (a.type === "cycle") return interaction?.cycle();
    if (a.type === "look" || a.type === "turn" || a.type === "move") interaction?.userLooked();
    player.apply(a);
    if (a.type === "interact") {
      if (a.down) interaction?.press();
      else interaction?.release();
    }
  };

  /** Entra na camada; em sucesso cria o jogador e liga a entrada. Devolve se deu certo. */
  const enterLayer = async (): Promise<boolean> => {
    runner ??= createLayerRunner(ctx);
    // o hotel (episódio 1); a sala cinza (prova do motor) só por `?debug=1&camada=cinza` ou pela foto dela, em chunk próprio.
    const target = shot?.layer ?? layerForPath(window.location.pathname, search, debugEnabled(search), save.get().layer);
    const entry = layerEntry(save.get(), target);
    if (entry.kind === "fresh") save.reset();
    if (entry.kind !== "keep") save.patch(entry.patch);
    // foto de referência com estado (V0.2.3): a porta norte aberta entra no save antes da camada abrir
    if (shot?.flags) save.patch({ flags: { ...shot.flags } });
    const base =
      target === "cinza"
        ? (await import("../layers/cinza")).cinzaLayer
        : target === "ala"
          ? (await import("../layers/ala")).alaLayer
          : (await import("../layers/hotel")).hotelLayer;
    if (signal.aborted || disposed) return false;
    const layer = debugFailure(search, "camada") && !enteredOnce ? failingOnce(base) : base;
    layerId = layer.id;
    enteredOnce = true;
    const result = await runner.enter(layer, save.get());
    if (signal.aborted || disposed) return false;
    if (!result.ok) {
      if (result.reason === "failed") {
        console.error("[jogo] a camada não carregou", result.error);
        ui.status("stuck");
      }
      return false;
    }
    const inst = result.instance;
    // Assador (só desenvolvimento, `?assar=rascunho|final`): o import some do build de produção.
    if (process.env.NODE_ENV !== "production") {
      const quality = new URLSearchParams(search).get("assar");
      const light = inst.light;
      if ((quality === "rascunho" || quality === "final") && light) {
        (window as unknown as { __criptaBake?: Promise<unknown> }).__criptaBake = import("../render/bake/run").then(({ runBake }) => runBake(light, quality));
      }
    }
    // foto de referência: o pós também fica quieto (grão, dither, poeira da névoa e escala adaptativa presos)
    if (shot) eng.hd?.look.setStill(true);
    player = createPlayer(eng, inst, save.get().settings, {
      save: save.get,
      audio: ctx.audio,
      onFlashClick: () => audio.flashClick(),
      onPhoneKey: (key) => audio.phoneKey(key),
      phoneKind: phoneKindFrom(search),
      // Foto de referência: sem balanço nem respiração, quadro igual a cada execução.
      still: !!shot,
      onPlace: (id) => {
        if (id) save.patch({ place: id });
      },
      onAct: (o) => interaction?.activate(o),
    });
    examine = createExamine(eng, { reduced: () => player?.reduced ?? false });
    focus = createFocus({
      three: eng.three,
      scene: eng.scene,
      camera: eng.camera,
      kit: eng.kit,
      save,
      say,
      sfx: (n) => audio.sfx(n),
      setPose: (p) => player?.setFocusPose(p),
      reduced: () => player?.reduced ?? false,
      coarse: pointer.coarse,
      onClose: () => panels.closeFocus(),
      setExposure: (f) => eng.hd?.look.setExposureGoal({ focus: f }),
    });
    interaction = createInteraction({
      three: eng.three,
      camera: eng.camera,
      player,
      objects: inst.objects,
      save: save.get,
      act: (o) => {
        acting = o;
        try {
          o.act(actApi);
        } finally {
          acting = null;
        }
        // Forçar a saída (puzzle da camada, principal ou opcional): a memória anota uma vez por id de puzzle.
        for (const p of [inst.puzzle, inst.optional]) {
          const id = p?.id ?? layer.id;
          if (p?.forced?.(save.get()) && !memory.get().forced.includes(id)) memory.record({ type: "force", id });
        }
      },
      coarse: pointer.labelsCoarse,
      keyName: () => keyNames().interact,
      ui: {
        prompt: (p) => {
          lastPrompt = p;
          ui.prompt(p);
        },
        reticle: (r) => ui.reticle(r),
        notice: (n) => ui.notice(n),
        picked: (name) => ui.picked(name),
        announce: (kind, text) => announcer.push(kind, text),
      },
    });
    // Cada pista dada entra na memória do site, por id de puzzle (a escada em si não sabe dela).
    const counted = (puzzle: LayerPuzzle | undefined): LayerPuzzle | null =>
      puzzle
        ? {
            ...puzzle,
            hint: () => {
              puzzle.hint();
              memory.record({ type: "hint", id: puzzle.id ?? layer.id });
            },
          }
        : null;
    const mainPuzzle = counted(inst.puzzle);
    const optionalPuzzle = counted(inst.optional);
    const gap = hintGapFrom(search, debugEnabled(search));
    hints = mainPuzzle ? createHintDriver(mainPuzzle, save.get, gap ?? mainPuzzle.gap ?? HINT_TIMING, say) : null;
    hintsOptional = optionalPuzzle ? createHintDriver(optionalPuzzle, save.get, gap ?? optionalPuzzle.gap ?? HINT_TIMING, say) : null;
    // Debug: erro depois do jogador nascer (prova que nada vaza: engine, contexto, mãos).
    if (debugFailure(search, "jogador")) throw new Error("falha de teste (?falha=jogador)");
    const saved = save.get().place;
    const start = shot?.place ?? (saved && inst.places.places[saved] ? saved : "entrada");
    player.placeAt(start);
    // foto de referência com ação (V0.2.3): sentar no sofá, abrir o painel do cadeado
    const shotAct = shot?.act ? inst.objects.find((o) => o.id === shot.act) : undefined;
    if (shotAct) interaction.activate(shotAct);
    audio.room("calm");
    mark("layer");
    if (shot && shotAct) {
      // a ação anda no tempo do jogo (o giro ao sentar, a ida ao painel): o tempo só prende depois que ela assenta
      let waited = 0;
      const stop = eng.onFrame((dt) => {
        waited += dt;
        if (waited < SHOT_SETTLE_S) return;
        eng.freezeTime(FROZEN_T);
        stop();
      });
      cleanups.push(stop);
      eng.setQualitySetting(eng.info().hd.level);
    } else if (shot) {
      eng.freezeTime(FROZEN_T);
      // As fotos comparam pixel a pixel: o nível do aparelho fica preso.
      eng.setQualitySetting(eng.info().hd.level);
    }
    /** Ponto de cliente → NDC do palco. */
    const ndc = (cx: number, cy: number) => {
      const r = host.getBoundingClientRect();
      return { x: ((cx - r.left) / r.width) * 2 - 1, y: -((cy - r.top) / r.height) * 2 + 1, px: cx - r.left, py: cy - r.top };
    };
    /** O raio do dedo (R11): 22 px CSS convertidos para NDC; com mouse não há. */
    const slop = () => {
      if (!pointer.coarse()) return undefined;
      const r = host.getBoundingClientRect();
      return { x: (TOUCH_SLOP_PX * 2) / r.width, y: (TOUCH_SLOP_PX * 2) / r.height };
    };
    /** O objeto de segurar sob o dedo (segurar por toque, T12). */
    let fingerOn: string | null = null;
    input = bindInput(host, onAction, {
      coarse,
      pointer,
      mode,
      moves: () => runner?.current()?.moves,
      preset: () => save.get().settings.keyPreset,
      onPause: (on) => {
        ui.paused(on);
        gate.setUnlocked(on);
      },
      // sem foco não há 2º toque nem Shift que desligue: "tocar duas vezes" e a corrida alternada caem
      onBlur: () => letGo({ interaction: () => interaction, player: () => player }),
      onTap: (cx, cy, run) => {
        const p = ndc(cx, cy);
        interaction?.userLooked();
        player?.tap(p.x, p.y, run, slop());
      },
      onPanelPress: (cx, cy) => {
        const p = ndc(cx, cy);
        focus?.press(p.x, p.y);
      },
      onPanelTap: (cx, cy) => {
        const p = ndc(cx, cy);
        focus?.tap(p.x, p.y);
      },
      onHoldStart: (cx, cy) => {
        const p = ndc(cx, cy);
        const o = player?.pickAt(p.x, p.y, slop());
        if (!o || !interaction?.touchHold(o, { x: p.px, y: p.py })) return false;
        fingerOn = o.id;
        player?.hands.reach();
        return true;
      },
      onHoldMove: (cx, cy) => {
        const p = ndc(cx, cy);
        return player?.pickAt(p.x, p.y, slop())?.id === fingerOn;
      },
      onHoldEnd: (cancelled) => {
        fingerOn = null;
        if (cancelled) interaction?.cancelHold();
        else interaction?.release();
      },
    });
    return true;
  };

  const startLoop = async () => {
    await eng.start();
    if (signal.aborted || disposed) return;
    if (lost) return;
    ui.status("live");
    mark("live"); // sala na tela e entrada ligada: o 1º input útil
    // Ocioso: os programas que faltam compilam antes do 1º gesto (nada engasga na 1ª vez).
    const warm = () => {
      if (disposed || !player) return;
      eng.precompile().then(
        () => mark("warm"), // programas compilados: a memória da GPU assentou
        (error: unknown) => console.error("[jogo] a pré-compilação falhou", error),
      );
    };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(warm, { timeout: 3000 });
    else window.setTimeout(warm, 1500);
  };

  // Memória por quadro: tempo por lugar e hesitação (parado mirando o mesmo objeto). Grava em blocos, nunca por quadro.
  const placeClock = createPlaceClock();
  const hesitation = createHesitationTracker();
  const noteMemory = (dt: number) => {
    if (!player) return;
    const ms = Math.min(dt, 0.25) * 1000;
    const placed = placeClock.tick(ms, player.place);
    if (placed) memory.record({ type: "place", ...placed, id: memId(layerId, placed.id) });
    const h = hesitation.update(ms, player.aimedId, player.position, hintClockRuns(mode(), gate.frozen()));
    if (h) memory.record({ type: "hesitate", ...h, id: memId(layerId, h.id) });
  };
  const closeMemory = () => {
    const placed = placeClock.flush();
    if (placed) memory.record({ type: "place", ...placed, id: memId(layerId, placed.id) });
    const h = hesitation.flush();
    if (h) memory.record({ type: "hesitate", ...h, id: memId(layerId, h.id) });
    memory.close();
  };
  window.addEventListener("pagehide", closeMemory);
  cleanups.push(() => {
    window.removeEventListener("pagehide", closeMemory);
    closeMemory();
  });

  try {
    cleanups.push(
      installDebug(eng, () => save.get().layer, save.get, {
        // Em viagem o jogador não está em lugar nenhum: `null`, não o lugar salvo de antes.
        place: () => (player ? player.place : save.get().place),
        setCamera: (pose) => {
          if (player) player.debugPose(pose);
          else {
            eng.camera.position.set(pose.x, pose.y, pose.z);
            eng.camera.rotation.set(pose.pitch, pose.yaw, 0, "YXZ");
            eng.camera.updateMatrixWorld();
          }
        },
        hands: (v) => player?.setHandsVisible(v),
        handsState: () => player?.hands.state() ?? null,
        handsDebug: (o) => {
          const h = player?.hands;
          if (!h) return;
          if (o.still !== undefined) h.debug.setStill(o.still);
          if (o.paused !== undefined) h.debug.setPaused(o.paused);
          if (o.toggle) h.toggleFlash();
          if (o.idle) h.debug.forceIdle(o.idle);
          if (o.phone) h.phone(o.phone);
          if (o.press) h.press(o.press as PhoneKey);
          if (o.step) h.debug.step(o.step, o.input ?? {});
          if (o.view !== undefined) h.debug.view(o.view);
        },
        interact: () =>
          player && interaction && examine
            ? {
                ...interaction.state(),
                target: player.aimTarget,
                prompt: lastPrompt,
                panels: panels.stack.size(),
                mode: mode(),
                examine: examine.state(),
                phone: { open: phone.state() !== null, screen: phone.state()?.screen ?? null, index: phone.state()?.index ?? 0, detail: phone.state()?.detail ?? null },
                reader: { open: reader.view() !== null, id: reader.view()?.doc.id ?? null, clean: reader.view()?.clean ?? false, returnTo: reader.view()?.returnTo ?? null },
                cameraChildren: eng.camera.children.length,
              }
            : null,
        world: () => ({ updates: layerUpdates, frozen: gate.frozen() }),
        glowCounts: () => Object.fromEntries((runner?.current()?.objects ?? []).map((o) => [o.id, interaction?.glowCount(o.id) ?? 0])),
        lockDigits: () => runner?.current()?.debug?.lockDigits() ?? null,
        oddities: () => runner?.current()?.debug?.oddities?.() ?? null,
        oddity: (cmd) => runner?.current()?.debug?.oddity?.(cmd),
        game: () => runner?.current()?.debug?.game?.() ?? null,
        gameAct: (a) => runner?.current()?.debug?.gameAct?.(a),
        focusState: () => {
          const f = focus?.state();
          return f ? { open: f.open, id: f.id, focused: f.focused, moving: f.moving } : null;
        },
        aimAt: (id) => {
          const o = runner?.current()?.objects.find((x) => x.id === id);
          if (!o || !interaction) return false;
          interaction.face(o);
          return true;
        },
        objectVisible: (id, v) => {
          const roots = runner?.current()?.objects.find((o) => o.id === id)?.roots;
          if (roots) for (const root of roots) root.visible = v;
          else {
            // peça da cena pelo nome (o placeholder de teste de sombra da Antessala, `placeholder:teste-sombra`)
            const named = eng.scene.getObjectByName(id);
            if (named) named.visible = v;
          }
        },
      }),
    );
    // Convite a girar (R5): na 1ª vez em pé andando, também se a pessoa virar o aparelho no meio do jogo.
    let invited = !!shot;
    const inviteRotate = () => {
      const touch = pointer.coarse();
      if (invited || !touch || eng.camera.aspect >= 1 || mode() !== "walk") return;
      invited = true;
      if (!shouldInviteRotate(eng.camera.aspect, touch, save.get().flags)) return;
      save.patch({ flags: { [ROTATE_FLAG]: true } });
      ui.rotateInvite();
    };
    // 1º quadro desenhado: a marca vem no quadro seguinte ao 1º callback (o render do 1º já aconteceu)
    let firstFrame = true;
    cleanups.push(
      eng.onFrame((rawDt, rawT) => {
        if (firstFrame) {
          firstFrame = false;
          requestAnimationFrame(() => mark("first-frame"));
        }
        // Mundo parado: nada anda; o quadro desenhado é o mesmo e a volta retoma dele.
        const world = gate.frame(rawDt, rawT);
        if (!world) return;
        const { dt, t } = world;
        post.tick(dt);
        const layer = runner?.current();
        if (layer) {
          layer.update(dt, t);
          layerUpdates += 1;
        }
        player?.update(dt);
        if (player) seat.update(player.seated);
        examine?.update(dt);
        focus?.update(dt);
        interaction?.update(dt, t);
        announcer.update(dt);
        hints?.update(dt, hintClockRuns(mode(), gate.frozen()));
        hintsOptional?.update(dt, hintClockRuns(mode(), gate.frozen()));
        noteMemory(dt);
        // o ouvido (F6): a chuva e a trilha seguem a zona onde o jogador está
        if (player) audio.listen(layerId, player.position.x, player.position.z, dt);
        if (player) inviteRotate();
      }),
    );
    if (await enterLayer()) {
      await startLoop();
    }
  } catch (error) {
    teardown();
    throw error;
  }
  if (signal.aborted) {
    teardown();
    return null;
  }

  return {
    closeExamine() {
      panels.closeExamine();
      // Clique no botão da casca: é gesto, o mouse pode travar de novo aqui.
      input?.panelClosed();
    },
    closeFocus() {
      panels.closeFocus();
    },
    closeReader() {
      // Só quando a pilha esvazia o jogo volta a andar e o mouse pode travar de novo (com o celular embaixo, não).
      if (panels.closeReader().emptied) input?.panelClosed();
    },
    phoneNav(a) {
      // Tecla ou clique na casca: é gesto, o mouse pode travar de novo se o celular fechou e a pilha esvaziou.
      if (phone.nav(a).emptied) input?.panelClosed();
    },
    standUp() {
      if (mode() !== "walk" || !player || gate.frozen()) return;
      player.setSeated(false);
      seat.update(false);
    },
    openPhone() {
      if (mode() === "walk") phone.open();
    },
    openPlaces() {
      if (mode() === "walk") panels.openPlaces();
    },
    closePhone() {
      if (phone.close().emptied) input?.panelClosed();
    },
    toggleReader() {
      reader.toggle();
    },
    retry() {
      if (disposed || player) return;
      ui.status("loading");
      enterLayer()
        .then((ok) => (ok ? startLoop() : undefined))
        .catch((error: unknown) => {
          console.error("[jogo] a sessão caiu ao tentar de novo", error);
          ui.status("failed");
          teardown();
        });
    },
    choosePlace(id) {
      panels.closePlaces();
      // Ainda dentro do clique/Enter no botão: o adaptador pode travar o mouse de novo (bíblia 12b.5).
      input?.panelClosed();
      void player?.goTo(id).then((ok) => ok && interaction?.arrived());
    },
    closePlaces() {
      panels.closePlaces();
      input?.panelClosed();
    },
    disconnect() {
      if (disconnected) return;
      disconnected = true;
      // memória primeiro (a sessão aberta não regrava), depois o save; o fechamento do jogo não grava por cima
      disconnectGame(memory, save, () => ui.exit());
    },
    dispose: teardown,
  };
}
