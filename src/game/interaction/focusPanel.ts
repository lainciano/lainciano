import type * as THREE from "three";
import type { FocusApi, FocusPanel, FocusPiece, Line } from "../layers/types";
import type { MaterialKit } from "../render/materials";
import type { SaveApi } from "../save/store";
import { moveFocus } from "./focusNav";

/**
 * Painel de foco (B18), genérico: a câmera vai a uma pose diante de um conjunto de peças (o cadeado de rodas é o 1º uso),
 * as setas/WASD movem o foco, E age, o arrasto vertical gira a peça tratada, tocar numa peça a foca (e age, se ela é de
 * `tap`). É um PAINEL da pilha (`shell/panelStack.ts`, modo `focus`); este módulo só cuida da cena e do foco.
 *
 * - A câmera é levada por `setPose` (o jogador a aplica por cima do balanço; `null` devolve a câmera ao jogador). Entrar e
 *   sair leva 0,4 s e 0,3 s; com movimento reduzido é corte. As mãos se guardam sozinhas (a pilha tem um painel).
 * - O foco aparece como uma moldura âmbar fina em volta da peça (4 barras, material do kit: nenhum programa novo).
 * - Luz do close-up: as peças de `fill` ganham um emissivo (baixo: sem mapa de emissivo ele é chapado e lava a textura) da própria cor enquanto o painel está aberto (uniform; uma luz
 *   a mais recompilaria todos os programas). Restaurado ao fechar.
 * - Sem DOM: o que se diz sai pelas legendas (`say`), que o leitor de tela também lê.
 */

export const FOCUS = {
  /** Entrada e saída da câmera (s). */
  inSeconds: 0.4,
  outSeconds: 0.3,
  /** Arrasto vertical que vale um passo de giro (px). */
  dragStep: 26,
  /** Moldura do foco: espessura e folga (m). */
  frame: 0.0022,
  margin: 0.004,
  /** Quanto o emissivo de `fill` sobe, como fração da cor da peça. */
  fill: 0.12,
  /** Peça com mapa: o emissivo usa o próprio mapa (a textura não é lavada) e pode ser mais forte. */
  fillMapped: 0.5,
  /** Arrasto para baixo que fecha o painel no toque (px; R15 de controles). */
  swipeClose: 80,
  /** Leitura em close (06/12): px de mouse que levam o olhar de um lado ao outro da página. */
  lookSpan: 700,
  /** Suavização do olhar e da aproximação (1/s). */
  lookEase: 7,
  /** Cada clique da roda aproxima esta fração da distância. */
  zoomStep: 0.12,
} as const;

/** Como voltar (dito na 1ª abertura): teclado e mouse, ou toque. */
const FOCUS_HINT = { keys: "⌫ ou botão direito para voltar.", touch: "Fechar ou arrastar para baixo." } as const;

export type CameraPose = { x: number; y: number; z: number; yaw: number; pitch: number };

export type FocusDeps = {
  three: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  kit: MaterialKit;
  save: SaveApi;
  say(line: Line): void;
  sfx(name: string): void;
  /** Prende a câmera numa pose (`null` solta). */
  setPose(pose: CameraPose | null): void;
  reduced(): boolean;
  /** Ponteiro grosso (toque): o painel ganha o botão "fechar" (na casca) e o arrasto para baixo fecha (R15). */
  coarse(): boolean;
  /** O painel pediu para fechar (o gesto que o fechou já foi tratado aqui): a sessão desempilha. */
  onClose(): void;
  /** Exposição do close (prova B2 `FOCUS`): o multiplicador da pose ao abrir, `null` ao fechar. */
  setExposure?(focus: number | null): void;
};

export type FocusState = { open: boolean; id: string | null; focused: string | null; pieces: string[]; camera: CameraPose | null; moving: boolean; closable: boolean };

