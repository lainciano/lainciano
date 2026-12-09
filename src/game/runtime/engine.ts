import * as THREE from "three";
import { capDpr, webglBudget } from "@/rooms/shared/webgl";
import { createHdKit, type HdKit } from "../render/hdKit";
import { createLook, readCaps, type Look, type LookInfo } from "../render/look";
import { createLightUniforms, type LightUniforms } from "../render/surface";
import type { Settings } from "../save/schema";
import { createClock } from "./clock";
import { cameraFov } from "./fov";
import { LEVELS, pickLevel, type Level } from "./level";
import { buildWetFloor, mirrorSize, type WetFloor, type WetFloorSpec } from "../render/wetFloor";
import { createFailureStreak, createFrameMetrics, MAX_FAILED_FRAMES } from "./metrics";

export type PostMode = 0 | 1 | 2;

export type DebugInfo = {
  /** Canvas final, em pixels de dispositivo. */
  canvas: { width: number; height: number };
  dpr: number;
  fps: { p50: number; p95: number };
  frames: number;
  /** Quadros em que algo lançou (callback ou render); o loop segue. */
  frameErrors: number;
  lastError: string | null;
  running: boolean;
  lost: boolean;
  disposed: boolean;
  render: { calls: number; triangles: number; points: number; lines: number };
  /**
   * O último quadro inteiro, por passada (B3): sombras (os mapas das luzes com sombra), cena e pós. `calls`/`triangles` são
   * a soma das três. É o número do orçamento (plano 1B: draw calls por quadro, com as sombras).
   */
  frame: FrameStats;
  memory: { geometries: number; textures: number };
  programs: number;
  /** Tempo da compilação da cena antes do primeiro quadro; null antes de `start()` terminar. */
  compileMs: number | null;
  /** A cadeia de quadro: nível, escala, alvo. */
  hd: LookInfo;
};

export type PassStats = { calls: number; triangles: number };
export type FrameStats = PassStats & { shadow: PassStats; scene: PassStats; post: PassStats };

const emptyFrame = (): FrameStats => ({ calls: 0, triangles: 0, shadow: { calls: 0, triangles: 0 }, scene: { calls: 0, triangles: 0 }, post: { calls: 0, triangles: 0 } });

export type Engine = {
  three: typeof import("three");
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  /** Materiais e texturas compartilhados (a superfície com luz assada); morrem no `dispose()` do engine. */
  kit: HdKit;
  /**
   * Compila a cena e só então liga o loop: o primeiro quadro visível já tem os
   * programas prontos. Quem chama mostra a tela de carregamento até resolver. Chamar de novo não faz nada.
   */
  start(): Promise<void>;
  /** Debug/fotos: prende o tempo dos callbacks e do pós em `t` (dt 0); `null` solta. */
  freezeTime(t: number | null): void;
  /** Ajuste do jogador: um nível fixo da cadeia de quadro, ou "auto" (o do aparelho; a escala adaptativa segura o quadro). */
  setQualitySetting(q: Settings["quality"]): void;
  /** Gravura e ASCII saíram com o PSX (T4); voltam como ruptura no T5/T6. Hoje não faz nada. */
  setPostMode(m: PostMode): void;
  /** O kit, os pesos da luz assada e a cadeia de quadro. */
  hd: { kit: HdKit; light: LightUniforms; look: Look };
  /**
   * Reflexo da sala (M1, prova B §1.4): captura PMREM da cena a partir de `at` e a põe como ambiente (o especular dos
   * materiais físicos); `null` solta. Refazer só quando a luz muda de vez (a chuva).
   */
  captureEnv?(at: readonly [number, number, number] | null): void;
  /** Piso molhado da sala (prova B, `antessala-hd/scene.js:482`): o tamanho do reflexo segue o nível; `null` solta. */
  wetFloor?(spec: WetFloorSpec | null): void;
  /** Ajuste de campo de visão (vertical guardado no save); a câmera recebe o valor corrigido pela janela (fov.ts). */
  setFov(vertical: number): void;
  /**
   * Compila de novo a cena (o que estiver visível agora): quem mostra algo pela 1ª vez o deixa visível durante a
   * chamada, e a 1ª aparição não engasga compilando no quadro.
   */
  precompile(): Promise<void>;
  setFade(v: number): void;
  glitch(seconds: number, strength: number): void;
  onFrame(fn: (dt: number, t: number) => void): () => void;
  resize(): void;
  info(): DebugInfo;
  dispose(): void;
};

