import type * as THREE from "three";
import type { InteractiveObject } from "../layers/types";
import type { SaveV1 } from "../save/schema";
import { STRINGS } from "../shell/strings";
import type { Vec2 } from "../world/collision";
import { inReach } from "../world/reach";
import { holdFor } from "./hold";

/**
 * Mira e ciclo de alvos (contrato §3, bíblia 12b.3). Aviso de interação SÓ de perto: 1,45 m no chão e 2,4 m em
 * 3D até o ponto mirado (`world/reach.ts`); nunca "ir até" à distância. Sem alvo ao alcance, `E` e `Q` passam
 * pelos objetos habilitados, visíveis e não encobertos do lugar atual (`cycleOrder`). Quase tudo é lógica pura;
 * só os raios (`rayHit`, `touchHit`, `coneHit`, `aimPoint`) tocam o three (instância recebida, nenhum import em tempo
 * de execução).
 */

/** Primeiro objeto interativo acertado pelo raio do centro da tela e onde (ponto do acerto, distância 3D). */
export type Hit = { id: string; x: number; z: number; distance: number };
export type Target = { id: string; inReach: boolean };

/** Há um alvo e ele cabe no alcance? Acerto longe devolve o alvo com `inReach: false` (a mão não sobe, sem aviso). */
export function pickTarget(hit: Hit | null, player: Vec2): Target | null {
  if (!hit) return null;
  return { id: hit.id, inReach: inReach(player, hit) };
}

/**
 * Texto e tecla do aviso; `progress` é o anel de segurar (null = sem anel). `at` (segurar por toque, T12): o aviso
 * vai para perto do dedo (px no palco), não para baixo da mira.
 */
export type PromptModel = { text: string; key: "press" | "hold"; progress: number | null; at?: { x: number; y: number } };

/**
 * O que o `Prompt` recebe. Só com o alvo ao alcance: fora disso, nada (null), nunca um aviso de "ir até".
 * `holdProgress` é o anel em curso; `holding` diz que o gesto está sendo feito.
 */
export function promptFor(
  target: Target | null,
  object: InteractiveObject | undefined,
  state: SaveV1,
  holdProgress: number,
  holding: boolean,
): PromptModel | null {
  if (!target || !target.inReach || !object) return null;
  const hold = holdFor(object, state);
  if (hold) return { text: hold.verb, key: "hold", progress: holding || holdProgress > 0 ? holdProgress : 0 };
  return { text: object.verb(state), key: "press", progress: null };
}

/** Objeto visível: ao menos um `root` com toda a cadeia de pais visível. */
export function objectVisible(o: InteractiveObject): boolean {
  return o.roots.some((root) => {
    for (let n: THREE.Object3D | null = root; n; n = n.parent) if (!n.visible) return false;
    return true;
  });
}

/** Encoberto por outro objeto que está lá (habilitado e visível): a carta sob o celular. */
export function isCovered(o: InteractiveObject, objects: readonly InteractiveObject[], state: SaveV1, visible: (o: InteractiveObject) => boolean): boolean {
  if (!o.hiddenBy) return false;
  const cover = objects.find((x) => x.id === o.hiddenBy);
  return !!cover && cover.enabled(state) && visible(cover);
}

/**
 * Ids que o ciclo percorre: os do lugar atual, habilitados, visíveis e NÃO encobertos, na ordem da camada. Sem
 * lugar (em viagem ou longe de qualquer parada) não há ciclo.
 */
export function cycleOrder(
  objects: readonly InteractiveObject[],
  place: string | null,
  state: SaveV1,
  visible: (o: InteractiveObject) => boolean,
): string[] {
  if (place === null) return [];
  const out: string[] = [];
  for (const o of objects) {
    if (o.place !== place || !o.enabled(state) || !visible(o) || isCovered(o, objects, state, visible)) continue;
    out.push(o.id);
  }
  return out;
}

/** O próximo da ordem depois de `from` (dá a volta); origem fora da lista começa pelo primeiro. */
export function nextInCycle(order: readonly string[], from: string | null): string | null {
  if (order.length === 0) return null;
  const i = from === null ? -1 : order.indexOf(from);
  return order[(i + 1) % order.length];
}

/**
 * Raio do centro da tela contra os objetos interativos habilitados, visíveis e não encobertos; devolve o mais
 * perto. `raycaster.setFromCamera` é feito aqui (o chamador reaproveita raycaster e vetor, sem alocar por leitura).
 */
