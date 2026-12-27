import type * as THREE from "three";
import { decodeHand, encodeHand, specKey, type BakedHand } from "./handBake";
import { BAKED_HANDS } from "./handMesh.data";
import { sculptHand, type Blob, type Digit, type HandSpec, type Ridge, type Seg } from "./handSculpt";
import { v3, type Vec3 } from "./sculpt";
import { skinDetail, type HandFrame } from "./skinDetail";

/**
 * Da hierarquia de ossos da mão para a escultura (F4): lê a pose de ligação (dedos dobrados na pegada, polegar no
 * botão) no espaço do osso da mão, monta dedos, palma, tenar, hipotenar, tendões e pulso, e devolve a geometria
 * com pesos prontos e os trechos de cada classe (palma, dedos, polegar).
 */

export const CLS_PALM = 0;
export const CLS_FINGER = 1;
export const CLS_THUMB = 2;

export type SculptResult = {
  geometry: THREE.BufferGeometry;
  skin: { index: Uint16Array; weight: Float32Array };
  classes: Map<number, { start: number; count: number }>;
  triangles: number;
};

type FingerSize = { r0: number; r1: number; l: readonly number[] };

/** Aresta da célula da escultura (m): o contorno; o vinco, a unha e o poro vêm do campo e do shader. */
export const HAND_CELL = 0.0011;
/** Orçamento da mão depois da simplificação (a manga e a lanterna à parte). */
export const HAND_TRIANGLES = 20000;

/** Esculpe ao vivo mesmo com dado assado (o `pnpm game:hands` liga isto para gerar o arquivo). */
export const bakeMode = { live: false, out: {} as Record<string, BakedHand>, specs: {} as Record<string, HandSpec> };

function toGeometry(T: typeof THREE, spec: HandSpec, name: string, frame: HandFrame): SculptResult {
  const key = specKey(spec);
  if (bakeMode.live) bakeMode.specs[name] = spec;
  const baked = BAKED_HANDS[name];
  let s;
  if (!bakeMode.live && baked?.key === key) s = decodeHand(baked);
  else {
    if (!bakeMode.live) console.warn(`[mãos] "${name}" sem assar (chave ${key}): esculpindo ao vivo; rode pnpm game:hands`);
    s = sculptHand(spec);
    bakeMode.out[name] = encodeHand(key, s);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(s.positions, 3));
  g.setAttribute("normal", new T.BufferAttribute(s.normals, 3));
  g.setAttribute("uv", new T.BufferAttribute(new Float32Array((s.positions.length / 3) * 2), 2));
  g.setAttribute("color", new T.BufferAttribute(s.colors, 3));
  g.setAttribute("aSkin", new T.BufferAttribute(s.skin, 2));
  g.setAttribute("aNail", new T.BufferAttribute(s.nail, 2));
  g.setIndex(new T.BufferAttribute(s.indices, 1));
  // detalhe fino (M4): rugas das juntas, vincos, linhas da palma e veias, desenhados pelo shader da pele
  const d = skinDetail(s.positions, s.normals, spec.digits, frame);
  g.setAttribute("aJoint", new T.BufferAttribute(d.joint, 4));
  g.setAttribute("aPalm", new T.BufferAttribute(d.palm, 4));
  return { geometry: g, skin: { index: s.skinIndex, weight: s.skinWeight }, classes: s.classes, triangles: s.indices.length / 3 };
}

/**
 * Matriz de um osso no espaço de `root`, pelas matrizes locais (não pelas do mundo: assim o resultado não depende de
 * onde a câmera está e a chave da mão assada bate igual no teste e no jogo).
 */
function boneFrame(T: typeof THREE, root: THREE.Object3D, b: THREE.Object3D) {
  const m = new T.Matrix4();
  for (let o: THREE.Object3D | null = b; o && o !== root; o = o.parent) {
    o.updateMatrix();
    m.premultiply(o.matrix);
  }
  const e = m.elements;
  return { o: [e[12], e[13], e[14]] as Vec3, x: v3.norm([e[0], e[1], e[2]]), y: v3.norm([e[4], e[5], e[6]]), z: v3.norm([e[8], e[9], e[10]]) };
}

function bounds(points: Vec3[], pad: number): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k] - pad);
      max[k] = Math.max(max[k], p[k] + pad);
    }
  return { min, max };
}

