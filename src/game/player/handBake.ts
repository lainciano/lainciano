import type { HandSpec, SculptedHand } from "./handSculpt";

/**
 * Mão assada (F4): esculpir a mão leva segundos (milhões de amostras do campo), então ela é esculpida uma vez por
 * `pnpm game:hands` e gravada em `handMesh.data.ts` como dados gerados pelo nosso código (como a luz assada das
 * salas). A chave é um resumo de tudo o que entra na escultura: se a pose, os tamanhos ou o escultor mudarem, a
 * chave não bate e a mão é esculpida ao vivo (lenta, com aviso no console) até assar de novo.
 * Formato: posições em float32; normais e coordenada da unha em int8; cor (gama 2,2), unha/cavidade e pesos em uint8; índices em uint16.
 */

/** Sobe quando o escultor muda de um jeito que a chave não vê (detalhe do campo, cor, simplificação). */
export const SCULPT_VERSION = 15;

export type BakedHand = { key: string; vertices: number; indices: number; classes: [number, number, number][]; data: string };

export function specKey(spec: HandSpec): string {
  const bones = new Set<number>();
  const nums: number[] = [SCULPT_VERSION, spec.cell, spec.triangles, spec.seed];
  const push = (...v: (readonly number[] | number)[]) => {
    for (const x of v) {
      if (typeof x === "number") nums.push(x);
      else nums.push(...x);
    }
  };
  for (const d of spec.digits) {
    push(d.cls, d.nail, d.knuckle);
    for (const s of d.segs) {
      push(s.a, s.b, s.ra, s.rb, s.dorsal, s.bone);
      bones.add(s.bone);
    }
  }
  for (const b of spec.blobs) {
    push(b.c, b.ex, b.ey, b.ez, b.r, b.bone, b.cls);
    bones.add(b.bone);
  }
  for (const r of spec.ridges) push(r.a, r.b, r.r, r.bone, r.cls);
  for (const s of spec.limbs) {
    push(s.a, s.b, s.ra, s.rb, s.dorsal, s.bone);
    bones.add(s.bone);
  }
  push(spec.back, spec.min, spec.max);
  if (spec.carve) push(spec.carve.x, spec.carve.y, spec.carve.r);
  for (const b of [...bones].sort((x, y) => x - y)) push(b, spec.parent(b));
  // FNV-1a sobre os números arredondados a 10 µm (o ruído de ponto flutuante fica bem abaixo)
  let h = 0x811c9dc5;
  const text = nums.map((n) => Math.round(n * 1e5)).join(",");
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${SCULPT_VERSION}-${(h >>> 0).toString(16)}-${nums.length}`;
}

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (text: string) => {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

export function encodeHand(key: string, h: SculptedHand): BakedHand {
  const n = h.positions.length / 3;
  const m = h.indices.length;
  const bytes = new Uint8Array(n * 25 + m * 2);
  let o = 0;
  new Uint8Array(new Float32Array(h.positions).buffer).forEach((b) => (bytes[o++] = b));
  for (let i = 0; i < n * 3; i++) bytes[o++] = Math.round(Math.max(-1, Math.min(1, h.normals[i])) * 127) & 0xff;
  for (let i = 0; i < n * 3; i++) bytes[o++] = Math.round(Math.max(0, Math.min(1, h.colors[i])) ** (1 / 2.2) * 255);
  for (let i = 0; i < n * 2; i++) bytes[o++] = Math.round(Math.max(0, Math.min(1, h.skin[i])) * 255);
  for (let i = 0; i < n; i++) {
    bytes[o++] = h.skinIndex[i * 4];
    bytes[o++] = h.skinIndex[i * 4 + 1];
    bytes[o++] = Math.round(h.skinWeight[i * 4 + 1] * 255);
  }
  // unha: int8 (passo 1/80), −128 = fora da unha
  for (let i = 0; i < n * 2; i++) bytes[o++] = (h.nail[i] <= -9 ? -128 : Math.round(Math.max(-1.58, Math.min(1.58, h.nail[i])) * 80)) & 0xff;
  for (let i = 0; i < m; i++) {
    bytes[o++] = h.indices[i] & 0xff;
    bytes[o++] = h.indices[i] >> 8;
  }
  return { key, vertices: n, indices: m, classes: [...h.classes].map(([c, r]) => [c, r.start, r.count]), data: toBase64(bytes) };
}

export function decodeHand(b: BakedHand): SculptedHand {
  const bytes = fromBase64(b.data);
  const n = b.vertices;
  const m = b.indices;
  let o = 0;
  const positions = new Float32Array(bytes.slice(0, n * 12).buffer);
  o = n * 12;
  const normals = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) normals[i] = ((bytes[o++] << 24) >> 24) / 127;
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
    normals[i * 3] /= l;
    normals[i * 3 + 1] /= l;
    normals[i * 3 + 2] /= l;
  }
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) colors[i] = (bytes[o++] / 255) ** 2.2;
  const skin = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) skin[i] = bytes[o++] / 255;
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    skinIndex[i * 4] = bytes[o++];
    skinIndex[i * 4 + 1] = bytes[o++];
    const wb = bytes[o++] / 255;
    skinWeight[i * 4] = 1 - wb;
    skinWeight[i * 4 + 1] = wb;
  }
  const nail = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) {
    const b8 = (bytes[o++] << 24) >> 24;
    nail[i] = b8 === -128 ? -9 : b8 / 80;
  }
  const indices = new Uint32Array(m);
  for (let i = 0; i < m; i++) indices[i] = bytes[o++] | (bytes[o++] << 8);
  return { positions, normals, colors, skin, skinIndex, skinWeight, nail, indices, classes: new Map(b.classes.map(([c, start, count]) => [c, { start, count }])) };
}