export type Focus = {
  open(panel: FocusPanel): void;
  /** Fecha por dentro (a pilha já desempilhou, ou é o `api.close`). Idempotente. */
  close(): void;
  isOpen(): boolean;
  nav(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void;
  act(): void;
  /** Arrasto em pixels (a soma vertical vira passos de giro). */
  drag(dx: number, dy: number): void;
  /** Arrasto para baixo que começou fora de qualquer peça (px, total desde o toque): ≥ `FOCUS.swipeClose` fecha (só no toque). */
  swipe(dyPx: number): void;
  /** Ponto do palco (NDC): foca a peça sob ele; devolve se achou. */
  press(ndcX: number, ndcY: number): boolean;
  /** Toque sem arrastar: foca e, se a peça é de `tap`, age. */
  tap(ndcX: number, ndcY: number): void;
  /** Leitura em close: movimento do mouse (px) passeia o olhar pela página. */
  look(dx: number, dy: number): void;
  /** Leitura em close: a roda aproxima (sinal da roda: negativo aproxima). */
  zoom(delta: number): void;
  /** R no close de leitura: a versão em texto. */
  text(): void;
  update(dt: number): void;
  state(): FocusState;
  dispose(): void;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (k: number) => k * k * (3 - 2 * k);
const angDiff = (a: number, b: number) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
};

/**
 * Pose do close de leitura com o olhar deslocado (pura): `pan` em metros ao longo da direita e do alto de quem olha,
 * `zoom` a fração da distância andada na direção da página. O alvo anda junto: o olho passeia paralelo à página.
 */
export function readingPose(position: readonly [number, number, number], target: readonly [number, number, number], pan: { x: number; y: number }, zoom: number): CameraPose {
  const fx = target[0] - position[0];
  const fy = target[1] - position[1];
  const fz = target[2] - position[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  const [dx, dy, dz] = [fx / fl, fy / fl, fz / fl];
  // direita = frente × alto do mundo; olhando reto para baixo, a direita do mundo
  let rx = -dz;
  let rz = dx;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-4) [rx, rz] = [1, 0];
  else [rx, rz] = [rx / rl, rz / rl];
  // alto da tela = direita × frente
  const ux = -rz * dy;
  const uy = rz * dx - rx * dz;
  const uz = rx * dy;
  const ox = rx * pan.x + ux * pan.y;
  const oy = uy * pan.y;
  const oz = rz * pan.x + uz * pan.y;
  const p: [number, number, number] = [position[0] + ox + fx * zoom, position[1] + oy + fy * zoom, position[2] + oz + fz * zoom];
  const t: [number, number, number] = [target[0] + ox, target[1] + oy, target[2] + oz];
  return poseLookingAt(p, t);
}

/** Pose da câmera a partir de uma posição e de um ponto para onde olhar. */
export function poseLookingAt(position: readonly [number, number, number], target: readonly [number, number, number]): CameraPose {
  const dx = target[0] - position[0];
  const dy = target[1] - position[1];
  const dz = target[2] - position[2];
  return { x: position[0], y: position[1], z: position[2], yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

export function createFocus(d: FocusDeps): Focus {
  const { three: T, camera } = d;
  let panel: FocusPanel | null = null;
  let focused: string | null = null;
  let disposed = false;
  let drag = 0;
  /** Arrasto que começou fora das peças (toque): é gesto de sair, não de girar. */
  let swiping = false;
  let swipeTotal = 0;
  let tween: { from: CameraPose; to: CameraPose; t: number; dur: number; release: boolean } | null = null;
  let current: CameraPose | null = null;
  let entry: CameraPose | null = null;
  // leitura em close: o olhar (meta e atual) e a aproximação
  const gaze = { x: 0, y: 0, gx: 0, gy: 0, z: 0, gz: 0 };

  // moldura do foco
  const frame = new T.Group();
  frame.name = "foco-moldura";
  frame.visible = false;
  const barGeo = new T.BoxGeometry(1, 1, 1);
  const barMat = d.kit.basic({ color: 0xffb347 });
  const bars = [0, 1, 2, 3].map(() => {
    const m = new T.Mesh(barGeo, barMat);
    m.castShadow = false;
    m.receiveShadow = false;
    frame.add(m);
    return m;
  });
  d.scene.add(frame);

  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2();
  const box = new T.Box3();
  const size = new T.Vector3();
  const center = new T.Vector3();
  const right = new T.Vector3();
  const up = new T.Vector3();
  const toCam = new T.Vector3();

  type Lit = { mat: THREE.MeshPhongMaterial; r: number; g: number; b: number; map: THREE.Texture | null };
  let lit: Lit[] = [];
  const lightUp = (roots: readonly THREE.Object3D[]) => {
    const seen = new Set<THREE.Material>();
    for (const root of roots)
      root.traverse((n) => {
        const mesh = n as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const p = m as THREE.MeshPhongMaterial;
          if (seen.has(m) || !p.emissive?.isColor || !p.color?.isColor) continue;
          seen.add(m);
          lit.push({ mat: p, r: p.emissive.r, g: p.emissive.g, b: p.emissive.b, map: p.emissiveMap });
          if (p.map) {
            // emissivo modulado pelo mapa: a textura continua legível. Peça já montada com `emissiveMap = map` só muda o
            // uniform; sem isso o material trocaria de programa no meio da câmera (compila uma variante).
            p.emissive.setRGB(FOCUS.fillMapped, FOCUS.fillMapped * 0.85, FOCUS.fillMapped * 0.6);
            if (p.emissiveMap !== p.map) {
              p.emissiveMap = p.map;
              p.needsUpdate = true;
            }
          } else p.emissive.setRGB(p.emissive.r + p.color.r * FOCUS.fill, p.emissive.g + p.color.g * FOCUS.fill * 0.85, p.emissive.b + p.color.b * FOCUS.fill * 0.6);
        }
      });
  };
  const restore = () => {
    for (const l of lit) {
      l.mat.emissive.setRGB(l.r, l.g, l.b);
      if (l.mat.emissiveMap !== l.map) {
        l.mat.emissiveMap = l.map;
        l.mat.needsUpdate = true;
      }
    }
    lit = [];
  };

  const piece = (id: string | null): FocusPiece | undefined => (id === null ? undefined : panel?.pieces.find((p) => p.id === id));
  const api = (): FocusApi => ({ save: d.save, say: d.say, sfx: d.sfx, close: () => close(true) });
  /** Como sair, dito uma vez na 1ª fala do painel (a região viva que já existe; sem rótulo novo na casca). */
  let hinted = false;
  const speak = (id: string) => {
    const p = piece(id);
    if (!p || !panel) return;
    let text = panel.announce?.(id, d.save.get()) ?? p.label;
    if (!hinted) {
      hinted = true;
      text += ` ${d.coarse() ? FOCUS_HINT.touch : FOCUS_HINT.keys}`;
    }
    d.say({ text, kind: "system", gesture: true });
  };
  const setFocus = (id: string) => {
    if (focused === id) return;
    focused = id;
    speak(id);
  };

  const moveCamera = (to: CameraPose, seconds: number, release: boolean) => {
    const from = current ?? entry ?? to;
    if (seconds <= 0 || d.reduced()) {
      tween = null;
      current = release ? null : to;
      d.setPose(release ? null : to);
      return;
    }
    tween = { from, to, t: 0, dur: seconds, release };
  };

  /** Quanto a caixa da peça ocupa na tela (m, ao longo da direita e do alto da câmera) e onde fica. */
  const place = () => {
    const p = piece(focused);
    if (!p) return;
    p.root.updateWorldMatrix(true, true);
    box.setFromObject(p.root);
    if (box.isEmpty()) return;
    box.getSize(size);
    box.getCenter(center);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const w = Math.abs(right.x) * size.x + Math.abs(right.y) * size.y + Math.abs(right.z) * size.z + FOCUS.margin;
    const h = Math.abs(up.x) * size.x + Math.abs(up.y) * size.y + Math.abs(up.z) * size.z + FOCUS.margin;
    // 1 cm para o lado da câmera: a moldura nunca fica dentro da peça
    toCam.copy(camera.position).sub(center).normalize().multiplyScalar(0.012);
    frame.position.copy(center).add(toCam);
    frame.quaternion.copy(camera.quaternion);
    const t = FOCUS.frame;
    bars[0].scale.set(w, t, t);
    bars[0].position.set(0, h / 2, 0);
    bars[1].scale.set(w, t, t);
    bars[1].position.set(0, -h / 2, 0);
    bars[2].scale.set(t, h, t);
    bars[2].position.set(-w / 2, 0, 0);
    bars[3].scale.set(t, h, t);
    bars[3].position.set(w / 2, 0, 0);
    frame.visible = true;
  };

  const hitPiece = (nx: number, ny: number): FocusPiece | undefined => {
    if (!panel) return undefined;
    ndc.set(nx, ny);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(panel.pieces.map((p) => p.root), true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o) {
        const found = panel.pieces.find((p) => p.root === o);
        if (found) return found;
        o = o.parent;
      }
    }
    return undefined;
  };

  function close(viaApi: boolean) {
    if (!panel) return;
    panel = null;
    focused = null;
    drag = 0;
    swiping = false;
    swipeTotal = 0;
    frame.visible = false;
    restore();
    d.setExposure?.(null);
    const back = entry;
    entry = null;
    if (back) moveCamera(back, FOCUS.outSeconds, true);
    else d.setPose(null);
    if (viaApi) d.onClose();
  }

  function swipe(dyPx: number) {
    if (panel && d.coarse() && dyPx >= FOCUS.swipeClose) close(true);
  }

  return {
    open(next) {
      if (disposed) return;
      if (panel) close(false);
      panel = next;
      entry = { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: camera.rotation.y, pitch: camera.rotation.x };
      current = entry;
      moveCamera(poseLookingAt(next.pose.position, next.pose.target), FOCUS.inSeconds, false);
      if (next.fill) lightUp(next.fill);
      d.setExposure?.(next.pose.exposure ?? null);
      Object.assign(gaze, { x: 0, y: 0, gx: 0, gy: 0, z: 0, gz: 0 });
      focused = null;
      setFocus(next.start);
    },
    close: () => close(false),
    isOpen: () => panel !== null,
    nav(dx, dy) {
      if (!panel || !focused) return;
      if (panel.nav?.(focused, dx, dy, api())) {
        speak(focused);
        return;
      }
      setFocus(moveFocus(panel.pieces, focused, dx, dy));
    },
    act() {
      if (panel && focused) panel.act(focused, api());
    },
    swipe,
    drag(dx, dy) {
      if (!panel || !focused) return;
      // no close de leitura o arrasto (toque) passeia o olhar, ao contrário da mão: puxa-se a página
      if (panel.read && !swiping) {
        this.look(-dx, -dy);
        return;
      }
      if (swiping) {
        swipeTotal += dy;
        swipe(swipeTotal);
        return;
      }
      drag += dy;
      let steps = 0;
      while (panel && focused && Math.abs(drag) >= FOCUS.dragStep) {
        const dir = drag < 0 ? 1 : -1;
        drag += dir > 0 ? FOCUS.dragStep : -FOCUS.dragStep;
        panel.nav?.(focused, 0, dir, api());
        steps += 1;
      }
      if (steps > 0 && focused) speak(focused);
    },
    press(nx, ny) {
      drag = 0;
      swipeTotal = 0;
      const p = hitPiece(nx, ny);
      swiping = !p && d.coarse();
      if (!p) return false;
      setFocus(p.id);
      return true;
    },
    tap(nx, ny) {
      const p = hitPiece(nx, ny);
      if (!p || !panel) return;
      setFocus(p.id);
      if (p.tap) panel.act(p.id, api());
      // no toque não há R: tocar na página do close de leitura abre a versão em texto
      else if (panel.read && d.coarse()) panel.text?.(api());
    },
    look(dx, dy) {
      const r = panel?.read;
      if (!r) return;
      const k = (2 * r.pan) / FOCUS.lookSpan;
      gaze.gx = Math.max(-r.pan, Math.min(r.pan, gaze.gx + dx * k));
      gaze.gy = Math.max(-r.pan, Math.min(r.pan, gaze.gy - dy * k));
    },
    zoom(delta) {
      const r = panel?.read;
      if (!r) return;
      gaze.gz = Math.max(0, Math.min(r.zoom, gaze.gz - Math.sign(delta) * FOCUS.zoomStep));
    },
    text() {
      if (panel?.text) panel.text(api());
    },
    update(dt) {
      if (tween) {
        tween.t += Math.max(0, dt);
        const k = ease(clamp01(tween.t / tween.dur));
        const { from, to } = tween;
        const p: CameraPose = {
          x: from.x + (to.x - from.x) * k,
          y: from.y + (to.y - from.y) * k,
          z: from.z + (to.z - from.z) * k,
          yaw: from.yaw + angDiff(to.yaw, from.yaw) * k,
          pitch: from.pitch + (to.pitch - from.pitch) * k,
        };
        const done = tween.t >= tween.dur;
        const release = tween.release;
        current = done && release ? null : p;
        d.setPose(done && release ? null : p);
        if (done) tween = null;
      }
      if (panel?.read && !tween) {
        const k = d.reduced() ? 1 : 1 - Math.exp(-Math.max(0, dt) * FOCUS.lookEase);
        gaze.x += (gaze.gx - gaze.x) * k;
        gaze.y += (gaze.gy - gaze.y) * k;
        gaze.z += (gaze.gz - gaze.z) * k;
        if (Math.abs(gaze.x) + Math.abs(gaze.y) + gaze.z > 1e-5) {
          current = readingPose(panel.pose.position, panel.pose.target, gaze, gaze.z);
          d.setPose(current);
        }
      }
      if (panel && !panel.read) place();
    },
    state: () => ({ open: panel !== null, id: panel?.id ?? null, focused, pieces: panel?.pieces.map((p) => p.id) ?? [], camera: current, moving: tween !== null, closable: panel !== null && d.coarse() }),
    dispose() {
      if (disposed) return;
      close(false);
      d.setPose(null);
      disposed = true;
      frame.removeFromParent();
      barGeo.dispose();
    },
  };
}
