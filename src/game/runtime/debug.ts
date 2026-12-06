import type { LayerId, SaveV1 } from "../save/schema";
import type { DebugInfo, Engine, PostMode } from "./engine";
import type { QualityLines } from "./quality";
import { projectPoint } from "./project";
import type { OddityDebugCommand, OdditiesDebug } from "../layers/types";

/** Ruling 1: superconjunto do contrato §5. As tarefas seguintes estendem este objeto. */
export type CriptaDebug = {
  readonly layer: string;
  readonly place: string | null;
  readonly camera: { position: [number, number, number]; rotation: [number, number, number]; fov: number };
  readonly fps: { p50: number; p95: number };
  /**
   * `renderer.info` do quadro (cena + pós) e o estado do runtime: qualidade, erros de quadro, perda. `frame` (B3) é o
   * último quadro inteiro por passada (sombras, cena, pós) em chamadas de desenho e triângulos: o número do orçamento.
   */
  readonly renderer: DebugInfo;
  readonly quality: QualityLines;
  readonly save: SaveV1;
  readonly lost: boolean;
  readonly errors: { count: number; last: string | null };
  readonly scene: unknown;
  setPostMode(m: PostMode): void;
  setQuality(q: QualityLines): void;
  /** Gancho de teste: um callback de quadro (ex.: um que lança, para provar que o loop segue e conta). */
  onFrame(fn: (dt: number, t: number) => void): () => void;
  /** Fotos em movimento: posiciona a câmera (metros; yaw/pitch em radianos, ordem YXZ). */
  setCamera(pose: CameraPose): void;
  /** Liga/desliga o tremor e muda a afinidade (teste de nado de textura). Só os campos passados mudam. */
  setPsx(o: { snap?: boolean; affine?: number }): void;
  /** Fotos de perto: mostra/esconde as mãos do jogador. */
  hands(visible: boolean): void;
  /**
   * Varredura de sombra (T8): muda `normalBias`/`bias`/`near` da luz principal da sala (`userData.mainLight`, padrão)
   * ou da lanterna (`light: "flash"`). Devolve os valores em vigor.
   */
  setShadow(o: { light?: "main" | "flash"; normalBias?: number; bias?: number; near?: number }): ShadowInfo | null;
  /** Fotos de contato: esconde/mostra um objeto interativo da camada pelo id. */
  setVisible(id: string, visible: boolean): void;
  /** Estado das mãos (guardada/sacada, lanterna, ociosa, celular). */
  readonly handsState: HandsDebugState | null;
  /** T9: mira, aviso, segurar, brilho, painéis e exame. `null` sem jogador. */
  readonly interact: InteractDebugState | null;
  readonly world: { updates: number; frozen: boolean } | null;
  /** T9: vira o olhar para o objeto (mesmo ponto do ciclo). Devolve se o objeto existe. */
  aimAt(id: string): boolean;
  /** Materiais que o brilho acende em cada objeto da camada (cria os clones e as cascas). */
  glowCounts(): Record<string, number>;
  /** Provas de aparência: o giro em y (rad) de uma peça da cena pelo nome (folha da porta, portinhola); `null` sem a peça. */
  rotationY(name: string): number | null;
  /** Idem em z (o pêndulo do relógio). */
  rotationZ(name: string): number | null;
  /** Provas do cadeado da gaveta (B18): os dígitos de frente para a câmera, lidos do grafo de cena (nunca do estado do puzzle). */
  readonly lock: { visibleDigits(): number[] | null };
  /** Estranhezas (B19): o que aconteceu, o gato, o tubo, o café e o livro; `oddity` força uma ou prende o gato. */
  readonly oddities: OdditiesDebug | null;
  oddity(cmd: OddityDebugCommand): void;
  /** Painel de foco aberto: id, peça focada, pose da câmera (provas de B18). */
  readonly focus: { open: boolean; id: string | null; focused: string | null; moving: boolean } | null;
  /** NDC (x, y em [-1, 1], y para cima) de um ponto do mundo na câmera atual: prova de composição sem olhar pixel. */
  project(x: number, y: number, z: number): { x: number; y: number; inFront: boolean };
  /** Fotos das poses e testes: solta o `still`, liga/apaga, força ociosa, celular, e avança a animação. */
  handsDebug(o: HandsDebugInput): void;
};

