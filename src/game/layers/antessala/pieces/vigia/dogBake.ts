import type { DogMesh, SculptedDog } from "./sculptDog";

/**
 * Corpo do Vigia assado (F4): esculpir leva segundos; `pnpm game:dog` esculpe e grava `dogMesh.data.ts` (dados
 * gerados pelo nosso código, como a luz assada). Mudou a escultura (`sculptDog.ts`)? Suba `DOG_SCULPT_VERSION`:
 * com a versão errada o jogo esculpe ao vivo (lento, com aviso) até assar de novo.
 */
export const DOG_SCULPT_VERSION = 17;

type Chunk = { vertices: number; indices: number; data: string };
export type BakedDog = { version: number; eyes: [number, number, number][]; body: Chunk; shell: Chunk };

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
const i8 = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 0xff;
const fromI8 = (b: number) => ((b << 24) >> 24) / 127;

/** 12 B posição, 3 normal, 3 cor, 4 pelo, 3 pesos por vértice; 2 B por índice. */
function encodeMesh(d: DogMesh): Chunk {
  const n = d.positions.length / 3;
  const m = d.indices.length;
  const bytes = new Uint8Array(n * 25 + m * 2);
  bytes.set(new Uint8Array(new Float32Array(d.positions).buffer), 0);
  let o = n * 12;
  for (let i = 0; i < n * 3; i++) bytes[o++] = i8(d.normals[i]);
  for (let i = 0; i < n * 3; i++) bytes[o++] = Math.round(Math.max(0, Math.min(1, d.colors[i])) ** (1 / 2.2) * 255);
  for (let i = 0; i < n; i++) {
    bytes[o++] = i8(d.fur[i * 4]);
    bytes[o++] = i8(d.fur[i * 4 + 1]);
    bytes[o++] = i8(d.fur[i * 4 + 2]);
    bytes[o++] = Math.round(Math.max(0, Math.min(1, d.fur[i * 4 + 3])) * 255);
  }
  for (let i = 0; i < n; i++) {
    bytes[o++] = d.skinIndex[i * 4];
    bytes[o++] = d.skinIndex[i * 4 + 1];
    bytes[o++] = Math.round(d.skinWeight[i * 4 + 1] * 255);
  }
  for (let i = 0; i < m; i++) {
    bytes[o++] = d.indices[i] & 0xff;
    bytes[o++] = d.indices[i] >> 8;
  }
  return { vertices: n, indices: m, data: toBase64(bytes) };
}

export function encodeDog(d: SculptedDog): BakedDog {
  return { version: DOG_SCULPT_VERSION, eyes: d.eyes.map((e) => [...e] as [number, number, number]), body: encodeMesh(d), shell: encodeMesh(d.shell) };
}

function decodeMesh(b: Chunk): DogMesh {
  const bytes = fromBase64(b.data);
  const n = b.vertices;
  const m = b.indices;
  const positions = new Float32Array(bytes.slice(0, n * 12).buffer);
  let o = n * 12;
  const normals = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) normals[i] = fromI8(bytes[o++]);
  // de volta ao comprimento 1 (a quantização em int8 tira um pouco)
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
    normals[i * 3] /= l;
    normals[i * 3 + 1] /= l;
    normals[i * 3 + 2] /= l;
  }
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) colors[i] = (bytes[o++] / 255) ** 2.2;
  const fur = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    fur[i * 4] = fromI8(bytes[o++]);
    fur[i * 4 + 1] = fromI8(bytes[o++]);
    fur[i * 4 + 2] = fromI8(bytes[o++]);
    fur[i * 4 + 3] = bytes[o++] / 255;
  }
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    skinIndex[i * 4] = bytes[o++];
    skinIndex[i * 4 + 1] = bytes[o++];
    const wb = bytes[o++] / 255;
    skinWeight[i * 4] = 1 - wb;
    skinWeight[i * 4 + 1] = wb;
  }
  const indices = new Uint32Array(m);
  for (let i = 0; i < m; i++) indices[i] = bytes[o++] | (bytes[o++] << 8);
  return { positions, normals, colors, fur, skinIndex, skinWeight, indices };
}

export function decodeDog(b: BakedDog): SculptedDog {
  return { eyes: [b.eyes[0], b.eyes[1]] as SculptedDog["eyes"], ...decodeMesh(b.body), shell: decodeMesh(b.shell) };
}
