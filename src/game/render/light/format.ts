/**
 * Arquivo de luz assada de uma sala (`public/game/<camada>/<sala>.light.bin`, spec do transplante §3.2). Um pedaço
 * por malha estática, casado pelo `name` da malha, com 16 bytes por vértice:
 *   0–3 grupo A em RGBM · 4–5 direção A em octaedro · 6–9 grupo B · 10–11 direção B · 12–15 os 4 secundários.
 * Little-endian. Cabeçalho: magia u32, versão u16, textos (u16 de tamanho + UTF-8): sala, variante, nome de A,
 * nome de B (vazio = sem B), u8 de secundários e seus nomes (vazio = null), u32 de pedaços; por pedaço: nome,
 * vertexCount u32, hash u32, dados. Puro.
 */

export const LIGHT_MAGIC = 0x4c475443;
export const LIGHT_VERSION = 1;
export const BYTES_PER_VERTEX = 16;
/** Deslocamentos dentro do registro de 16 bytes. */
export const LAYOUT = { la: 0, da: 4, lb: 6, db: 10, ls: 12 } as const;

export type LightChunk = { name: string; vertexCount: number; hash: number; data: Uint8Array };
export type LightFile = { room: string; variant: string; main: { A: string; B: string | null }; secondary: (string | null)[]; chunks: LightChunk[] };
export type ReadResult = { ok: true; file: LightFile } | { ok: false; reason: "curto" | "magia" | "versao" | "corrompido" };

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a de 32 bits sobre a posição em mm e a normal em 1/127, na ordem dos vértices. */
export function geometryHash(positions: ArrayLike<number>, normals: ArrayLike<number>): number {
  let h = FNV_OFFSET;
  const feed = (v: number) => {
    let x = v | 0;
    for (let k = 0; k < 4; k++) {
      h ^= x & 0xff;
      h = Math.imul(h, FNV_PRIME);
      x >>>= 8;
    }
  };
  const n = Math.min(positions.length, normals.length);
  for (let i = 0; i < n; i++) {
    feed(Math.round(positions[i] * 1000));
    feed(Math.round(normals[i] * 127));
  }
  return h >>> 0;
}

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

export function writeLight(file: LightFile): Uint8Array {
  const parts: Uint8Array[] = [];
  const u8 = (v: number) => parts.push(Uint8Array.of(v));
  const u16 = (v: number) => {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, true);
    parts.push(b);
  };
  const u32 = (v: number) => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v >>> 0, true);
    parts.push(b);
  };
  const str = (s: string) => {
    const b = enc.encode(s);
    u16(b.length);
    parts.push(b);
  };
  u32(LIGHT_MAGIC);
  u16(LIGHT_VERSION);
  str(file.room);
  str(file.variant);
  str(file.main.A);
  str(file.main.B ?? "");
  u8(file.secondary.length);
  for (const s of file.secondary) str(s ?? "");
  u32(file.chunks.length);
  for (const c of file.chunks) {
    if (c.data.length !== c.vertexCount * BYTES_PER_VERTEX) throw new Error(`luz: pedaço "${c.name}" com ${c.data.length} bytes para ${c.vertexCount} vértices`);
    str(c.name);
    u32(c.vertexCount);
    u32(c.hash);
    parts.push(c.data);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

class Short extends Error {}

export function readLight(bytes: Uint8Array): ReadResult {
  if (bytes.length < 8) return { ok: false, reason: "curto" };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== LIGHT_MAGIC) return { ok: false, reason: "magia" };
  if (view.getUint16(4, true) !== LIGHT_VERSION) return { ok: false, reason: "versao" };
  let at = 6;
  const need = (n: number) => {
    if (at + n > bytes.length) throw new Short();
  };
  const u8 = () => (need(1), view.getUint8(at++));
  const u16 = () => {
    need(2);
    const v = view.getUint16(at, true);
    at += 2;
    return v;
  };
  const u32 = () => {
    need(4);
    const v = view.getUint32(at, true);
    at += 4;
    return v;
  };
  const str = () => {
    const n = u16();
    need(n);
    const s = dec.decode(bytes.subarray(at, at + n));
    at += n;
    return s;
  };
  try {
    const room = str();
    const variant = str();
    const A = str();
    const B = str() || null;
    const secondary = Array.from({ length: u8() }, () => str() || null);
    const count = u32();
    const chunks: LightChunk[] = [];
    for (let i = 0; i < count; i++) {
      const name = str();
      const vertexCount = u32();
      const hash = u32();
      const size = vertexCount * BYTES_PER_VERTEX;
      need(size);
      chunks.push({ name, vertexCount, hash, data: bytes.slice(at, at + size) });
      at += size;
    }
    if (at !== bytes.length) return { ok: false, reason: "corrompido" };
    return { ok: true, file: { room, variant, main: { A, B }, secondary, chunks } };
  } catch {
    return { ok: false, reason: "corrompido" };
  }
}