export type InteractDebugState = {
  aimedId: string | null;
  /** Leitura crua do centro da tela: o objeto acertado e se está ao alcance. */
  target: { id: string; inReach: boolean } | null;
  holdId: string | null;
  holdProgress: number;
  glow: string | null;
  glowLevel: number;
  panel: boolean;
  lastCycled: string | null;
  /** Último aviso entregue à casca (null = escondido). */
  prompt: { text: string; key: "press" | "hold"; progress: number | null } | null;
  panels: number;
  mode: string;
  /** T11: celular aberto, tela, item marcado, detalhe e onde a tela do aparelho está (px). */
  phone: { open: boolean; screen: string | null; index: number; detail: string | null; rect: { x: number; y: number; w: number; h: number; angle: number } | null };
  examine: { open: boolean; title: string; text: string; turn: number; tilt: number; distance: number; emissive: number; originalVisible: boolean | null };
  /** Filhos da câmera (mãos, exame): volta ao valor de antes ao fechar o exame. */
  cameraChildren: number;
};

export type HandsDebugState = { mode: string; flashOn: boolean; idle: string; holster: number; light: number; phone: string; inertia?: { yaw: number; pitch: number } };
export type HandsDebugInput = {
  still?: boolean;
  /** Fotos: a animação das mãos só anda por `step`. */
  paused?: boolean;
  toggle?: boolean;
  idle?: "regrip" | "sway" | "adjust";
  phone?: "open" | "close";
  press?: string;
  step?: number;
  view?: { hand: "right" | "left" | "phone" | "grip"; angle: "front" | "left" | "right" | "top" | "back"; lid?: number } | null;
  input?: Partial<{ moving: boolean; run: boolean; bob: number; crouch: boolean; panel: boolean; aiming: boolean; yawRate: number; pitchRate: number }>;
};

export type ShadowInfo = { normalBias: number; bias: number; near: number };

/** Ganchos do jogador e da camada (T8): o `place` vivo e a câmera do controlador. */
export type DebugHooks = {
  place?(): string | null;
  setCamera?(pose: CameraPose): void;
  hands?(visible: boolean): void;
  objectVisible?(id: string, visible: boolean): void;
  handsState?(): HandsDebugState | null;
  handsDebug?(o: HandsDebugInput): void;
  interact?(): InteractDebugState | null;
  /** Pausa (controles R17): quadros em que a camada foi atualizada e se o mundo está parado. */
  world?(): { updates: number; frozen: boolean };
  aimAt?(id: string): boolean;
  glowCounts?(): Record<string, number>;
  lockDigits?(): number[] | null;
  oddities?(): OdditiesDebug | null;
  oddity?(cmd: OddityDebugCommand): void;
  focusState?(): { open: boolean; id: string | null; focused: string | null; moving: boolean } | null;
};

export type CameraPose = { x: number; y: number; z: number; yaw: number; pitch: number };

declare global {
  interface Window {
    __cripta?: CriptaDebug;
  }
}

/** Cenas de referência para fotos e comparação visual (`?debug=1&shot=<nome>`), cada uma num chunk próprio. */
const SHOTS = {
  "psx-ref": () => import("../render/shots/psxRef").then((m) => m.buildPsxRef),
} satisfies Record<string, () => Promise<(engine: Engine) => () => void>>;

/**
 * Fotos de referência montadas sobre uma camada de verdade (T8): o shell carrega a camada pedida, põe o jogador no
 * lugar pedido e prende o tempo. `?debug=1&shot=cinza-entrada`. As da Antessala (B8) são o plano de entrada da
 * bíblia §3 e as fotos de revisão, com a janela à noite (o estado da hora fica preso; ver `antessala/index.ts`).
 * V0.2.3 (fotografia §6): `act` aciona um objeto da camada depois de nascer (sentar no sofá, abrir o painel do cadeado) e `flags`
 * entra no save antes da camada abrir (a porta norte aberta). Só debug; as flags ficam no save deste navegador.
 */
