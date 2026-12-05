/**
 * Codificação compacta da luz assada por vértice (spec do transplante §3.2): cor em RGBM (4 bytes, alcance linear
 * 0…`RGBM_RANGE`) e direção dominante em octaedro (2 bytes). Puro; o mesmo par de funções existe em GLSL
 * (`GLSL_DECODE`), que o material remendado cola no shader.
 */

export const RGBM_RANGE = 8;

const clean = (v: number) => (Number.isFinite(v) && v > 0 ? Math.min(v, RGBM_RANGE) : 0);

export function encodeRgbm(r: number, g: number, b: number, out: Uint8Array, at: number): void {
  const R = clean(r);
  const G = clean(g);
  const B = clean(b);
  const peak = Math.max(R, G, B) / RGBM_RANGE;
  // Multiplicador quantizado para cima: os canais nunca passam de 1.
  const mByte = Math.max(1, Math.min(255, Math.ceil(peak * 255)));
  const m = (mByte / 255) * RGBM_RANGE;
  out[at] = Math.round((R / m) * 255);
  out[at + 1] = Math.round((G / m) * 255);
  out[at + 2] = Math.round((B / m) * 255);
  out[at + 3] = mByte;
}

export function decodeRgbm(src: Uint8Array, at: number): [number, number, number] {
  const m = (src[at + 3] / 255) * RGBM_RANGE;
  return [(src[at] / 255) * m, (src[at + 1] / 255) * m, (src[at + 2] / 255) * m];
}

const signNotZero = (v: number) => (v >= 0 ? 1 : -1);
const toByte = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));

export function encodeOct(x: number, y: number, z: number, out: Uint8Array, at: number): void {
  const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z);
  // Vetor nulo (ou inválido) vira +y.
  if (!(l1 > 1e-12) || !Number.isFinite(l1)) {
    x = 0;
    y = 1;
    z = 0;
  } else {
    x /= l1;
    y /= l1;
    z /= l1;
  }
  // Octaedro com o polo em +y: o plano de projeção é xz; o hemisfério y < 0 dobra para fora.
  let u = x;
  let v = z;
  if (y < 0) {
    u = (1 - Math.abs(z)) * signNotZero(x);
    v = (1 - Math.abs(x)) * signNotZero(z);
  }
  out[at] = toByte(u);
  out[at + 1] = toByte(v);
}

export function decodeOct(src: Uint8Array, at: number): [number, number, number] {
  const u = (src[at] / 255) * 2 - 1;
  const v = (src[at + 1] / 255) * 2 - 1;
  let x = u;
  let z = v;
  const y = 1 - Math.abs(u) - Math.abs(v);
  if (y < 0) {
    x = (1 - Math.abs(v)) * signNotZero(u);
    z = (1 - Math.abs(u)) * signNotZero(v);
  }
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

/** Secundários: 1 byte por grupo, alcance 0…`SEC_RANGE`, curva de raiz (mais degraus no escuro). */
export const SEC_RANGE = 4;

export function encodeSec(x: number): number {
  const v = Number.isFinite(x) && x > 0 ? Math.min(x, SEC_RANGE) : 0;
  return Math.round(Math.sqrt(v / SEC_RANGE) * 255);
}

export function decodeSec(byte: number): number {
  const s = byte / 255;
  return s * s * SEC_RANGE;
}

/** As mesmas duas funções em GLSL e o secundário (entrada já normalizada de 0 a 1, como chega de um atributo Uint8 normalizado). */
export const GLSL_DECODE = /* glsl */ `
vec3 decodeRgbm(vec4 c) { return c.rgb * (c.a * ${RGBM_RANGE.toFixed(1)}); }
vec4 decodeSec(vec4 s) { return s * s * ${SEC_RANGE.toFixed(1)}; }
vec3 decodeOct(vec2 e) {
  vec2 f = e * 2.0 - 1.0;
  vec3 n = vec3(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
  if (n.y < 0.0) {
    vec2 s = vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0);
    n.xz = (1.0 - abs(n.zx)) * s;
  }
  return normalize(n);
}
`;
