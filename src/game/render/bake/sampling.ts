/**
 * Amostragem do assador (puro, sem three): direção com peso de cosseno no hemisfério de uma normal, ponto uniforme
 * em triângulo e em esfera, e a heurística de potência do MIS. Vetores em tuplas mutáveis para não alocar por raio.
 */

export type Vec = [number, number, number];

/** Base ortonormal (t, b) para a normal unitária n (Duff et al. 2017, sem ramificação cara). */
export function basis(n: Vec, t: Vec, b: Vec): void {
  const s = n[2] >= 0 ? 1 : -1;
  const a = -1 / (s + n[2]);
  const c = n[0] * n[1] * a;
  t[0] = 1 + s * n[0] * n[0] * a;
  t[1] = s * c;
  t[2] = -s * n[0];
  b[0] = c;
  b[1] = s + n[1] * n[1] * a;
  b[2] = -n[1];
}

const _t: Vec = [0, 0, 0];
const _b: Vec = [0, 0, 0];

/** Direção com densidade cos θ / π em torno de n; devolve cos θ. */
export function cosineHemisphere(n: Vec, u1: number, u2: number, out: Vec): number {
  basis(n, _t, _b);
  const r = Math.sqrt(u1);
  const phi = 2 * Math.PI * u2;
  const x = r * Math.cos(phi);
  const y = r * Math.sin(phi);
  const z = Math.sqrt(Math.max(0, 1 - u1));
  out[0] = _t[0] * x + _b[0] * y + n[0] * z;
  out[1] = _t[1] * x + _b[1] * y + n[1] * z;
  out[2] = _t[2] * x + _b[2] * y + n[2] * z;
  return z;
}

/** Ponto uniforme no triângulo (a, b, c). */
export function pointInTriangle(a: Vec, b: Vec, c: Vec, u1: number, u2: number, out: Vec): void {
  const su = Math.sqrt(u1);
  const w0 = 1 - su;
  const w1 = u2 * su;
  const w2 = 1 - w0 - w1;
  for (let k = 0; k < 3; k++) out[k] = a[k] * w0 + b[k] * w1 + c[k] * w2;
}

/** Ponto uniforme na esfera; devolve também a normal em `normal`. */
export function pointOnSphere(center: readonly number[], radius: number, u1: number, u2: number, out: Vec, normal: Vec): void {
  const z = 1 - 2 * u1;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  const phi = 2 * Math.PI * u2;
  normal[0] = r * Math.cos(phi);
  normal[1] = z;
  normal[2] = r * Math.sin(phi);
  for (let k = 0; k < 3; k++) out[k] = center[k] + normal[k] * radius;
}

/** Heurística de potência (β = 2): peso da estratégia de densidade `a` contra `b`. */
export function powerHeuristic(a: number, b: number): number {
  const a2 = a * a;
  const s = a2 + b * b;
  return s > 0 ? a2 / s : 0;
}

/** Luminância Rec. 709 (linear). */
export const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