type LayerShot = { layer: LayerId; place: string; act?: string; flags?: Readonly<Record<string, boolean>> };
const LAYER_SHOTS = {
  "cinza-entrada": { layer: "cinza", place: "entrada" },
  "antessala-entrada": { layer: "antessala", place: "entrada" },
  "antessala-balcao": { layer: "antessala", place: "balcao" },
  "antessala-janela": { layer: "antessala", place: "janela" },
  "antessala-atras-balcao": { layer: "antessala", place: "atras-balcao" },
  "antessala-relogio": { layer: "antessala", place: "relogio" },
  "antessala-quadro": { layer: "antessala", place: "quadro" },
  "antessala-sofa": { layer: "antessala", place: "sofa" },
  "antessala-cabideiro": { layer: "antessala", place: "cabideiro" },
  "antessala-vitrine": { layer: "antessala", place: "vitrine" },
  "antessala-porta-norte": { layer: "antessala", place: "porta-norte" },
  "antessala-porta-porao": { layer: "antessala", place: "porta-porao" },
  "antessala-sofa-sentado": { layer: "antessala", place: "sofa", act: "sofa" },
  "antessala-cadeado": { layer: "antessala", place: "atras-balcao", act: "cadeado" },
  "antessala-porta-aberta": { layer: "antessala", place: "porta-norte", flags: { "antessala:porta-norte": true } },
} as const satisfies Record<string, LayerShot>;

/** A foto de camada pedida em `?shot=` (só com o debug ligado) ou null. */
export function layerShot(search: string): LayerShot | null {
  if (!debugEnabled(search)) return null;
  const name = new URLSearchParams(search).get("shot");
  return name && Object.hasOwn(LAYER_SHOTS, name) ? LAYER_SHOTS[name as keyof typeof LAYER_SHOTS] : null;
}

/** `?shot=` pede uma cena de referência própria (psx-ref), que substitui a camada. */
export function standaloneShot(search: string): boolean {
  if (!debugEnabled(search)) return false;
  const name = new URLSearchParams(search).get("shot");
  return !!name && Object.hasOwn(SHOTS, name);
}

/**
 * `?lab=1` abre o laboratório de modelos no lugar da sala (B2): só com o debug ligado, como o `?shot=`. Sem debug
 * (produção sem `?debug=1`) é ignorado e o jogo abre normal; o chunk do laboratório nem é pedido.
 */
export function labRequested(search: string): boolean {
  return debugEnabled(search) && new URLSearchParams(search).get("lab") === "1";
}

/** `?hud=1` liga o painel de números (V0.1.3): só vale com o debug ligado; sem ele nada monta e o chunk nem é pedido. */
export function hudRequested(search: string): boolean {
  return debugEnabled(search) && new URLSearchParams(search).get("hud") === "1";
}

/** O aparelho na mão: slider, ou o flip da T11 com `?celular=flip` (só com o debug ligado). */
export function phoneKindFrom(search: string): "slider" | "flip" {
  return debugEnabled(search) && new URLSearchParams(search).get("celular") === "flip" ? "flip" : "slider";
}

/** Caminho de render de alta fidelidade (`?hd=1`), só onde o debug vale (T0: prova na sala cinza). */
export function hdRequested(search: string): boolean {
  const q = new URLSearchParams(search);
  // a camada do hotel (Episódio 1) só existe na alta fidelidade
  return debugEnabled(search) && (q.get("hd") === "1" || q.get("camada") === "hotel");
}

/** Só em dev ou com `?debug=1` na URL de quando o jogo abriu. */
export function debugEnabled(search: string): boolean {
  return process.env.NODE_ENV !== "production" || new URLSearchParams(search).get("debug") === "1";
}

/**
 * Expõe `window.__cripta` (leituras ao vivo por getters). Devolve a remoção; fora de dev/`?debug=1` não faz nada.
 * Depois da perda de contexto o objeto continua, com `lost: true`, até o jogo fechar.
 */
