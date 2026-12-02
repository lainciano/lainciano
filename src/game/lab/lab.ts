import type * as THREE from "three";
import { createMaker } from "../render/kit";
import { protoColor } from "../render/materials";
import { createEngine, type Engine, type PostMode } from "../runtime/engine";
import { DEFAULT_SETTINGS } from "../save/schema";
import type { Own } from "../layers/types";
import { clampDist, clampPitch, createOrbit, drag, eye, fitDistance, release, step, zoom, type Orbit } from "./orbit";
import { isLabId, LAB_IDS, labMeta, loadBuilder, type LabBudget, type LabId, type LabMeta, type V3 } from "./registry";
import { auditModel, type AuditResult } from "./audit";
import { disposeModel } from "./dispose";
import { measure, type ModelStats } from "./stats";
import { POST_DEFAULTS } from "../render/post";
import { buildRuler } from "./ruler";
import { BAND_COLOR, densityBand, screenDensity, texelDensity, type DensityBand } from "./texel";
import { viewPose, type LabView } from "./views";

/**
 * Laboratório de modelos (B2, só debug: `?jogo=1&debug=1&lab=1`): o engine do jogo (kit, pós PSX/gravura/ASCII) com
 * uma cena de estúdio própria (fundo neutro, três luzes, um modelo centralizado na origem) e a órbita de `orbit.ts`.
 * Nada daqui toca a sala: a sessão do jogo nem nasce. Tudo o que o modelo cria passa por `own` e é descartado ao
 * trocar de modelo; o que vem do kit (materiais, texturas) é do engine e morre com ele.
 */

export type LabStatus = "idle" | "loading" | "ready" | "error";

export type LabSnapshot = {
  id: LabId | null;
  status: LabStatus;
  error: string | null;
  stats: ModelStats | null;
  /** Largura × altura × profundidade da caixa do modelo, em cm (uma casa). */
  sizeCm: V3 | null;
  budget: LabBudget | null;
  goal: LabBudget | null;
  /** Contra o `ceiling` (teto de regressão) do registro; o `budget` da classe é cobrado pela auditoria. null sem modelo. */
  withinBudget: boolean | null;
  /** Contra a meta global do plano; null quando a peça não tem meta. */
  withinGoal: boolean | null;
  wireframe: boolean;
  post: PostMode;
  spin: boolean;
  /** Ângulo da luz principal em torno do modelo (rad). */
  light: number;
  reduced: boolean;
  /** Vista fixa ativa (`setView`); null enquanto só se orbita à mão. */
  view: LabView | null;
  /** Lugar da sala onde a peça mora (campo `place` do registro). */
  place: string | null;
  ruler: boolean;
  texel: boolean;
  /** px do render target por metro na distância atual (a régua da sobreposição de texel); só com a sobreposição ligada. */
  screenPxPerM: number | null;
  /** Quantas malhas caem em cada faixa de densidade; só com a sobreposição ligada. */
  texelBands: Record<DensityBand, number> | null;
};

export type LabShot = { view: LabView | null; tris: number; calls: number; sizeCm: V3 };

export type LabInspect = {
  /** Materiais originais do modelo (compartilhados com o kit) e quantos têm `wireframe` ligado: deve ser sempre 0. */
  originals: { count: number; wireframe: number };
  /** Clones do laboratório e quantos têm `wireframe` ligado. */
  clones: { count: number; wireframe: number };
  /** Material em uso por malha: é um clone? tem `wireframe`? */
  meshes: { clone: boolean; wireframe: boolean }[];
};