export type EngineOptions = {
  coarse: boolean;
  settings: Settings;
  /** Movimento reduzido em vigor (ajuste do jogo ou sistema). Sem ele, o sistema. */
  reduced?(): boolean;
  /**
   * Contexto perdido: o loop já parou. Quem chamou oferece "continuar" e descarta o engine (`dispose`) quando
   * recriar; nada do contexto perdido é reaproveitado. O engine segue de pé (canvas e slot) até lá, para ouvir
   * `onRestored`.
   */
  onLost(): void;
  /** O navegador devolveu o contexto perdido (`webglcontextrestored`): mesmo caminho do "continuar" (recriar do save). */
  onRestored?(): void;
  /**
   * Erro persistente por quadro (30 quadros seguidos falharam): o loop já parou; quem chamou mostra o aviso de falha
   * com "voltar ao site" e descarta o engine, como na perda de contexto. Opcional (testes de engine isolado).
   */
  onBroken?(): void;
  /** Abortado antes de nascer (desmontou, StrictMode): resolve null e não fica com o orçamento. */
  signal?: AbortSignal;
  /** Nível forçado da alta fidelidade (`?nivel=`, debug); null = escolha automática. */
  level?: Level | null;
  /** Teto do passo de simulação (`?dtmax=`, debug); null = `MAX_DT`. */
  maxDt?: number | null;
};

const CAMERA_NEAR = 0.02;
const CAMERA_FAR = 60;
/** Intervalo acima disso é pausa/retomada, não desempenho: fica fora das métricas e da escala adaptativa. */
const PAUSE_MS = 250;
/** Os primeiros erros de quadro vão ao console com a pilha; os demais só contam (info/debug). */
const LOGGED_ERRORS = 3;

/**
 * Cria o runtime do jogo dentro de `host` (o `[data-game-stage]`). Este módulo (e com ele o `three`) só chega
 * pelo `import()` do GameShell: nada daqui entra no JS inicial nem no chunk do shell.
 *
 * - Orçamento: o slot de contexto só é pedido se `signal` não abortou, e dali até o engine pronto tudo é
 *   síncrono: um efeito desmontado (StrictMode) nunca segura dois slots nem cria dois renderers.
 * - Sem slot (as salas já usam os 2), sem WebGL ou falha ao criar o renderer: resolve `null` (aviso no shell).
 * - `webglcontextlost`: `preventDefault`, o loop para e `onLost` avisa. O contexto perdido NUNCA é reaproveitado:
 *   quem chamou descarta o engine (libera o slot e o canvas) e recria tudo do save (tocar em "continuar" ou
 *   `onRestored`, quando o navegador devolve o contexto).
 * - O loop só liga em `start()`, depois de a cadeia de quadro compilar a cena (contrato §4).
 * - Loop por rAF com try/catch por callback e pelo render: o erro conta (info/debug), o loop segue.
 * - Um caminho só (T4): a superfície com luz assada (`render/surface.ts`, kit `render/hdKit.ts`) e a cadeia de quadro
 *   (`render/look.ts`: HDR, AO, bloom, tom, grão), com níveis e escala adaptativa. O PSX saiu.
 * - Aba escondida para o loop; ao voltar o relógio é reiniciado (dt 0, sem salto).
 * - Cada recurso empilha o seu desfazer; `dispose` (ou uma falha no meio da montagem) desempilha na ordem
 *   inversa: render target, quad, listeners, renderer (com `forceContextLoss`), canvas e, por último, o slot.
 */
