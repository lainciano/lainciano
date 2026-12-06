import type * as THREE from "three";
import type { DogFrame } from "./animator";
import { BONE_INDEX, BONES, type BoneId, type V3 } from "./skeleton";

/**
 * Corpo do Vigia (T1), todo em código: tronco, pescoço e cabeça num tubo só ao longo da coluna (peito fundo, cintura
 * recolhida, degrau no stop), mandíbula, língua, dentes, olhos, orelhas caídas, quatro pernas, rabo, e a coleira com
 * plaqueta, mosquetão e a chave mestra. Uma malha com pesos de pele (no máximo dois ossos por vértice). A cor do pelo
 * vai no vértice (`coatColor`); a chave e o mosquetão ficam no fim do índice (`keyRange`), para o jogo sumir com eles
 * pelo alcance de desenho quando a chave é tirada. Os ossos do three são planos (todos filhos da raiz), como o
 * animador devolve (`DogFrame`).
 */

export type DogBody = {
  geometry: THREE.BufferGeometry;
  triangles: number;
  /** Quantos vértices, do começo, formam a parte simétrica em x (corpo, pernas, cabeça). */
  symmetric: number;
  /** Trecho do índice da chave mestra e do mosquetão (no fim). */
  keyRange: { start: number; count: number };
};

/* ------------------------------------------------------------------ pelagem */

/** Preto com caramelo nas patas, no peito, nas sobrancelhas e na lateral do focinho (fotos de referência). */
export function coatColor(p: V3): "preto" | "caramelo" {
  const [x, y, z] = p;
  // patas até o meio da canela
  if (y < 0.2) return "caramelo";
  if (z > 0.25 && y > 0.25 && y < 0.42 && Math.abs(x) < 0.07) return "caramelo";
  if (z > 0.5 && y > 0.685 && y < 0.705 && Math.abs(Math.abs(x) - 0.03) < 0.014) return "caramelo";
  if (z > 0.535 && y < 0.65 && Math.abs(x) > 0.014) return "caramelo";
  return "preto";
}

/** 0 curto … 1 longo: longo no peito, atrás das coxas e no rabo; curto no focinho e nas patas. */
export function coatLength(p: V3): number {
  const [, y, z] = p;
  if (y < 0.13) return 0.15;
  if (z > 0.5) return 0.15;
  if (z < -0.36) return 1;
  if (z < -0.26 && y > 0.18 && y < 0.5) return 0.9;
  if (z > 0.2 && y > 0.28 && y < 0.5) return 0.9;
  return 0.5;
}

const BLACK: V3 = [0.03, 0.03, 0.035];
const TAN: V3 = [0.42, 0.21, 0.08];
const coat = (p: V3): V3 => (coatColor(p) === "caramelo" ? TAN : BLACK);

/* ------------------------------------------------------------------ pesos */

type Weight = { a: number; b: number; wb: number };
const rest = (id: BoneId): V3 => BONES[BONE_INDEX[id]].head;
const rigid = (id: BoneId): Weight => ({ a: BONE_INDEX[id], b: BONE_INDEX[id], wb: 0 });
const BLEND = 0.35;

/** Peso de um ponto ao longo de uma cadeia de ossos: rígido no meio de cada osso, meio a meio na junta. */
function chainWeight(chain: readonly BoneId[], p: V3): Weight {
  let best = { i: 0, t: 0, d: Infinity };
  for (let i = 0; i + 1 < chain.length; i++) {
    const a = rest(chain[i]);
    const b = rest(chain[i + 1]);
    const ab: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    const t = ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2;
    const c = Math.min(1, Math.max(0, t));
    const d = Math.hypot(p[0] - a[0] - ab[0] * c, p[1] - a[1] - ab[1] * c, p[2] - a[2] - ab[2] * c);
    if (d < best.d) best = { i, t, d };
  }
  const { i, t } = best;
  const main = BONE_INDEX[chain[i]];
  if (t < BLEND && i > 0) return { a: main, b: BONE_INDEX[chain[i - 1]], wb: 0.5 * (1 - Math.max(0, t) / BLEND) };
  if (t > 1 - BLEND) {
    const next = BONE_INDEX[chain[i + 1]];
    // além do último osso da cadeia a peça passa a ser rígida nele (crânio e focinho na cabeça, pata no carpo)
    const wb = i + 2 === chain.length ? Math.min(1, 0.5 + (0.5 * (t - 1)) / BLEND + 0.5 * Math.max(0, 1 - (1 - Math.min(1, t)) / BLEND) - 0.5) : 0.5 * (1 - (1 - Math.min(1, t)) / BLEND);
    return { a: main, b: next, wb: Math.min(1, Math.max(0, wb)) };
  }
  return { a: main, b: main, wb: 0 };
}