export function rayHit(
  raycaster: THREE.Raycaster,
  camera: THREE.Camera,
  center: THREE.Vector2,
  objects: readonly InteractiveObject[],
  state: SaveV1 | undefined,
): Hit | null {
  raycaster.setFromCamera(center, camera);
  let best: THREE.Intersection | null = null;
  let bestId: string | null = null;
  for (const o of objects) {
    if (state && (!o.enabled(state) || isCovered(o, objects, state, objectVisible))) continue;
    if (!objectVisible(o)) continue;
    const hits = raycaster.intersectObjects(o.roots, true);
    if (hits[0] && (!best || hits[0].distance < best.distance)) {
      best = hits[0];
      bestId = o.id;
    }
  }
  return best && bestId ? { id: bestId, x: best.point.x, z: best.point.z, distance: best.distance } : null;
}

/**
 * Para onde o ciclo vira o olhar: um ponto da superfície do objeto que o raio do centro da tela acerta DE FATO
 * (o centro da caixa de uma mesa fica dentro do tampo, o de um móvel oco, entre as peças). Testa o centro, o topo
 * e um ponto a 3/4 da altura, a partir do olho, e fica com o primeiro cujo raio chega ao próprio objeto antes de
 * qualquer outro; se nenhum chegar, o centro da caixa.
 */
export function aimPoint(
  three: typeof THREE,
  raycaster: THREE.Raycaster,
  eye: THREE.Vector3,
  objects: readonly InteractiveObject[],
  target: InteractiveObject,
  state: SaveV1 | undefined,
  out = new three.Vector3(),
): THREE.Vector3 {
  const box = new three.Box3();
  for (const root of target.roots) {
    root.updateWorldMatrix(true, true);
    box.expandByObject(root);
  }
  const c = box.getCenter(new three.Vector3());
  const candidates = [c, new three.Vector3(c.x, box.max.y - 0.005, c.z), new three.Vector3(c.x, box.min.y + (box.max.y - box.min.y) * 0.75, c.z)];
  const dir = new three.Vector3();
  for (const cand of candidates) {
    dir.subVectors(cand, eye);
    if (dir.lengthSq() < 1e-8) continue;
    raycaster.set(eye, dir.normalize());
    let best: THREE.Intersection | null = null;
    let bestId: string | null = null;
    for (const o of objects) {
      if (state && (!o.enabled(state) || isCovered(o, objects, state, objectVisible))) continue;
      if (!objectVisible(o)) continue;
      const hit = raycaster.intersectObjects(o.roots, true)[0];
      if (hit && (!best || hit.distance < best.distance)) {
        best = hit;
        bestId = o.id;
      }
    }
    if (best && bestId === target.id) return out.copy(best.point);
  }
  return out.copy(c);
}

/** Toque (R11): o objeto é procurado no dedo e em 8 pontos de um anel deste raio (px CSS). */
export const TOUCH_SLOP_PX = 22;
/** Mouse (R12): folga do cone em volta do centro e o maior lado de um objeto que a recebe (m). */
export const CONE_DEG = 0.6;
export const SMALL_OBJECT_M = 0.08;
/** O que pode estar "na frente" do ponto acertado sem contar como obstáculo (a própria superfície, a caixa de acerto). */
const OCCLUDER_MARGIN = 0.03;

export type AimDeps = {
  three: typeof THREE;
  raycaster: THREE.Raycaster;
  camera: THREE.Camera;
  objects: readonly InteractiveObject[];
  state: SaveV1 | undefined;
  player: Vec2;
  /** Onde procurar o que tapa um acerto de folga (a cena); `ignore`: o que anda com o jogador (mãos, corpo). */
  occluders?: { scene: THREE.Object3D; ignore?: readonly THREE.Object3D[] };
};

/** Há parede (ou outra coisa opaca à vista que não é o alvo) entre o olho e o ponto acertado? */
function occluded(d: AimDeps, target: InteractiveObject, ndc: THREE.Vector2, distance: number): boolean {
  if (!d.occluders) return false;
  const skip = new Set<THREE.Object3D>([d.camera, ...target.roots, ...(d.occluders.ignore ?? [])]);
  const solid: THREE.Object3D[] = [];
  const walk = (n: THREE.Object3D) => {
    if (!n.visible || skip.has(n)) return;
    const mesh = n as THREE.Mesh;
    if (mesh.isMesh) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (list.some((m) => m.visible && !m.transparent && m.colorWrite)) solid.push(mesh);
    }
    for (const child of n.children) walk(child);
  };
  walk(d.occluders.scene);
  d.raycaster.setFromCamera(ndc, d.camera);
  const far = d.raycaster.far;
  d.raycaster.far = Math.max(0, distance - OCCLUDER_MARGIN);
  const blocked = d.raycaster.intersectObjects(solid, false).length > 0;
  d.raycaster.far = far;
  return blocked;
}

const boxOf = (three: typeof THREE, o: InteractiveObject) => {
  const box = new three.Box3();
  for (const root of o.roots) box.expandByObject(root);
  return box;
};

