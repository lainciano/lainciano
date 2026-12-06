/**
 * Curva de tom e gradação da alta fidelidade (spec do transplante §5): um só lugar para as decisões de cor, usado
 * pelo jogo, pelas cutscenes e pelas fotos. A curva é a de Uchimura (a mesma do `room-at-dawn`, Leon Lin, MIT; ver
 * `src/game/CREDITS.md`), aqui em JS para teste e em GLSL para o quadro, com as mesmas constantes.
 */

export const TONE = { P: 1.0, a: 1.0, m: 0.22, l: 0.4, c: 1.33, b: 0.0 } as const;

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function uchimura(x: number): number {
  const { P, a, m, l, c, b } = TONE;
  const l0 = ((P - m) * l) / a;
  const S0 = m + l0;
  const S1 = m + a * l0;
  const C2 = (a * P) / (P - S1);
  const CP = -C2 / P;
  const w0 = 1 - smoothstep(0, m, x);
  const w2 = x >= m + l0 ? 1 : 0;
  const w1 = 1 - w0 - w2;
  const T = m * Math.pow(Math.max(0, x) / m, c) + b;
  const L = m + a * (x - m);
  const S = P - (P - S1) * Math.exp(CP * (x - S0));
  return T * w0 + L * w1 + S * w2;
}

export const GRADE = {
  exposure: 2.3,
  shadowTint: [0.94, 0.98, 1.06],
  highlightTint: [1.04, 1.0, 0.95],
  grain: 0.035,
  bloom: 0.24,
  bloomThreshold: 1.0,
  aoStrength: 0.85,
  aoRadius: 0.16,
} as const;

export type Mood = "lembranca" | null;
type Grade = { exposure: number; shadowTint: readonly number[]; highlightTint: readonly number[]; grain: number };

/** A graduação do quadro por clima: `null` é a de sempre; "lembrança" é a gravura (tinta sobre papel quente, D4). */
export function gradeFor(mood: Mood): Grade {
  if (mood === "lembranca") return { exposure: GRADE.exposure * 0.82, shadowTint: [1.08, 0.97, 0.82], highlightTint: [1.12, 1.02, 0.84], grain: GRADE.grain * 3.2 };
  return { exposure: GRADE.exposure, shadowTint: GRADE.shadowTint, highlightTint: GRADE.highlightTint, grain: GRADE.grain };
}

export const TONE_GLSL = /* glsl */ `
float uchimura(float x) {
  const float P = ${TONE.P.toFixed(2)}, a = ${TONE.a.toFixed(2)}, m = ${TONE.m.toFixed(2)}, l = ${TONE.l.toFixed(2)}, c = ${TONE.c.toFixed(2)}, b = ${TONE.b.toFixed(2)};
  float l0 = ((P - m) * l) / a, S0 = m + l0, S1 = m + a * l0, C2 = (a * P) / (P - S1), CP = -C2 / P;
  float w0 = 1.0 - smoothstep(0.0, m, x), w2 = step(m + l0, x), w1 = 1.0 - w0 - w2;
  float T = m * pow(max(x, 0.0) / m, c) + b, Lc = m + a * (x - m), Sc = P - (P - S1) * exp(CP * (x - S0));
  return T * w0 + Lc * w1 + Sc * w2;
}
vec3 uchimura3(vec3 c) {
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  vec3 byLum = c * (uchimura(l) / l);
  vec3 byCh = vec3(uchimura(c.r), uchimura(c.g), uchimura(c.b));
  return mix(byLum, byCh, 0.55);
}
`;