/* ------------------------------------------------------------------ construtor de tubos */

type Section = { c: V3; ra: number; rb: number };
type TubeOpts = { capStart?: boolean; capEnd?: boolean; lateral?: V3; closed?: boolean; color?: (p: V3) => V3; mirror?: boolean };

const sub = (a: V3, b: V3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): [number, number, number] => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function createBuilder() {
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const si: number[] = [];
  const sw: number[] = [];
  const idx: number[] = [];
  const vertex = (p: V3, c: V3, u: number, v: number, w: Weight) => {
    pos.push(p[0], p[1], p[2]);
    col.push(c[0], c[1], c[2]);
    uv.push(u, v);
    si.push(w.a, w.b, 0, 0);
    sw.push(1 - w.wb, w.wb, 0, 0);
    return pos.length / 3 - 1;
  };
  /** Tubo de seção elíptica por uma lista de seções; `K` lados. Faces para fora. */
  const tube = (sections: readonly Section[], K: number, weight: (p: V3) => Weight, o: TubeOpts = {}) => {
    const n = sections.length;
    const sx = o.mirror ? -1 : 1;
    const flip = !!o.mirror;
    const rings: number[][] = [];
    let along = 0;
    for (let i = 0; i < n; i++) {
      const prev = sections[o.closed ? (i - 1 + n) % n : Math.max(0, i - 1)].c;
      const next = sections[o.closed ? (i + 1) % n : Math.min(n - 1, i + 1)].c;
      const t = norm(sub(next, prev));
      const lat = o.lateral ?? [1, 0, 0];
      const k = lat[0] * t[0] + lat[1] * t[1] + lat[2] * t[2];
      let u = norm([lat[0] - t[0] * k, lat[1] - t[1] * k, lat[2] - t[2] * k]);
      if (Math.hypot(lat[0] - t[0] * k, lat[1] - t[1] * k, lat[2] - t[2] * k) < 1e-6) u = norm(cross(t, [0, 0, 1]));
      const v = cross(t, u);
      const s = sections[i];
      if (i > 0) along += Math.hypot(...sub(s.c, sections[i - 1].c));
      const row: number[] = [];
      for (let j = 0; j <= K; j++) {
        const a = (2 * Math.PI * ((j % K) + 0.5)) / K;
        const p: V3 = [
          (s.c[0] + u[0] * Math.cos(a) * s.ra + v[0] * Math.sin(a) * s.rb) * sx,
          // nada passa do chão (a sola da pata assenta em y = 0)
          Math.max(0, s.c[1] + u[1] * Math.cos(a) * s.ra + v[1] * Math.sin(a) * s.rb),
          s.c[2] + u[2] * Math.cos(a) * s.ra + v[2] * Math.sin(a) * s.rb,
        ];
        row.push(vertex(p, (o.color ?? coat)(p), (j / K) * 2, along / 0.12, weight(p)));
      }
      rings.push(row);
    }
    const tri = (a: number, b: number, c: number) => (flip ? idx.push(a, c, b) : idx.push(a, b, c));
    const last = o.closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const r0 = rings[i];
      const r1 = rings[(i + 1) % n];
      for (let j = 0; j < K; j++) {
        tri(r0[j], r0[j + 1], r1[j]);
        tri(r0[j + 1], r1[j + 1], r1[j]);
      }
    }
    const cap = (i: number, start: boolean) => {
      const c = sections[i].c;
      const p: V3 = [c[0] * sx, c[1], c[2]];
      const center = vertex(p, (o.color ?? coat)(p), 0.5, 0.5, weight(p));
      for (let j = 0; j < K; j++) {
        if (start) tri(center, rings[i][j + 1], rings[i][j]);
        else tri(center, rings[i][j], rings[i][j + 1]);
      }
    };
    if (o.capStart) cap(0, true);
    if (o.capEnd) cap(n - 1, false);
  };
  return { pos, col, uv, si, sw, idx, tube };
}