const sizes = new WeakMap<InteractiveObject, number>();
/** Maior lado da caixa do objeto (m), medido uma vez. */
function sizeOf(three: typeof THREE, o: InteractiveObject): number {
  let size = sizes.get(o);
  if (size === undefined) {
    const v = boxOf(three, o).getSize(new three.Vector3());
    sizes.set(o, (size = Math.max(v.x, v.y, v.z)));
  }
  return size;
}

/**
 * Acerto do centro `at`; se ele não está ao alcance, os pontos em volta (`offsets`, em NDC). Entre os objetos ao
 * alcance e não tapados, vence o de centro mais perto de `at` (medido em `unit`). Sem nenhum, o acerto do centro.
 */
function around(d: AimDeps, at: THREE.Vector2, offsets: readonly (readonly [number, number])[], unit: { x: number; y: number }, fits: (o: InteractiveObject) => boolean): Hit | null {
  const center = rayHit(d.raycaster, d.camera, at, d.objects, d.state);
  if (center && inReach(d.player, center)) return center;
  const found: { hit: Hit; object: InteractiveObject; ndc: THREE.Vector2; score: number }[] = [];
  const c = new d.three.Vector3();
  for (const [dx, dy] of offsets) {
    const ndc = new d.three.Vector2(at.x + dx, at.y + dy);
    const hit = rayHit(d.raycaster, d.camera, ndc, d.objects, d.state);
    const object = hit && d.objects.find((o) => o.id === hit.id);
    if (!hit || !object || !inReach(d.player, hit) || !fits(object)) continue;
    boxOf(d.three, object).getCenter(c).project(d.camera);
    found.push({ hit, object, ndc, score: Math.hypot((c.x - at.x) / unit.x, (c.y - at.y) / unit.y) });
  }
  found.sort((a, b) => a.score - b.score);
  return found.find((f) => !occluded(d, f.object, f.ndc, f.hit.distance))?.hit ?? center;
}

/** Toque (R11): `finger` em NDC; `slop` é o raio de 22 px CSS convertido para NDC em cada eixo. */
export function touchHit(d: AimDeps, finger: THREE.Vector2, slop: { x: number; y: number }): Hit | null {
  const ring = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * slop.x, Math.sin((i * Math.PI) / 4) * slop.y] as const);
  return around(d, finger, ring, slop, () => true);
}

/** Mouse (R12): o raio do centro e, para objetos pequenos, mais quatro a 0,6° dele. */
export function coneHit(d: AimDeps): Hit | null {
  const p = (d.camera as THREE.PerspectiveCamera).projectionMatrix.elements;
  const t = Math.tan((CONE_DEG * Math.PI) / 180);
  const x = t * p[0];
  const y = t * p[5];
  return around(d, new d.three.Vector2(0, 0), [[x, 0], [-x, 0], [0, y], [0, -y]], { x, y }, (o) => sizeOf(d.three, o) < SMALL_OBJECT_M);
}

/** Verbo "ler a carta" → ação "ler" e coisa "carta"; verbo sem artigo ("dar corda") vai inteiro. */
const VERB = /^(\S+) (?:o|a|os|as|um|uma|no|na|nos|nas|pelo|pela) (.+)$/;
export const thingOf = (verb: string): string => VERB.exec(verb)?.[2] ?? verb;

/** O que a região viva diz do alvo (R22): "alvo: carta · E ler". */
export function announceTarget(verb: string, key: "press" | "hold", coarse: boolean, keyName = "E"): string {
  const [, action, thing] = VERB.exec(verb) ?? [];
  const hold = key === "hold";
  const how = coarse ? (hold ? STRINGS.keepFinger : STRINGS.tap) : hold ? `${STRINGS.hold} ${keyName}` : keyName;
  const tail = !action ? how : coarse || hold ? `${how} ${STRINGS.to} ${action}` : `${how} ${action}`;
  return `${STRINGS.target}: ${thing ?? verb} · ${tail}`;
}

/** Intervalo mínimo entre dois anúncios (R22), em segundos. */
export const ANNOUNCE_GAP_S = 0.7;

export type AnnounceKind = "target" | "event";

/**
 * Ritmo da região viva: no máximo um anúncio a cada 700 ms. O que chega no intervalo espera e sai junto, num só:
 * do alvo vale o mais novo; os acontecimentos (pegar, abrir, fechar) não se perdem.
 */
export function createAnnouncer(emit: (text: string) => void, gap = ANNOUNCE_GAP_S) {
  let since = gap;
  let events: string[] = [];
  let target: string | null = null;
  return {
    push(kind: AnnounceKind, text: string) {
      if (kind === "target") target = text;
      else events.push(text);
    },
    update(dt: number) {
      since += dt;
      if (since < gap - 1e-9 || (target === null && events.length === 0)) return;
      const text = [...events, ...(target === null ? [] : [target])].join(". ");
      events = [];
      target = null;
      since = 0;
      emit(text);
    },
  };
}