export type RightRig = {
  /** Osso raiz da mão (o espaço da malha). */
  handR: THREE.Bone;
  /** Osso do pulso (o eixo z dele aponta para o cotovelo); pode ser a própria raiz. */
  wrist: THREE.Bone;
  /** Eixo local da falange ao longo do dedo e fator do comprimento (a esquerda vai em −z, a 86 %). */
  along?: { axis: "x" | "-z"; scale: number };
  /** Dorso de cada falange do polegar (sem isso: para fora do tubo da lanterna). */
  thumbDorsal?: [Vec3, Vec3];
  fingers: THREE.Bone[][];
  fingerSizes: readonly FingerSize[];
  thumb: { cmc: THREE.Vector3; base: THREE.Vector3; mid: THREE.Vector3; tip: THREE.Vector3; button: number; prox: THREE.Bone; dist: THREE.Bone; meta?: THREE.Bone };
  index: (b: THREE.Bone) => number;
  /** Referencial da mão no grip (origem no pulso; polegar, dedos, palma). */
  hand: { o: Vec3; x: Vec3; y: Vec3; z: Vec3 };
  /** Raio (eixo z do grip) abaixo do qual a pele não entra (sem tubo: sem corte). */
  carve?: number;
  /** Triângulos depois da simplificação (padrão: `HAND_TRIANGLES`). */
  triangles?: number;
};

/** Mão direita na lanterna. */
export function sculptRight(T: typeof THREE, r: RightRig): SculptResult {
  return sculptRig(T, r, "direita");
}