const S = (x: number, y: number, z: number, ra: number, rb: number): Section => ({ c: [x, y, z], ra, rb });
/** Seções de um toro: círculo de raio `R` em torno de `center`, no plano de normal `axis`. */
function ringPath(center: V3, axis: V3, R: number, ra: number, rb: number, n: number): Section[] {
  const a = norm(axis);
  const e1 = norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const e2 = cross(a, e1);
  return Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    return { c: [center[0] + (e1[0] * Math.cos(t) + e2[0] * Math.sin(t)) * R, center[1] + (e1[1] * Math.cos(t) + e2[1] * Math.sin(t)) * R, center[2] + (e1[2] * Math.cos(t) + e2[2] * Math.sin(t)) * R], ra, rb };
  });
}

const fixed = (c: V3) => () => c;
const IVORY: V3 = [0.75, 0.7, 0.58];
const PINK: V3 = [0.55, 0.2, 0.22];
const EYE: V3 = [0.22, 0.1, 0.02];
const NOSE: V3 = [0.012, 0.012, 0.014];
const LEATHER: V3 = [0.11, 0.05, 0.025];
const BRASS: V3 = [0.5, 0.36, 0.12];
const IRON: V3 = [0.16, 0.16, 0.17];

export function buildDogBody(T: typeof THREE): DogBody {
  const b = createBuilder();
  const spine: BoneId[] = ["hips", "spine1", "spine2", "chest", "neck1", "neck2", "head"];
  const wSpine = (p: V3) => chainWeight(spine, p);

  // --- tronco, pescoço e cabeça (da garupa à trufa)
  const torso: Section[] = [
    S(0, 0.49, -0.33, 0.02, 0.03),
    S(0, 0.485, -0.31, 0.06, 0.07),
    S(0, 0.47, -0.27, 0.085, 0.095),
    S(0, 0.465, -0.2, 0.09, 0.1),
    S(0, 0.46, -0.12, 0.082, 0.092),
    S(0, 0.455, -0.07, 0.085, 0.097),
    S(0, 0.45, -0.02, 0.09, 0.105),
    S(0, 0.445, 0.03, 0.095, 0.112),
    S(0, 0.44, 0.08, 0.1, 0.12),
    S(0, 0.437, 0.12, 0.103, 0.126),
    S(0, 0.435, 0.16, 0.105, 0.13),
    S(0, 0.437, 0.2, 0.103, 0.128),
    S(0, 0.44, 0.24, 0.1, 0.125),
    S(0, 0.47, 0.29, 0.085, 0.105),
    S(0, 0.5, 0.315, 0.076, 0.094),
    S(0, 0.53, 0.335, 0.07, 0.085),
    S(0, 0.565, 0.365, 0.064, 0.077),
    S(0, 0.6, 0.395, 0.06, 0.07),
    S(0, 0.63, 0.42, 0.058, 0.067),
    S(0, 0.652, 0.445, 0.058, 0.054),
    S(0, 0.658, 0.48, 0.062, 0.052),
    S(0, 0.66, 0.51, 0.057, 0.05),
    S(0, 0.657, 0.53, 0.046, 0.036),
    S(0, 0.655, 0.545, 0.039, 0.028),
    S(0, 0.653, 0.58, 0.033, 0.022),
    S(0, 0.65, 0.615, 0.029, 0.02),
    S(0, 0.648, 0.635, 0.024, 0.017),
    S(0, 0.647, 0.645, 0.016, 0.012),
  ];
  b.tube(torso, 24, wSpine, { capStart: true, capEnd: true, color: (p) => (p[2] > 0.632 ? NOSE : coat(p)) });

  // --- mandíbula, língua, dentes, olhos, orelhas
  const wJaw = () => rigid("jaw");
  const wHead = () => rigid("head");
  b.tube([S(0, 0.632, 0.495, 0.03, 0.012), S(0, 0.631, 0.54, 0.03, 0.012), S(0, 0.632, 0.585, 0.026, 0.011), S(0, 0.634, 0.625, 0.021, 0.009)], 12, wJaw, { capStart: true, capEnd: true });
  b.tube([S(0, 0.642, 0.53, 0.014, 0.004), S(0, 0.643, 0.575, 0.014, 0.004), S(0, 0.643, 0.61, 0.012, 0.0035), S(0, 0.642, 0.624, 0.007, 0.003)], 8, () => rigid("tongue"), { capStart: true, capEnd: true, color: fixed(PINK) });
  for (const mirror of [false, true]) {
    // dentes de baixo (o "sorriso de lado" os mostra) e os caninos de cima
    for (const [x, z, h] of [[0.006, 0.628, 0.006], [0.014, 0.622, 0.006], [0.02, 0.612, 0.009], [0.022, 0.595, 0.005], [0.023, 0.578, 0.005]] as const)
      b.tube([S(x, 0.641, z, 0.0028, 0.0028), S(x, 0.641 + h, z, 0.0006, 0.0006)], 6, wJaw, { capEnd: true, color: fixed(IVORY), lateral: [1, 0, 0], mirror });
    b.tube([S(0.021, 0.642, 0.618, 0.003, 0.003), S(0.021, 0.631, 0.619, 0.0006, 0.0006)], 6, wHead, { capEnd: true, color: fixed(IVORY), mirror });
    // olho (o brilho da córnea é outra malha, transparente)
    b.tube(
      [0, 1, 2, 3, 4].map((i) => {
        const a = (Math.PI * (i + 0.5)) / 5;
        return S(0.031 + 0.0115 * Math.cos(a) * 0.7, 0.672, 0.524 + 0.0115 * Math.cos(a) * 0.7, 0.0115 * Math.sin(a), 0.0115 * Math.sin(a));
      }),
      8,
      wHead,
      { capStart: true, capEnd: true, color: fixed(EYE), lateral: [0, 1, 0], mirror },
    );
    // orelha caída: uma aba com espessura
    b.tube([S(0.052, 0.692, 0.455, 0.006, 0.02), S(0.068, 0.665, 0.462, 0.007, 0.034), S(0.08, 0.625, 0.468, 0.006, 0.03), S(0.085, 0.598, 0.472, 0.004, 0.016)], 10, () => rigid(mirror ? "earR" : "earL"), { capStart: true, capEnd: true, mirror });
    // perna da frente
    const tagF = mirror ? "R" : "L";
    const front: BoneId[] = [`upperArm${tagF}`, `foreArm${tagF}`, `pawF${tagF}`];
    b.tube(
      [S(0.075, 0.47, 0.25, 0.04, 0.055), S(0.08, 0.42, 0.26, 0.042, 0.058), S(0.08, 0.36, 0.215, 0.038, 0.05), S(0.08, 0.3, 0.17, 0.033, 0.04), S(0.08, 0.24, 0.185, 0.028, 0.032), S(0.08, 0.17, 0.2, 0.025, 0.028), S(0.08, 0.1, 0.212, 0.023, 0.025), S(0.08, 0.06, 0.22, 0.024, 0.026), S(0.08, 0.03, 0.232, 0.029, 0.034), S(0.08, 0.008, 0.24, 0.03, 0.038), S(0.08, 0, 0.242, 0.026, 0.034)],
      14,
      (p) => chainWeight(front, [Math.abs(p[0]), p[1], p[2]]),
      { capStart: true, capEnd: true, mirror },
    );
    // perna de trás
    const hind: BoneId[] = [`thigh${tagF}`, `shin${tagF}`, `hock${tagF}`, `pawH${tagF}`];
    b.tube(
      [S(0.065, 0.5, -0.235, 0.04, 0.07), S(0.07, 0.46, -0.24, 0.046, 0.08), S(0.073, 0.38, -0.2, 0.044, 0.07), S(0.075, 0.3, -0.16, 0.036, 0.05), S(0.075, 0.24, -0.2, 0.029, 0.036), S(0.075, 0.19, -0.255, 0.024, 0.028), S(0.075, 0.15, -0.3, 0.021, 0.024), S(0.075, 0.09, -0.285, 0.02, 0.022), S(0.075, 0.03, -0.27, 0.023, 0.026), S(0.075, 0.008, -0.258, 0.029, 0.036), S(0.075, 0, -0.256, 0.025, 0.032)],
      14,
      (p) => chainWeight(hind, [Math.abs(p[0]), p[1], p[2]]),
      { capStart: true, capEnd: true, mirror },
    );
  }

  // --- rabo
  const tail: BoneId[] = ["tail1", "tail2", "tail3", "tail4"];
  b.tube([S(0, 0.5, -0.3, 0.026, 0.028), S(0, 0.465, -0.335, 0.024, 0.026), S(0, 0.43, -0.37, 0.022, 0.024), S(0, 0.385, -0.395, 0.02, 0.022), S(0, 0.34, -0.42, 0.018, 0.02), S(0, 0.295, -0.43, 0.016, 0.017), S(0, 0.25, -0.44, 0.013, 0.014), S(0, 0.215, -0.447, 0.007, 0.008)], 10, (p) => chainWeight(tail, p), { capEnd: true });
  const symmetric = b.pos.length / 3;

  // --- coleira, plaqueta
  const wNeck = () => rigid("neck1");
  const neckAxis = norm(sub(rest("neck2"), rest("neck1")));
  const collarAt: V3 = [0, 0.555, 0.355];
  b.tube(ringPath(collarAt, neckAxis, 0.073, 0.011, 0.004, 24), 6, wNeck, { closed: true, lateral: neckAxis, color: fixed(LEATHER) });
  // ponto de baixo e da frente da coleira, onde pendem a plaqueta e o mosquetão
  const low: V3 = [0, collarAt[1] - 0.073 * neckAxis[2] - 0.004, collarAt[2] + 0.073 * neckAxis[1]];
  b.tube([S(0.006, low[1] - 0.02, low[2] + 0.004, 0.013, 0.013), S(0.006, low[1] - 0.02, low[2] + 0.0062, 0.013, 0.013)], 12, wNeck, { capStart: true, capEnd: true, lateral: [1, 0, 0], color: fixed(BRASS) });

  // --- mosquetão e chave mestra (no fim do índice)
  const keyStart = b.idx.length;
  const kx = -0.012;
  b.tube(ringPath([kx, low[1] - 0.012, low[2] + 0.003], [1, 0, 0], 0.011, 0.0018, 0.0018, 12), 5, wNeck, { closed: true, lateral: [1, 0, 0], color: fixed(BRASS) });
  b.tube(ringPath([kx, low[1] - 0.032, low[2] + 0.003], [1, 0, 0], 0.009, 0.002, 0.002, 10), 5, wNeck, { closed: true, lateral: [1, 0, 0], color: fixed(IRON) });
  b.tube([S(kx, low[1] - 0.041, low[2] + 0.003, 0.0024, 0.0024), S(kx, low[1] - 0.085, low[2] + 0.003, 0.0024, 0.0024)], 6, wNeck, { capEnd: true, lateral: [1, 0, 0], color: fixed(IRON) });
  b.tube([S(kx, low[1] - 0.074, low[2] + 0.0055, 0.0012, 0.005), S(kx, low[1] - 0.084, low[2] + 0.0055, 0.0012, 0.005)], 4, wNeck, { capStart: true, capEnd: true, lateral: [1, 0, 0], color: fixed(IRON) });

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(b.pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(b.col, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(b.uv, 2));
  g.setAttribute("skinIndex", new T.Uint16BufferAttribute(b.si, 4));
  g.setAttribute("skinWeight", new T.Float32BufferAttribute(b.sw, 4));
  g.setIndex(b.idx);
  g.computeVertexNormals();
  return { geometry: g, triangles: b.idx.length / 3, symmetric, keyRange: { start: keyStart, count: b.idx.length - keyStart } };
}

/** Ossos planos (todos filhos do osso raiz), na posição de repouso; `applyFrame` os move. */
export function buildSkeleton(T: typeof THREE): { bones: THREE.Bone[]; skeleton: THREE.Skeleton; root: THREE.Bone } {
  const bones = BONES.map((def, i) => {
    const bone = new T.Bone();
    bone.name = def.id;
    if (i > 0) bone.position.set(def.head[0], def.head[1], def.head[2]);
    return bone;
  });
  for (let i = 1; i < bones.length; i++) bones[0].add(bones[i]);
  bones[0].updateMatrixWorld(true);
  return { bones, skeleton: new T.Skeleton(bones), root: bones[0] };
}

export function applyFrame(bones: readonly THREE.Bone[], frame: DogFrame): void {
  for (let i = 1; i < bones.length; i++) {
    bones[i].position.set(frame.world[i * 3], frame.world[i * 3 + 1], frame.world[i * 3 + 2]);
    bones[i].quaternion.set(frame.rot[i * 4], frame.rot[i * 4 + 1], frame.rot[i * 4 + 2], frame.rot[i * 4 + 3]);
  }
}