export type Lab = {
  select(id: LabId): Promise<void>;
  setWireframe(on: boolean): void;
  setPost(mode: PostMode): void;
  setSpin(on: boolean): void;
  setLight(angle: number): void;
  resetView(): void;
  /** Muda só os campos passados da órbita, dentro dos limites. */
  setOrbit(v: Partial<{ yaw: number; pitch: number; dist: number }>): void;
  /** Vista fixa (frente, 34, topo, silhueta a 3 m, sala); resolve depois de dois quadros desenhados. */
  setView(view: LabView): Promise<void>;
  /** Devolve os números do quadro atual: os do painel (peça sozinha), a vista e as medidas. */
  shot(): Promise<LabShot>;
  /**
   * Folha de contato (V0.1.3): copia o quadro atual, só a área do modelo (à direita do painel), para um canvas 2D, dentro
   * do mesmo quadro em que o motor desenhou (o buffer do WebGL some depois da composição).
   */
  drawTo(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): Promise<void>;
  /**
   * Auditoria (V0.1.2): sem id, todos os modelos do registro; com id, só aquele. Monta cada modelo à parte (sem pô-lo na
   * cena nem compilar programa) e o descarta; o modelo em tela é auditado como está.
   */
  audit(id?: string): Promise<AuditResult[]>;
  setRuler(on: boolean): void;
  setTexel(on: boolean): void;
  snapshot(): LabSnapshot;
  subscribe(fn: (s: LabSnapshot) => void): () => void;
  inspect(): LabInspect;
  /** Chamadas e triângulos que o último quadro desenhou na cena (o que a GPU recebeu de verdade) e o que está na GPU. */
  live(): { calls: number; triangles: number; geometries: number; textures: number };
  /** A câmera de órbita (yaw/pitch em rad, distância em m). */
  view(): { yaw: number; pitch: number; dist: number };
  dispose(): void;
};

declare global {
  interface Window {
    __criptaLab?: Lab;
  }
}

const BACKGROUND = 0x262626;
/** Osso do `--osso` (a silhueta é preta chapada sobre ele) e o escuro da vista "sala". */
const BONE = 0xece4d6;
const ROOM_BACKGROUND = 0x0a0605;
const RULER_COLOR = 0xece4d6;
const SPIN_SPEED = 0.7;
const LIGHT_RADIUS = 3;

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** Coletor de descarte do modelo (o mesmo contrato do `own` das camadas). */
function createOwn(): { own: Own; drain(): void } {
  const items: (() => void)[] = [];
  const own = (<R extends { dispose(): void }>(resource: R): R => {
    items.push(() => resource.dispose());
    return resource;
  }) as Own;
  own.add = (cleanup) => {
    items.push(cleanup);
  };
  return {
    own,
    drain() {
      for (const fn of items.splice(0).reverse()) {
        try {
          fn();
        } catch (error) {
          console.error("[lab] erro ao descartar", error);
        }
      }
    },
  };
}

type Current = {
  id: LabId;
  model: THREE.Object3D;
  holder: THREE.Group;
  drain(): void;
  meshes: THREE.Mesh[];
  originals: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  clones: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  /** Por malha: px da textura (× repetição) e o lado maior da malha (m): a conta da sobreposição de texel. */
  texel: Map<THREE.Mesh, { px: number; face: number; band: DensityBand | null }>;
  /** Caixa da peça (m) e o quanto ela sobe na vista "sala" (o pé pousa no chão). */
  size: V3;
  ruler: THREE.Object3D;
};

export type StartLabOptions = {
  signal: AbortSignal;
  onLost(): void;
  /** Largura (px) coberta pelo painel à esquerda: o modelo fica centrado no resto da tela. */
  inset?(): number;
};

