import { decodeRgbm, decodeSec, encodeRgbm, encodeSec } from "../light/codec";
import type { Rgb } from "../light/spec";
import type { Island } from "./atlas";
import type { LightmapPlane } from "./format";
import { blurMasked, dilate } from "./raster";

/**
 * Do resultado do traçador por texel aos planos do arquivo (puro). Por texel, 10 canais: grupo A (rgb), grupo B
 * (rgb), os quatro secundários. A indireta (total − direta) é borrada larga dentro da ilha, como a coleta final da
 * luz por vértice e o `blur` da prova; a direta só um pouco (o ruído da penumbra), para a sombra ficar nítida.
 */

export const LM_CHANNELS = 10;

export type TexelLight = {
  width: number;
  height: number;
  islands: readonly Island[];
  /** Índice do texel no atlas (`y * width + x`) de cada amostra. */
  pixel: Uint32Array;
  /** `LM_CHANNELS` por amostra. */
  total: Float32Array;
  direct: Float32Array;
};

export type ComposeOptions = { sigmaIndirect: number; sigmaDirect: number; ambient: Rgb; pad: number };

export function composeLightmap(t: TexelLight, o: ComposeOptions): { planes: LightmapPlane[] } {
  const n = t.width * t.height;
  const C = LM_CHANNELS;
  const ind = new Float32Array(n * C);
  const dir = new Float32Array(n * C);
  const mask = new Uint8Array(n);
  for (let k = 0; k < t.pixel.length; k++) {
    const px = t.pixel[k];
    mask[px] = 1;
    for (let c = 0; c < C; c++) {
      const d = Math.max(0, t.direct[k * C + c]);
      dir[px * C + c] = d;
      ind[px * C + c] = Math.max(0, t.total[k * C + c] - d);
    }
  }
  let a: Float32Array = ind;
  let b: Float32Array = dir;
  for (const isl of t.islands) {
    const rect = { x: isl.x, y: isl.y, w: isl.w, h: isl.h };
    a = blurMasked(a, C, t.width, t.height, mask, rect, o.sigmaIndirect);
    b = blurMasked(b, C, t.width, t.height, mask, rect, o.sigmaDirect);
  }
  const sum = new Float32Array(n * C);
  for (let px = 0; px < n; px++) {
    if (!mask[px]) continue;
    for (let c = 0; c < C; c++) sum[px * C + c] = a[px * C + c] + b[px * C + c];
    for (let c = 0; c < 3; c++) sum[px * C + c] += o.ambient[c];
  }
  dilate(sum, C, t.width, t.height, mask, o.pad);
  const A = new Uint8Array(n * 4);
  const B = new Uint8Array(n * 4);
  const S = new Uint8Array(n * 4);
  for (let px = 0; px < n; px++) {
    const s = px * C;
    encodeRgbm(sum[s], sum[s + 1], sum[s + 2], A, px * 4);
    encodeRgbm(sum[s + 3], sum[s + 4], sum[s + 5], B, px * 4);
    for (let k = 0; k < 4; k++) S[px * 4 + k] = encodeSec(sum[s + 6 + k]);
  }
  return {
    planes: [
      { name: "A", kind: "rgbm", data: A },
      { name: "B", kind: "rgbm", data: B },
      { name: "S", kind: "sec", data: S },
    ],
  };
}

/**
 * Os planos do arquivo em números lineares, prontos para três texturas RGBA (o jogo as sobe em meio-float): A e B
 * com alfa 1, os secundários nos quatro canais. `null` se faltar algum dos planos A, B, S ou o tipo não bater.
 */
export function decodePlanes(f: { width: number; height: number; planes: readonly LightmapPlane[] }): { A: Float32Array; B: Float32Array; S: Float32Array } | null {
  const get = (name: string, kind: LightmapPlane["kind"]) => f.planes.find((p) => p.name === name && p.kind === kind);
  const pa = get("A", "rgbm");
  const pb = get("B", "rgbm");
  const ps = get("S", "sec");
  if (!pa || !pb || !ps) return null;
  const n = f.width * f.height;
  const A = new Float32Array(n * 4);
  const B = new Float32Array(n * 4);
  const S = new Float32Array(n * 4);
  for (let px = 0; px < n; px++) {
    const at = px * 4;
    A.set(decodeRgbm(pa.data, at), at);
    A[at + 3] = 1;
    B.set(decodeRgbm(pb.data, at), at);
    B[at + 3] = 1;
    for (let k = 0; k < 4; k++) S[at + k] = decodeSec(ps.data[at + k]);
  }
  return { A, B, S };
}