export function installDebug(engine: Engine, getLayer: () => string, getSave: () => SaveV1, hooks: DebugHooks = {}): () => void {
  if (!debugEnabled(window.location.search)) return () => {};
  const api: CriptaDebug = {
    get layer() {
      return getLayer();
    },
    get place() {
      return hooks.place ? hooks.place() : getSave().place;
    },
    get camera(): CriptaDebug["camera"] {
      const { position: p, rotation: r, fov } = engine.camera;
      return { position: [p.x, p.y, p.z], rotation: [r.x, r.y, r.z], fov };
    },
    get fps() {
      return engine.info().fps;
    },
    get renderer() {
      return engine.info();
    },
    get quality() {
      return engine.info().quality;
    },
    get save() {
      return getSave();
    },
    get lost() {
      return engine.info().lost;
    },
    /** A cena do three (só debug): inspeção de malhas, materiais e luz assada no console. */
    get scene() {
      return engine.scene;
    },
    get errors() {
      const { frameErrors, lastError } = engine.info();
      return { count: frameErrors, last: lastError };
    },
    setPostMode: (m) => engine.setPostMode(m),
    setQuality: (q) => engine.setQuality(q),
    onFrame: (fn) => engine.onFrame(fn),
    setCamera({ x, y, z, yaw, pitch }) {
      if (![x, y, z, yaw, pitch].every(Number.isFinite)) return;
      // Com jogador, a câmera é dele (senão o próximo quadro a devolveria ao lugar).
      if (hooks.setCamera) return hooks.setCamera({ x, y, z, yaw, pitch });
      engine.camera.position.set(x, y, z);
      engine.camera.rotation.set(pitch, yaw, 0, "YXZ");
      engine.camera.updateMatrixWorld();
    },
    setPsx({ snap, affine }) {
      if (snap !== undefined) engine.psx.uSnap.value = snap ? 1 : 0;
      if (affine !== undefined && Number.isFinite(affine)) engine.psx.uAff.value = Math.min(1, Math.max(0, affine));
    },
    hands: (visible) => hooks.hands?.(visible),
    setShadow({ light = "main", normalBias, bias, near }) {
      type Shadowed = { shadow: { normalBias: number; bias: number; camera: { near: number; updateProjectionMatrix(): void } } };
      let found: Shadowed | null = null;
      engine.scene.traverse((o) => {
        const match = light === "flash" ? o.name === "lanterna" : o.userData.mainLight === true;
        if (!found && match && "shadow" in o) found = o as unknown as Shadowed;
      });
      if (!found) return null;
      const { shadow } = found as Shadowed;
      if (normalBias !== undefined && Number.isFinite(normalBias)) shadow.normalBias = normalBias;
      if (bias !== undefined && Number.isFinite(bias)) shadow.bias = bias;
      if (near !== undefined && Number.isFinite(near) && near > 0) {
        shadow.camera.near = near;
        shadow.camera.updateProjectionMatrix();
      }
      return { normalBias: shadow.normalBias, bias: shadow.bias, near: shadow.camera.near };
    },
    setVisible: (id, visible) => hooks.objectVisible?.(id, visible),
    get handsState() {
      return hooks.handsState?.() ?? null;
    },
    handsDebug: (o) => hooks.handsDebug?.(o),
    project(x, y, z) {
      engine.camera.updateMatrixWorld();
      const r = projectPoint(engine.camera, [x, y, z]);
      return { x: r.x, y: r.y, inFront: r.inFront };
    },
    get world() {
      return hooks.world?.() ?? null;
    },
    get interact() {
      return hooks.interact?.() ?? null;
    },
    aimAt: (id) => hooks.aimAt?.(id) ?? false,
    glowCounts: () => hooks.glowCounts?.() ?? {},
    rotationY: (name) => engine.scene.getObjectByName(name)?.rotation.y ?? null,
    rotationZ: (name) => engine.scene.getObjectByName(name)?.rotation.z ?? null,
    lock: { visibleDigits: () => hooks.lockDigits?.() ?? null },
    get oddities() {
      return hooks.oddities?.() ?? null;
    },
    oddity: (cmd) => hooks.oddity?.(cmd),
    get focus() {
      return hooks.focusState?.() ?? null;
    },
  };
  window.__cripta = api;
  return () => {
    if (window.__cripta === api) delete window.__cripta;
  };
}

/**
 * Monta a cena de referência pedida em `?shot=` (só com o debug ligado) antes do `engine.start()`, para o
 * `compileAsync` já pegar os materiais dela. Devolve a remoção (o que a cena criou fora do kit) ou null.
 */
export async function loadShot(engine: Engine, search: string, signal?: AbortSignal): Promise<(() => void) | null> {
  if (!debugEnabled(search)) return null;
  const name = new URLSearchParams(search).get("shot");
  if (!name) return null;
  if (!Object.hasOwn(SHOTS, name)) {
    if (!Object.hasOwn(LAYER_SHOTS, name)) console.warn(`[jogo] cena de referência desconhecida: ${name}`);
    return null;
  }
  const build = await SHOTS[name as keyof typeof SHOTS]();
  // O shell pode ter desmontado (e descartado o engine) enquanto o chunk chegava: não monta nada.
  if (signal?.aborted || engine.info().disposed) return null;
  return build(engine);
}
