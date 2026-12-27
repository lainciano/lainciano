import type { Island, V3 } from "./atlas";

/**
 * Arquivo do lightmap da casca (`public/game/<camada>/sala.lightmap.bin`, gzip por fora; spec do transplante A2 e
 * §3.2). Um atlas por sala com os planos de luz: grupo A e B em RGBM (o mesmo código do `.light.bin`) e os quatro
 * secundários num RGBA de 1 byte (curva de raiz). Little-endian:
 *   magia u32 · versão u16 · sala (u16 + UTF-8) · largura u16 · altura u16 · densidade f32 (texels por metro) ·
 *   u8 ilhas; por ilha: nome, x u16, y u16, w u16, h u16, origem/u/v/normal (12 × f32) ·
 *   u8 planos; por plano: nome, tipo u8 (0 RGBM, 1 secundários) · depois os dados de cada plano, canal a canal
 *   (largura × altura bytes por canal), passados pelo preditor MED (LOCO-I) para o gzip comprimir o que é liso.
 * Puro.
 */

export const LIGHTMAP_MAGIC = 0x50414d4c; // "LMAP"
export const LIGHTMAP_VERSION = 1;

export type LightmapPlane = { name: string; kind: "rgbm" | "sec"; /** largura × altura × 4, intercalado (linha 0 = v 0). */ data: Uint8Array };
export type LightmapFile = { room: string; width: number; height: number; density: number; islands: Island[]; planes: LightmapPlane[] };
export type LightmapRead = { ok: true; file: LightmapFile } | { ok: false; reason: "curto" | "magia" | "versao" | "corrompido" };

const med = (a: number, b: number, c: number) => (c >= Math.max(a, b) ? Math.min(a, b) : c <= Math.min(a, b) ? Math.max(a, b) : a + b - c);

/** Previsão de um texel pelos vizinhos já vistos (esquerda, cima, diagonal); na borda, o vizinho que houver. */
function predict(get: (x: number, y: number) => number, x: number, y: number): number {
  if (x === 0 && y === 0) return 0;
  if (y === 0) return get(x - 1, 0);
  if (x === 0) return get(0, y - 1);
  return med(get(x - 1, y), get(x, y - 1), get(x - 1, y - 1));
}

/** Resíduo do preditor (mod 256), canal a canal, em dados intercalados de `channels` canais. */
export function predictEncode(src: Uint8Array, w: number, h: number, channels: number): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let c = 0; c < channels; c++) {
    const get = (x: number, y: number) => src[(y * w + x) * channels + c];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const at = (y * w + x) * channels + c;
        out[at] = (src[at] - predict(get, x, y)) & 0xff;
      }
  }
  return out;
}

export function predictDecode(enc: Uint8Array, w: number, h: number, channels: number): Uint8Array {
  const out = new Uint8Array(enc.length);
  for (let c = 0; c < channels; c++) {
    const get = (x: number, y: number) => out[(y * w + x) * channels + c];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const at = (y * w + x) * channels + c;
        out[at] = (enc[at] + predict(get, x, y)) & 0xff;
      }
  }
  return out;
}

/** Intercalado → canal a canal (o gzip acha mais repetição num canal só). */
function planar(data: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) out[c * n + i] = data[i * 4 + c];
  return out;
}

function interleaved(data: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = data[c * n + i];
  return out;
}

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

export function writeLightmap(f: LightmapFile): Uint8Array {
  const n = f.width * f.height;
  for (const p of f.planes) if (p.data.length !== n * 4) throw new Error(`lightmap: plano "${p.name}" com ${p.data.length} bytes para ${f.width}×${f.height}`);
  const head: number[] = [];
  const view = new DataView(new ArrayBuffer(4));
  const u8 = (v: number) => head.push(v & 0xff);
  const u16 = (v: number) => {
    view.setUint16(0, v, true);
    head.push(view.getUint8(0), view.getUint8(1));
  };
  const u32 = (v: number) => {
    view.setUint32(0, v >>> 0, true);
    for (let k = 0; k < 4; k++) head.push(view.getUint8(k));
  };
  const f32 = (v: number) => {
    view.setFloat32(0, v, true);
    for (let k = 0; k < 4; k++) head.push(view.getUint8(k));
  };
  const str = (s: string) => {
    const b = enc.encode(s);
    u16(b.length);
    head.push(...b);
  };
  u32(LIGHTMAP_MAGIC);
  u16(LIGHTMAP_VERSION);
  str(f.room);
  u16(f.width);
  u16(f.height);
  f32(f.density);
  u8(f.islands.length);
  for (const i of f.islands) {
    str(i.name);
    for (const v of [i.x, i.y, i.w, i.h]) u16(v);
    for (const vec of [i.frame.origin, i.frame.u, i.frame.v, i.frame.normal]) for (const c of vec) f32(c);
  }
  u8(f.planes.length);
  for (const p of f.planes) {
    str(p.name);
    u8(p.kind === "rgbm" ? 0 : 1);
  }
  const out = new Uint8Array(head.length + f.planes.length * n * 4);
  out.set(head, 0);
  f.planes.forEach((p, k) => out.set(planar(predictEncode(p.data, f.width, f.height, 4), n), head.length + k * n * 4));
  return out;
}

class Short extends Error {}

export function readLightmap(bytes: Uint8Array): LightmapRead {
  if (bytes.length < 6) return { ok: false, reason: "curto" };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== LIGHTMAP_MAGIC) return { ok: false, reason: "magia" };
  if (view.getUint16(4, true) !== LIGHTMAP_VERSION) return { ok: false, reason: "versao" };
  let at = 6;
  const need = (k: number) => {
    if (at + k > bytes.length) throw new Short();
  };
  const u8 = () => (need(1), view.getUint8(at++));
  const u16 = () => {
    need(2);
    const v = view.getUint16(at, true);
    at += 2;
    return v;
  };
  const f32 = () => {
    need(4);
    const v = view.getFloat32(at, true);
    at += 4;
    return v;
  };
  const str = () => {
    const k = u16();
    need(k);
    const s = dec.decode(bytes.subarray(at, at + k));
    at += k;
    return s;
  };
  const vec = (): V3 => [f32(), f32(), f32()];
  try {
    const room = str();
    const width = u16();
    const height = u16();
    const density = f32();
    const islands: Island[] = Array.from({ length: u8() }, () => {
      const name = str();
      const [x, y, w, h] = [u16(), u16(), u16(), u16()];
      return { name, x, y, w, h, frame: { origin: vec(), u: vec(), v: vec(), normal: vec() } };
    });
    const kinds = Array.from({ length: u8() }, () => {
      const name = str();
      const kind = u8();
      if (kind > 1) throw new Short();
      return { name, kind: kind === 0 ? ("rgbm" as const) : ("sec" as const) };
    });
    const n = width * height;
    if (at + kinds.length * n * 4 !== bytes.length) return { ok: false, reason: "corrompido" };
    const planes = kinds.map((k, i) => {
      const raw = bytes.subarray(at + i * n * 4, at + (i + 1) * n * 4);
      return { ...k, data: predictDecode(interleaved(raw, n), width, height, 4) };
    });
    return { ok: true, file: { room, width, height, density, islands, planes } };
  } catch {
    return { ok: false, reason: "corrompido" };
  }
}