export async function createEngine(host: HTMLElement, opts: EngineOptions): Promise<Engine | null> {
  const { coarse, settings, onLost, signal } = opts;
  if (signal?.aborted || !host.isConnected) return null;
  const three = THREE;
  if (!webglBudget.acquire()) return null;

  const undo: (() => void)[] = [];
  const teardown = () => {
    while (undo.length > 0) {
      try {
        undo.pop()?.();
      } catch (error) {
        console.error("[jogo] erro ao descartar o runtime", error);
      }
    }
  };
  undo.push(() => webglBudget.release());

  // Estado do ciclo de vida: declarado antes de qualquer listener que o leia.
  let lost = false;
  let disposed = false;
  let running = false;
  /** `start()` terminou: o loop pode rodar (a aba visível o religa). */
  let started = false;
  let raf = 0;
  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  // O canvas entra no palco antes do contexto, para o listener de perda valer desde o início.
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.gameCanvas = "";
  host.appendChild(canvas);
  undo.push(() => canvas.remove());

  // preventDefault é o padrão do WebGL (o three também o faz) e é o que permite o navegador restaurar depois.
  const handleLost = (event: Event) => {
    event.preventDefault();
    if (lost || disposed) return;
    lost = true;
    stop();
    onLost();
  };
  canvas.addEventListener("webglcontextlost", handleLost);
  undo.push(() => canvas.removeEventListener("webglcontextlost", handleLost));
  const handleRestored = () => {
    if (lost && !disposed) opts.onRestored?.();
  };
  canvas.addEventListener("webglcontextrestored", handleRestored);
  undo.push(() => canvas.removeEventListener("webglcontextrestored", handleRestored));

  let gl: THREE.WebGLRenderer;
  try {
    gl = new three.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  } catch {
    // three já registrou o motivo no console; o shell mostra o aviso.
    teardown();
    return null;
  }
  undo.push(() => {
    gl.dispose();
    // Solta o contexto já (não espera o GC): abrir e fechar muitas vezes não acumula contextos.
    if (!gl.getContext().isContextLost()) gl.forceContextLoss();
  });

  try {
    return mount(gl);
  } catch (error) {
    teardown();
    throw error;
  }

  function mount(renderer: THREE.WebGLRenderer): Engine {
    renderer.outputColorSpace = three.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    // A curva de tom é da cadeia de quadro (`render/look.ts`), não do three.
    renderer.shadowMap.type = three.PCFShadowMap;
    renderer.toneMapping = three.NoToneMapping;
    // Os passes da cadeia somam no info: ele é zerado à mão no começo do quadro.
    renderer.info.autoReset = false;
    // Contador da passada de sombra (B3): o mapa é desenhado dentro do `render(scene)`; embrulhar o `render` do mapa
    // separa as chamadas dele das da cena sem custo (duas leituras do info por quadro).
    const shadowMap = renderer.shadowMap;
    const renderShadows = shadowMap.render.bind(shadowMap);
    const shadowPass: PassStats = { calls: 0, triangles: 0 };
    shadowMap.render = (lights, shadowScene, shadowCamera) => {
      const { calls, triangles } = renderer.info.render;
      renderShadows(lights, shadowScene, shadowCamera);
      shadowPass.calls += renderer.info.render.calls - calls;
      shadowPass.triangles += renderer.info.render.triangles - triangles;
    };
    /** Escrito no fim de cada quadro sem alocar; o `info()` devolve uma cópia. */
    const lastFrame = emptyFrame();

    const scene = new three.Scene();
    scene.background = new three.Color(0, 0, 0);
    const camera = new three.PerspectiveCamera(settings.fov, 1, CAMERA_NEAR, CAMERA_FAR);
    camera.rotation.order = "YXZ";
    scene.add(camera);
    undo.push(() => scene.clear());

    const light = createLightUniforms(three);
    let pmrem: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    undo.push(() => {
      envTarget?.dispose();
      pmrem?.dispose();
    });
    const kit = createHdKit(three, light);
    undo.push(() => kit.dispose());
    const look = createLook(three, renderer, { coarse, forced: opts.level ?? null });
    undo.push(() => look.dispose());
    // Nível sem sombra da lanterna (o baixo): o mapa de sombras nem é desenhado (29 chamadas a menos na sala cinza).
    const syncShadows = () => {
      renderer.shadowMap.enabled = LEVELS[look.info().level].lanternShadow !== 0;
    };
    syncShadows();
    // o piso molhado: recriado quando o nível muda (o alvo do reflexo é do tamanho do nível; no baixo não existe)
    let wetSpec: WetFloorSpec | null = null;
    let wet: WetFloor | null = null;
    const syncWet = () => {
      wet?.dispose();
      wet = null;
      const size = mirrorSize(LEVELS[look.info().level].mirror);
      if (!wetSpec || !size) return;
      wet = buildWetFloor(wetSpec, size);
      scene.add(wet.mesh);
    };
    undo.push(() => wet?.dispose());
    const levelOf = (q: Settings["quality"]): Level => (q === "auto" ? pickLevel(readCaps(renderer, coarse), opts.level ?? null).level : q);
    if (settings.quality !== "auto" && !opts.level) {
      look.setLevel(settings.quality);
      syncShadows();
      syncWet();
    }

    let aspect = 1;
    let fovSetting = settings.fov;
    let dpr = capDpr(window.devicePixelRatio, coarse);
    let frozenTime: number | null = null;
    let compileMs: number | null = null;

    /** O único lugar em que o FOV muda: resize e ajuste do jogador. */
    const applyFov = () => {
      camera.fov = cameraFov(fovSetting, aspect);
      camera.updateProjectionMatrix();
    };

    const resize = () => {
      if (disposed) return;
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      dpr = capDpr(window.devicePixelRatio, coarse);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      aspect = width / height;
      camera.aspect = aspect;
      applyFov();
      look.resize(canvas.width, canvas.height);
    };

    const clock = createClock(opts.maxDt ?? undefined);
    const metrics = createFrameMetrics();
    const callbacks = new Set<(dt: number, t: number) => void>();
    undo.push(() => callbacks.clear());
    let frames = 0;
    let frameErrors = 0;
    let frameFailed = false;
    const streak = createFailureStreak();
    let lastError: string | null = null;
    let lastNow: number | null = null;

    const report = (error: unknown) => {
      frameErrors += 1;
      frameFailed = true;
      lastError = error instanceof Error ? error.message : String(error);
      if (frameErrors <= LOGGED_ERRORS) console.error("[jogo] erro no quadro", error);
    };

    const step = (now: number) => {
      let frameMs = 0;
      if (lastNow !== null) {
        const ms = now - lastNow;
        if (ms > 0 && ms <= PAUSE_MS) {
          frameMs = ms;
          metrics.push(ms);
        }
      }
      lastNow = now;
      frameFailed = false;
      const tick = clock.tick(now);
      const { dt, t } = frozenTime === null ? tick : { dt: 0, t: frozenTime };
      for (const fn of callbacks) {
        try {
          fn(dt, t);
        } catch (error) {
          report(error);
        }
      }
      try {
        renderer.info.reset();
        shadowPass.calls = 0;
        shadowPass.triangles = 0;
        // a névoa acompanha o peso da lâmpada (A) e do luar (B)
        look.setFogWeights(light.uGroupA.value.x, light.uGroupB.value.x);
        const { sceneCalls, sceneTriangles } = look.render(scene, camera, t, frameMs);
        const { calls, triangles } = renderer.info.render;
        lastFrame.calls = calls;
        lastFrame.triangles = triangles;
        lastFrame.shadow.calls = shadowPass.calls;
        lastFrame.shadow.triangles = shadowPass.triangles;
        lastFrame.scene.calls = sceneCalls - shadowPass.calls;
        lastFrame.scene.triangles = sceneTriangles - shadowPass.triangles;
        lastFrame.post.calls = calls - sceneCalls;
        lastFrame.post.triangles = triangles - sceneTriangles;
        frames += 1;
      } catch (error) {
        renderer.setRenderTarget(null);
        report(error);
      }
      // Erro em todo quadro = tela morta: depois de N seguidos o loop para e o aviso de falha entra.
      if (streak.record(frameFailed) && !lost && !disposed) {
        console.error(`[jogo] ${MAX_FAILED_FRAMES} quadros seguidos falharam; o jogo parou`, lastError);
        stop();
        opts.onBroken?.();
      }
    };

    const loop = (now: number) => {
      raf = 0;
      if (!running) return;
      raf = requestAnimationFrame(loop);
      step(now);
    };

    const run = () => {
      if (!started || running || disposed || lost || document.hidden) return;
      running = true;
      clock.reset();
      lastNow = null;
      raf = requestAnimationFrame(loop);
    };
    undo.push(stop);

    const snapshot = (): DebugInfo => {
      const { render, memory, programs } = renderer.info;
      return {
        canvas: { width: canvas.width, height: canvas.height },
        dpr,
        fps: { p50: metrics.p50(), p95: metrics.p95() },
        frames,
        frameErrors,
        lastError,
        running,
        lost,
        disposed,
        render: { calls: render.calls, triangles: render.triangles, points: render.points, lines: render.lines },
        frame: { ...lastFrame, shadow: { ...lastFrame.shadow }, scene: { ...lastFrame.scene }, post: { ...lastFrame.post } },
        memory: { geometries: memory.geometries, textures: memory.textures },
        programs: programs?.length ?? 0,
        compileMs,
        hd: look.info(),
      };
    };
    // Depois do dispose o info congela no último retrato (com `lost`), sem tocar no renderer descartado.
    let finalInfo: DebugInfo | null = null;

    resize();

    // Listeners por último: se algo acima lançar, não há o que remover além do que já está na pilha.
    const onVisibility = () => {
      if (document.hidden) stop();
      else run();
    };
    document.addEventListener("visibilitychange", onVisibility);
    undo.push(() => document.removeEventListener("visibilitychange", onVisibility));
    const resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(host);
    undo.push(() => resizeObserver.disconnect());

    let starting: Promise<void> | null = null;
    const start = () => {
      starting ??= (async () => {
        if (disposed || lost) return;
        const t0 = performance.now();
        await look.compile(scene, camera);
        if (disposed || lost) return;
        compileMs = Math.round(performance.now() - t0);
        started = true;
        run();
      })();
      return starting;
    };

    return {
      three,
      scene,
      camera,
      renderer,
      kit,
      hd: { kit, light, look },
      wetFloor(spec) {
        if (disposed) return;
        wetSpec = spec;
        syncWet();
      },
      captureEnv(at) {
        if (disposed) return;
        envTarget?.dispose();
        envTarget = null;
        scene.environment = null;
        if (!at) return;
        pmrem ??= new three.PMREMGenerator(renderer);
        // a mão e a lanterna não entram no reflexo da sala: a captura é do mundo
        envTarget = pmrem.fromScene(scene, 0.02, 0.05, 30, { size: 256, position: new three.Vector3(at[0], at[1], at[2]) });
        scene.environment = envTarget.texture;
      },
      start,
      freezeTime(t) {
        frozenTime = t === null || !Number.isFinite(t) ? null : t;
      },
      setFov(vertical) {
        if (disposed) return;
        fovSetting = vertical;
        applyFov();
      },
      precompile() {
        if (disposed || lost) return Promise.resolve();
        return look.compile(scene, camera);
      },
      setQualitySetting(q) {
        if (disposed) return;
        // o ajuste escolhe o nível da cadeia de quadro ("auto" volta ao do aparelho)
        look.setLevel(levelOf(q));
        syncShadows();
        syncWet();
      },
      // na alta fidelidade o modo 2 é o tom de lembrança (E5, a viagem pelo diário); os outros voltam ao de sempre
      setPostMode(m) {
        look.setMood(m === 2 ? "lembranca" : null);
      },
      setFade(v) {
        look.setFade(Number.isFinite(v) ? v : 1);
      },
      glitch() {},
      onFrame(fn) {
        if (disposed) return () => {};
        callbacks.add(fn);
        return () => {
          callbacks.delete(fn);
        };
      },
      resize,
      info: () => finalInfo ?? snapshot(),
      dispose() {
        if (disposed) return;
        finalInfo = { ...snapshot(), running: false, disposed: true };
        disposed = true;
        teardown();
      },
    };
  }
}