/** Qualquer mão a partir dos ossos na pose de ligação (a direita na lanterna, a esquerda solta). */
export function sculptRig(T: typeof THREE, r: RightRig, name: string): SculptResult {
  r.handR.updateWorldMatrix(true, true);
  const fr = (b: THREE.Object3D) => boneFrame(T, r.handR, b);
  const id = r.index;
  const parent = new Map<number, number>();
  const link = (child: THREE.Bone, par: THREE.Bone) => parent.set(id(child), id(par));

  const digits: Digit[] = r.fingers.map((bones, fi) => {
    const f = r.fingerSizes[fi];
    const rad = (k: number) => (f.r0 + ((f.r1 - f.r0) * k) / 3) * 1.16;
    bones.forEach((b, i) => link(b, i === 0 ? r.handR : bones[i - 1]));
    const segs: Seg[] = f.l.map((l, i) => {
      const a = fr(bones[i]);
      const dir = r.along?.axis === "-z" ? v3.scale(a.z, -1) : a.x;
      const b = i < f.l.length - 1 ? fr(bones[i + 1]).o : v3.add(a.o, v3.scale(dir, l * (r.along?.scale ?? 1)));
      return { a: a.o, b, ra: rad(i), rb: rad(i + 1), dorsal: a.y, bone: id(bones[i]) };
    });
    return { segs, cls: CLS_FINGER, nail: 1, knuckle: 1 };
  });

  const tb = r.thumb.base.toArray() as Vec3;
  const tm = r.thumb.mid.toArray() as Vec3;
  const tt = r.thumb.tip.toArray() as Vec3;
  const radial = (p: Vec3): Vec3 => v3.norm([p[0], p[1], 0]);
  link(r.thumb.prox, r.thumb.meta ?? r.handR);
  if (r.thumb.meta) link(r.thumb.meta, r.handR);
  link(r.thumb.dist, r.thumb.prox);
  const thumbDorsal = r.thumbDorsal ?? [radial(v3.lerp(tb, tm, 0.5)), [Math.cos(r.thumb.button), Math.sin(r.thumb.button), 0]];
  digits.push({
    segs: [
      { a: tb, b: tm, ra: 0.0108, rb: 0.0098, dorsal: thumbDorsal[0], bone: id(r.thumb.prox) },
      { a: tm, b: tt, ra: 0.0098, rb: 0.0088, dorsal: thumbDorsal[1], bone: id(r.thumb.dist) },
    ],
    cls: CLS_THUMB,
    nail: 1,
    knuckle: 0.85,
  });

  // palma no referencial da mão (X polegar, Y dedos, Z palma): proporções de uma mão de verdade
  const H = r.hand;
  const hp = (x: number, y: number, z: number): Vec3 => v3.add(H.o, v3.add(v3.scale(H.x, x), v3.add(v3.scale(H.y, y), v3.scale(H.z, z))));
  const K = digits.slice(0, 4).map((d) => d.segs[0].a);
  const W = H.o;
  const fore = fr(r.wrist).z;
  if (r.wrist !== r.handR) link(r.wrist, r.handR);
  const back = v3.scale(H.z, -1);
  const hand = id(r.handR);
  const cmc = r.thumb.cmc.toArray() as Vec3;
  // metacarpos: do carpo (estreito, perto do pulso) a cada nó; mais grossos no indicador e no médio
  const carpal = [0.011, 0.0035, -0.0045, -0.0125].map((x) => hp(x, 0.016, -0.002));
  const palmSegs: Seg[] = K.map((k, i) => ({ a: carpal[i], b: k, ra: 0.0098, rb: [0.0108, 0.0111, 0.0104, 0.0094][i], dorsal: back, bone: hand }));
  palmSegs.push({ a: cmc, b: tb, ra: 0.0112, rb: 0.0098, dorsal: v3.ortho(back, v3.norm(v3.sub(tb, cmc))), bone: id(r.thumb.meta ?? r.thumb.prox) });
  const forearm: Seg = { a: hp(0, 0.004, -0.001), b: v3.add(W, v3.scale(fore, 0.05)), ra: 0.0255, rb: 0.0275, dorsal: v3.ortho(back, fore), bone: id(r.wrist) };
  const thenarAxis = v3.norm(v3.sub(tb, cmc));
  const thenarUp = v3.ortho(back, thenarAxis);
  const blobs: Blob[] = [
    // massa da palma entre os metacarpos (achatada, com o dorso levemente abaulado)
    { c: hp(0.001, 0.047, 0.0015), ex: H.x, ey: H.y, ez: H.z, r: [0.037, 0.04, 0.0158], bone: hand, cls: CLS_PALM },
    // tenar: a base carnuda do polegar, na palma
    { c: v3.add(v3.lerp(cmc, tb, 0.45), v3.scale(H.z, 0.004)), ex: thenarAxis, ey: thenarUp, ez: v3.cross(thenarAxis, thenarUp), r: [0.027, 0.011, 0.013], bone: id(r.thumb.prox), cls: CLS_THUMB },
    // comissura (primeiro interósseo): fecha o vão entre o polegar e o indicador, encostada no tubo
    { c: v3.lerp(tb, K[0], 0.5), ex: v3.norm(v3.sub(K[0], tb)), ey: back, ez: v3.cross(v3.norm(v3.sub(K[0], tb)), back), r: [Math.max(0.012, v3.len(v3.sub(K[0], tb)) * 0.55), 0.0085, 0.011], bone: hand, cls: CLS_PALM },
    // hipotenar: a borda do mindinho
    { c: hp(-0.024, 0.036, 0.005), ex: H.x, ey: H.y, ez: H.z, r: [0.0145, 0.032, 0.0135], bone: hand, cls: CLS_PALM },
    // carpo: o pulso largo e chato
    { c: hp(0, 0.012, 0.001), ex: H.x, ey: H.y, ez: H.z, r: [0.029, 0.017, 0.017], bone: hand, cls: CLS_PALM },
  ];
  // tendões extensores no dorso, do pulso a cada nó
  const ridges: Ridge[] = K.map((k, i) => ({ a: v3.add(v3.lerp(carpal[i], k, 0.25), v3.scale(back, 0.0072)), b: v3.add(k, v3.scale(back, 0.0068)), r: 0.0016, bone: hand, cls: CLS_PALM }));

  const points: Vec3[] = [W, forearm.b, tb, tm, tt, cmc];
  for (const d of digits) for (const s of d.segs) points.push(s.a, s.b);
  // folga maior que o raio do pulso: a caixa não pode cortar o antebraço (borda rasgada dentro da manga)
  const box = bounds(points, 0.032);
  const spec: HandSpec = {
    digits,
    blobs,
    ridges,
    limbs: [...palmSegs, forearm],
    back,
    carve: r.carve === undefined ? undefined : { x: 0, y: 0, r: r.carve },
    parent: (b) => parent.get(b) ?? -1,
    min: box.min,
    max: box.max,
    cell: HAND_CELL,
    triangles: r.triangles ?? HAND_TRIANGLES,
    seed: 11,
  };
  return toGeometry(T, spec, name, { o: H.o, x: H.x, y: H.y, z: H.z, back });
}