export async function startLab(host: HTMLElement, opts: StartLabOptions): Promise<Lab | null> {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches === true;
  let lab: Lab | null = null;
  let disposed = false;
  const engine: Engine | null = await createEngine(host, {
    coarse,
    settings: { ...DEFAULT_SETTINGS },
    signal: opts.signal,
    onLost: () => {
      lab?.dispose();
      opts.onLost();
    },
    onBroken: () => {
      lab?.dispose();
      opts.onLost();
    },
  });
  if (!engine) return null;
  if (opts.signal.aborted) {
    engine.dispose();
    return null;
  }
  const { three: T, scene, camera } = engine;

  /* ------------------------------------------------ estúdio */
  scene.fog = null;
  scene.background = protoColor(T, BACKGROUND);
  const studio = new T.Group();
  studio.name = "estudio";
  scene.add(studio);
  const ambient = new T.AmbientLight(protoColor(T, 0x707070), 1);
  const hemi = new T.HemisphereLight(protoColor(T, 0x8e9aa8), protoColor(T, 0x3a2f26), 1.1);
  const key = new T.DirectionalLight(protoColor(T, 0xfff2e2), 2.6);
  key.target.position.set(0, 0, 0);
  studio.add(ambient, hemi, key, key.target);

  const orbit: Orbit = createOrbit();
  const maker = (own: Own) => createMaker(T, engine.kit, own, "lab");
  const listeners = new Set<(s: LabSnapshot) => void>();
  let current: Current | null = null;
  let token = 0;
  const state: LabSnapshot = {
    id: null,
    status: "idle",
    error: null,
    stats: null,
    sizeCm: null,
    budget: null,
    goal: null,
    withinBudget: null,
    withinGoal: null,
    wireframe: false,
    post: 1,
    spin: false,
    light: 0.9,
    reduced: reducedMotion(),
    view: null,
    place: null,
    // desligada de início: a régua é uma chamada de desenho a mais e `live()` mede o orçamento da peça
    ruler: false,
    texel: false,
    screenPxPerM: null,
    texelBands: null,
  };
  let targetY = 0;
  let room: { group: THREE.Group; free(): void } | null = null;
  let roomLoading: Promise<void> | null = null;
  const sharedMats = new Map<string, THREE.Material>();
  const sharedMat = (key: string, color: number) => {
    let m = sharedMats.get(key);
    if (!m) {
      m = new T.MeshBasicMaterial({ color: protoColor(T, color) });
      sharedMats.set(key, m);
    }
    return m;
  };
  const silhouetteMat = () => sharedMat("silhueta", 0x000000);
  const bandMat = (band: DensityBand) => sharedMat(`faixa:${band}`, BAND_COLOR[band]);
  let fitted = 1.5;
  const publish = () => {
    state.reduced = reducedMotion();
    const copy = { ...state };
    for (const fn of listeners) fn(copy);
  };

  const placeLight = () => {
    key.position.set(Math.cos(state.light) * LIGHT_RADIUS, 2.2, Math.sin(state.light) * LIGHT_RADIUS);
  };
  placeLight();

  /* ------------------------------------------------ modelo atual */
  const clearCurrent = () => {
    const c = current;
    if (!c) return;
    current = null;
    c.holder.removeFromParent();
    c.ruler.removeFromParent();
    (c.ruler as THREE.LineSegments).geometry.dispose();
    ((c.ruler as THREE.LineSegments).material as THREE.Material).dispose();
    for (const clone of c.clones.values()) for (const m of Array.isArray(clone) ? clone : [clone]) m.dispose();
    disposeModel(c.holder, c.drain);
  };

  const silhouette = () => state.view === "silhueta";
  const inRoom = () => state.view === "sala";

  /** Sobreposição de texel: a faixa de cada malha contra a densidade da tela na distância atual. */
  const updateTexel = (force: boolean) => {
    const c = current;
    if (!c || !state.texel || silhouette()) return;
    const screen = screenDensity(orbit.dist, camera.fov, POST_DEFAULTS.low[1]);
    const bands: Record<DensityBand, number> = { sem: 0, baixa: 0, ok: 0, alta: 0 };
    let changed = force || state.screenPxPerM === null;
    for (const mesh of c.meshes) {
      const info = c.texel.get(mesh);
      if (!info) continue;
      const band = densityBand(texelDensity(info.px, info.face), screen);
      bands[band]++;
      if (info.band !== band || force) {
        info.band = band;
        mesh.material = bandMat(band);
        changed = true;
      }
    }
    const prev = state.texelBands;
    if (changed || !prev || (Object.keys(bands) as DensityBand[]).some((k) => prev[k] !== bands[k])) {
      state.texelBands = bands;
      state.screenPxPerM = Math.round(screen);
      publish();
    }
  };

  const applyWireframe = () => {
    const c = current;
    if (!c) return;
    c.ruler.visible = state.ruler && !silhouette();
    for (const mesh of c.meshes) {
      const original = c.originals.get(mesh);
      if (!original) continue;
      const info = c.texel.get(mesh);
      if (info) info.band = null;
      if (silhouette()) {
        mesh.material = silhouetteMat();
        continue;
      }
      if (state.texel) {
        mesh.material = info ? bandMat("sem") : original;
        continue;
      }
      if (!state.wireframe) {
        mesh.material = original;
        continue;
      }
      let clone = c.clones.get(mesh);
      if (!clone) {
        const wire = (m: THREE.Material) => {
          const copy = m.clone();
          (copy as THREE.MeshBasicMaterial).wireframe = true;
          return copy;
        };
        clone = Array.isArray(original) ? original.map(wire) : wire(original);
        c.clones.set(mesh, clone);
      }
      mesh.material = clone;
    }
    if (state.texel && !silhouette()) updateTexel(true);
    else if (!state.texel) {
      state.texelBands = null;
      state.screenPxPerM = null;
    }
  };

  /* A sala: a luz da Antessala (e a sombra da lâmpada) sobre um piso, com a peça pousada nele. O módulo da camada só
     carrega aqui (chunk do laboratório), na primeira vez que se pede a vista "sala". */
  const ensureRoom = (): Promise<void> => {
    roomLoading ??= import("../layers/antessala/scene").then(({ ANTESSALA_LIGHTS: L, LAMP_SHADOW: S }) => {
      if (disposed) return;
      const group = new T.Group();
      group.name = "sala-lab";
      group.visible = false;
      const floorGeo = new T.PlaneGeometry(6, 6);
      const floorMat = new T.MeshPhongMaterial({ color: protoColor(T, 0x8a8478), shininess: 4 });
      const floor = new T.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      floor.name = "piso-lab";
      const amb = new T.AmbientLight(protoColor(T, L.ambient.color), L.ambient.intensity);
      const hm = new T.HemisphereLight(protoColor(T, L.hemi.sky), protoColor(T, L.hemi.ground), L.hemi.intensity);
      const lamp = new T.SpotLight(protoColor(T, L.lamp.color), L.lamp.intensity, L.lamp.distance, L.lamp.angle, L.lamp.penumbra, L.lamp.decay);
      lamp.position.set(0.3, 1.86, 0.2);
      lamp.target.position.set(0, 0, 0);
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(S.mapSize, S.mapSize);
      lamp.shadow.camera.near = S.near;
      lamp.shadow.camera.far = S.far;
      lamp.shadow.bias = S.bias;
      lamp.shadow.normalBias = S.normalBias;
      const fill = new T.PointLight(protoColor(T, L.fill.color), L.fill.intensity, L.fill.distance, L.fill.decay);
      fill.position.set(-0.4, 1.7, 0.6);
      group.add(floor, amb, hm, lamp, lamp.target, fill);
      scene.add(group);
      room = {
        group,
        free() {
          group.removeFromParent();
          floorGeo.dispose();
          floorMat.dispose();
          lamp.shadow.dispose();
          for (const light of [amb, hm, lamp, fill]) light.dispose?.();
        },
      };
    });
    return roomLoading;
  };

  /** Liga/desliga o que a vista pede: estúdio ou sala, fundo, pé da peça no chão. */
  const applyScene = () => {
    const sala = inRoom() && room !== null;
    for (const light of [ambient, hemi, key]) light.visible = !sala;
    if (room) (room as { group: THREE.Group }).group.visible = sala;
    scene.background = protoColor(T, silhouette() ? BONE : sala ? ROOM_BACKGROUND : BACKGROUND);
    const c = current;
    targetY = 0;
    if (c) {
      c.holder.position.y = -c.holder.userData.centerY + (sala ? c.size[1] / 2 : 0);
      c.ruler.position.y = sala ? c.size[1] / 2 : 0;
      targetY = sala ? c.size[1] / 2 : 0;
      c.holder.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && sala) o.castShadow = true;
      });
    }
  };

  const applyView = (view: LabView) => {
    const size = current?.size ?? [0.3, 0.3, 0.3];
    const pose = viewPose(size, view);
    state.view = view;
    orbit.vYaw = 0;
    orbit.vPitch = 0;
    orbit.yaw = pose.yaw;
    orbit.pitch = clampPitch(-pose.pitch);
    orbit.dist = view === "silhueta" ? pose.dist : clampDist(pose.dist);
    applyScene();
    applyWireframe();
  };

  const select = async (id: LabId): Promise<void> => {
    const mine = ++token;
    state.id = id;
    state.status = "loading";
    state.error = null;
    publish();
    try {
      const build = await loadBuilder(id);
      if (disposed || mine !== token) return;
      const { own, drain } = createOwn();
      let model: THREE.Object3D;
      try {
        model = build(maker(own));
      } catch (error) {
        drain();
        throw error;
      }
      clearCurrent();
      const holder = new T.Group();
      holder.name = `lab:${id}`;
      holder.add(model);
      studio.add(holder);
      holder.updateMatrixWorld(true);
      const box = visibleBox(T, model);
      const center = box.getCenter(new T.Vector3());
      const size = box.getSize(new T.Vector3());
      holder.position.copy(center).negate();
      holder.userData.centerY = center.y;
      holder.updateMatrixWorld(true);

      const meshes: THREE.Mesh[] = [];
      const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        meshes.push(mesh);
        originals.set(mesh, mesh.material);
      });
      const texel = new Map<THREE.Mesh, { px: number; face: number; band: DensityBand | null }>();
      const part = new T.Box3();
      const dims = new T.Vector3();
      for (const mesh of meshes) {
        const first = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const map = (first as THREE.MeshPhongMaterial | undefined)?.map;
        const px = (map?.image as { width?: number } | undefined)?.width ?? 0;
        if (!map || px === 0) continue;
        part.setFromObject(mesh).getSize(dims);
        // aproximação: a textura cobre o lado maior da malha, `repeat` vezes (o UV real por face não é medido)
        texel.set(mesh, { px: px * Math.max(map.repeat.x, map.repeat.y), face: Math.max(dims.x, dims.y, dims.z), band: null });
      }
      const sizeM: V3 = [size.x, size.y, size.z];
      const ruler = buildRuler(T, sizeM, protoColor(T, RULER_COLOR).getHex());
      studio.add(ruler);
      current = { id, model, holder, drain, meshes, originals, clones: new Map(), texel, size: sizeM, ruler };
      applyWireframe();

      const meta = labMeta(id);
      const stats = measure(model);
      state.stats = stats;
      state.sizeCm = [round1(size.x * 100), round1(size.y * 100), round1(size.z * 100)];
      state.place = (meta as LabMeta).place ?? null;
      state.budget = meta.ceiling;
      state.goal = (meta as LabMeta).goal ?? null;
      state.withinBudget = stats.triangles <= meta.ceiling.triangles && stats.calls <= meta.ceiling.calls;
      state.withinGoal = state.goal ? stats.triangles <= state.goal.triangles && stats.calls <= state.goal.calls : null;
      state.status = "ready";
      fitted = fitDistance(Math.max(size.length() / 2, 0.01), camera.fov, camera.aspect);
      orbit.dist = fitted;
      orbit.vYaw = 0;
      orbit.vPitch = 0;
      if (state.view) applyView(state.view);
      publish();
      // O programa do modelo novo compila agora, não no primeiro quadro dele (SwiftShader leva centenas de ms).
      await engine.precompile().catch(() => undefined);
    } catch (error) {
      if (disposed || mine !== token) return;
      console.error(`[lab] não montou "${id}"`, error);
      state.status = "error";
      state.error = error instanceof Error ? error.message : String(error);
      state.stats = null;
      publish();
    }
  };

  /* ------------------------------------------------ ponteiro: arrastar gira, roda e pinça aproximam */
  const canvas = engine.renderer.domElement;
  const pointers = new Map<number, { x: number; y: number; t: number }>();
  let pinch = 0;
  const onDown = (e: PointerEvent) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ponteiro sintético sem captura: o arrasto segue pelo canvas */
    }
    if (pointers.size === 2) pinch = pinchDistance();
    orbit.dragging = true;
    orbit.vYaw = 0;
    orbit.vPitch = 0;
  };
  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const onMove = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    const dt = Math.max(0.004, (e.timeStamp - p.t) / 1000);
    p.x = e.clientX;
    p.y = e.clientY;
    p.t = e.timeStamp;
    if (pointers.size >= 2) {
      const d = pinchDistance();
      if (pinch > 0 && d > 0) orbit.dist = clampDist(orbit.dist * (pinch / d));
      pinch = d;
      return;
    }
    drag(orbit, dx, dy, dt);
  };
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    pinch = 0;
    if (pointers.size === 0) release(orbit, reducedMotion());
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    // pixels, linhas (×16) ou páginas (×100) -> o "clique" de 100 da roda
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    zoom(orbit, e.deltaY * unit);
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.style.cursor = "grab";

  /* ------------------------------------------------ quadro */
  let viewShift = 0;
  let viewW = 0;
  let viewH = 0;
  const stopFrame = engine.onFrame((dt) => {
    const reduced = reducedMotion();
    step(orbit, dt, reduced);
    if (state.spin && !reduced) {
      state.light += SPIN_SPEED * dt;
      placeLight();
    }
    const [x, y, z] = eye(orbit);
    if (state.texel) updateTexel(false);
    camera.position.set(x, y + targetY, z);
    camera.lookAt(0, targetY, 0);
    camera.updateMatrixWorld();
    // O painel cobre a esquerda: a imagem inteira desliza para a direita, e o modelo fica no meio do que sobra.
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const shift = Math.min(width * 0.45, Math.max(0, opts.inset?.() ?? 0)) / 2;
    if (shift !== viewShift || width !== viewW || height !== viewH) {
      viewShift = shift;
      viewW = width;
      viewH = height;
      if (shift === 0) camera.clearViewOffset();
      else camera.setViewOffset(width, height, -shift, 0, width, height);
    }
  });

  /** Espera `n` quadros desenhados (o engine chama `onFrame` a cada um). */
  const frames = (n: number) =>
    new Promise<void>((resolve) => {
      let left = n;
      const stop = engine.onFrame(() => {
        if (--left > 0) return;
        stop();
        resolve();
      });
    });
  const whenReady = () =>
    new Promise<void>((resolve) => {
      const off = (lab as Lab).subscribe((s) => {
        if (s.status === "ready" || s.status === "error") {
          off();
          resolve();
        }
      });
    });

  lab = {
    select,
    setWireframe(on) {
      state.wireframe = on;
      applyWireframe();
      publish();
    },
    setPost(mode) {
      engine.setPostMode(mode);
      state.post = mode;
      publish();
    },
    setSpin(on) {
      state.spin = on && !reducedMotion();
      publish();
    },
    setLight(angle) {
      if (!Number.isFinite(angle)) return;
      state.light = angle;
      placeLight();
      publish();
    },
    resetView() {
      state.view = null;
      applyScene();
      applyWireframe();
      Object.assign(orbit, createOrbit({ dist: fitted }));
      publish();
    },
    async setView(view) {
      if (view === "sala") await ensureRoom();
      if (disposed) return;
      if (state.status !== "ready") await whenReady();
      applyView(view);
      publish();
      await frames(2);
    },
    setRuler(on) {
      state.ruler = on;
      if (current) current.ruler.visible = on && !silhouette();
      publish();
    },
    setTexel(on) {
      state.texel = on;
      applyWireframe();
      publish();
    },
    async shot() {
      await frames(2);
      const stats = state.stats;
      return { view: state.view, tris: stats?.triangles ?? 0, calls: stats?.calls ?? 0, sizeCm: state.sizeCm ?? [0, 0, 0] };
    },
    drawTo(ctx, x, y, w, h) {
      return new Promise<void>((resolve) => {
        // O `requestAnimationFrame` do motor foi pedido antes do nosso: no quadro seguinte ele desenha e este lê.
        const stop = engine.onFrame(() => {
          stop();
          requestAnimationFrame(() => {
            const cv = engine.renderer.domElement;
            const k = cv.width / Math.max(1, cv.clientWidth);
            const sx = Math.min(cv.width - 1, Math.round((opts.inset?.() ?? 0) * k));
            ctx.drawImage(cv, sx, 0, cv.width - sx, cv.height, x, y, w, h);
            resolve();
          });
        });
      });
    },
    async audit(id) {
      const ids = id === undefined ? LAB_IDS : isLabId(id) ? [id] : [];
      if (id !== undefined && ids.length === 0) throw new Error(`laboratório: id "${id}" não está no registro`);
      const out: AuditResult[] = [];
      for (const one of ids) {
        if (disposed) break;
        const meta = labMeta(one);
        const entry = { id: one, class: meta.class, size: meta.size };
        const shown = current;
        if (shown && shown.id === one) {
          out.push(auditModel(shown.model, entry));
          continue;
        }
        const build = await loadBuilder(one);
        const { own, drain } = createOwn();
        const model = build(maker(own));
        try {
          out.push(auditModel(model, entry));
        } finally {
          disposeModel(model, drain);
        }
      }
      return out;
    },
    setOrbit(v) {
      if (state.view) {
        state.view = null;
        applyScene();
        applyWireframe();
      }
      orbit.vYaw = 0;
      orbit.vPitch = 0;
      if (v.yaw !== undefined && Number.isFinite(v.yaw)) orbit.yaw = v.yaw;
      if (v.pitch !== undefined && Number.isFinite(v.pitch)) orbit.pitch = clampPitch(v.pitch);
      if (v.dist !== undefined && Number.isFinite(v.dist)) orbit.dist = clampDist(v.dist);
    },
    snapshot: () => ({ ...state, reduced: reducedMotion() }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    inspect() {
      const c = current;
      const out: LabInspect = { originals: { count: 0, wireframe: 0 }, clones: { count: 0, wireframe: 0 }, meshes: [] };
      if (!c) return out;
      const flat = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]);
      const seen = new Set<THREE.Material>();
      for (const original of c.originals.values())
        for (const m of flat(original))
          if (!seen.has(m)) {
            seen.add(m);
            out.originals.count++;
            if ((m as THREE.MeshBasicMaterial).wireframe) out.originals.wireframe++;
          }
      for (const clone of c.clones.values())
        for (const m of flat(clone)) {
          out.clones.count++;
          if ((m as THREE.MeshBasicMaterial).wireframe) out.clones.wireframe++;
        }
      const cloneSet = new Set([...c.clones.values()].flatMap(flat));
      for (const mesh of c.meshes) {
        const m = flat(mesh.material)[0];
        out.meshes.push({ clone: !!m && cloneSet.has(m), wireframe: !!m && !!(m as THREE.MeshBasicMaterial).wireframe });
      }
      return out;
    },
    live() {
      const { frame, memory } = engine.info();
      return { calls: frame.scene.calls, triangles: frame.scene.triangles, geometries: memory.geometries, textures: memory.textures };
    },
    view: () => ({ yaw: orbit.yaw, pitch: orbit.pitch, dist: orbit.dist }),
    dispose() {
      if (disposed) return;
      disposed = true;
      token++;
      stopFrame();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      clearCurrent();
      studio.removeFromParent();
      for (const light of [ambient, hemi, key]) light.dispose?.();
      room?.free();
      for (const m of sharedMats.values()) m.dispose();
      listeners.clear();
      if (window.__criptaLab === lab) delete window.__criptaLab;
      engine.dispose();
    },
  };
  window.__criptaLab = lab;
  try {
    await engine.start();
  } catch (error) {
    lab.dispose();
    throw error;
  }
  if (opts.signal.aborted) {
    lab.dispose();
    return null;
  }
  return lab;
}

/** Caixa só do que se desenha (o `Box3.setFromObject` conta também o invisível, como a "além" da porta). */
function visibleBox(T: Engine["three"], root: THREE.Object3D): THREE.Box3 {
  const box = new T.Box3();
  const part = new T.Box3();
  root.updateWorldMatrix(true, true);
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) box.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
    }
    for (const child of o.children) walk(child);
  };
  walk(root);
  return box;
}

const round1 = (v: number) => Math.round(v * 10) / 10;
