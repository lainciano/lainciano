import type * as THREE from "three";
import type { DogFrame } from "./animator";
import { decodeDog, DOG_SCULPT_VERSION, encodeDog, type BakedDog } from "./dogBake";
import { BAKED_DOG } from "./dogMesh.data";
import { sculptDog, type SculptedDog } from "./sculptDog";
import { BONE_INDEX, BONES, type BoneId, type V3 } from "./skeleton";

/** O `pnpm game:dog` lê o último assado daqui. */
export const dogBake: { last: BakedDog | null } = { last: null };
function liveSculpt(): SculptedDog {
  if (typeof window !== "undefined") console.warn(`[vigia] corpo sem assar (versão ${DOG_SCULPT_VERSION}): esculpindo ao vivo; rode pnpm game:dog`);
  const d = sculptDog();
  dogBake.last = encodeDog(d);
  return d;
}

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
  /** Centro dos olhos (esquerdo, direito) na pose de repouso: a córnea vai aí. */
  eyes: [V3, V3];
  /** As cascas de pelo: a malha leve repetida `FUR_SHELLS` vezes, cada cópia com o seu `aShell` (0..1). */
  shell: THREE.BufferGeometry;
};

/** Quantas cascas de pelo (cada uma é a malha leve inteira). */
export const FUR_SHELLS = 12;

function shellGeometry(T: typeof THREE, m: SculptedDog["shell"]): THREE.BufferGeometry {
  const n = m.positions.length / 3;
  const L = FUR_SHELLS;
  const pos = new Float32Array(n * 3 * L);
  const nor = new Float32Array(n * 3 * L);
  const col = new Float32Array(n * 3 * L);
  const fur = new Float32Array(n * 4 * L);
  const si = new Uint16Array(n * 4 * L);
  const sw = new Float32Array(n * 4 * L);
  const layer = new Float32Array(n * L);
  const idx = new Uint32Array(m.indices.length * L);
  for (let k = 0; k < L; k++) {
    pos.set(m.positions, k * n * 3);
    nor.set(m.normals, k * n * 3);
    col.set(m.colors, k * n * 3);
    fur.set(m.fur, k * n * 4);
    si.set(m.skinIndex, k * n * 4);
    sw.set(m.skinWeight, k * n * 4);
    layer.fill((k + 1) / L, k * n, (k + 1) * n);
    for (let i = 0; i < m.indices.length; i++) idx[k * m.indices.length + i] = m.indices[i] + k * n;
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.BufferAttribute(nor, 3));
  g.setAttribute("color", new T.BufferAttribute(col, 3));
  g.setAttribute("aFur", new T.BufferAttribute(fur, 4));
  g.setAttribute("skinIndex", new T.BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new T.BufferAttribute(sw, 4));
  g.setAttribute("aShell", new T.BufferAttribute(layer, 1));
  g.setIndex(new T.BufferAttribute(idx, 1));
  return g;
}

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
const EYE: V3 = [0.22, 0.1, 0.02];
const LEATHER: V3 = [0.11, 0.05, 0.025];
const BRASS: V3 = [0.5, 0.36, 0.12];
const IRON: V3 = [0.16, 0.16, 0.17];

export function buildDogBody(T: typeof THREE): DogBody {
  const b = createBuilder();

  // --- o corpo inteiro (tronco, pernas, cabeça, focinho, mandíbula, orelhas, rabo): a escultura contínua (F4),
  // assada em `dogMesh.data.ts`; sem o assado (ou com versão velha) esculpe ao vivo
  const sculpted = BAKED_DOG && BAKED_DOG.version === DOG_SCULPT_VERSION ? decodeDog(BAKED_DOG) : liveSculpt();
  const nSculpt = sculpted.positions.length / 3;
  for (let v = 0; v < nSculpt; v++) {
    b.pos.push(sculpted.positions[v * 3], sculpted.positions[v * 3 + 1], sculpted.positions[v * 3 + 2]);
    b.col.push(sculpted.colors[v * 3], sculpted.colors[v * 3 + 1], sculpted.colors[v * 3 + 2]);
    b.uv.push(0, 0);
    b.si.push(sculpted.skinIndex[v * 4], sculpted.skinIndex[v * 4 + 1], 0, 0);
    b.sw.push(sculpted.skinWeight[v * 4], sculpted.skinWeight[v * 4 + 1], 0, 0);
  }
  for (const i of sculpted.indices) b.idx.push(i);

  // --- mandíbula, língua, dentes, olhos, orelhas
  const wHead = () => rigid("head");
  // a língua saiu com os dentes (F4): a boca esculpida fica fechada
  for (const mirror of [false, true]) {
    // os dentes saíram (F4): espetavam do focinho esculpido; a boca fica fechada
    // olho (o brilho da córnea é outra malha, transparente)
    b.tube(
      [0, 1, 2, 3, 4].map((i) => {
        const a = (Math.PI * (i + 0.5)) / 5;
        // assentado na órbita esculpida (o espelho cuida do lado direito)
        const e = sculpted.eyes[0];
        return S(e[0] + 0.0115 * Math.cos(a) * 0.7, e[1], e[2] + 0.0115 * Math.cos(a) * 0.7, 0.0115 * Math.sin(a), 0.0115 * Math.sin(a));
      }),
      8,
      wHead,
      { capStart: true, capEnd: true, color: fixed(EYE), lateral: [0, 1, 0], mirror },
    );
  }

  const symmetric = nSculpt;

  // --- coleira, plaqueta
  const wNeck = () => rigid("neck1");
  const neckAxis = norm(sub(rest("neck2"), rest("neck1")));
  const collarAt: V3 = [0, 0.555, 0.355];
  // por cima do pelo (as cascas sobem ~6 mm): o pescoço esculpido é oval, mais estreito dos lados
  const COLLAR_R = 0.089;
  const collarPath = ringPath(collarAt, neckAxis, COLLAR_R, 0.011, 0.0045, 32).map((sec) => ({ ...sec, c: [sec.c[0] * 0.87, sec.c[1], sec.c[2]] as V3 }));
  b.tube(collarPath, 6, wNeck, { closed: true, lateral: neckAxis, color: fixed(LEATHER) });
  // ponto de baixo e da frente da coleira, onde pendem a plaqueta e o mosquetão
  const low: V3 = [0, collarAt[1] - COLLAR_R * neckAxis[2] - 0.004, collarAt[2] + COLLAR_R * neckAxis[1]];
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
  // a escultura traz as normais do campo (lisas, com as mechas); as peças pequenas ficam com as calculadas
  const normal = g.getAttribute("normal");
  for (let v = 0; v < nSculpt; v++) normal.setXYZ(v, sculpted.normals[v * 3], sculpted.normals[v * 3 + 1], sculpted.normals[v * 3 + 2]);
  const fur = new Float32Array((b.pos.length / 3) * 4);
  fur.set(sculpted.fur);
  g.setAttribute("aFur", new T.Float32BufferAttribute(fur, 4));
  return { geometry: g, triangles: b.idx.length / 3, symmetric, keyRange: { start: keyStart, count: b.idx.length - keyStart }, eyes: sculpted.eyes, shell: shellGeometry(T, sculpted.shell) };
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
