/**
 * O relâmpago como dados (F1, vida; prova `prova-b2/main.js` 569–577): quando cai, quanto clareia e por quanto tempo.
 * Puro: o estado anda por `stepStorm` e a camada só lê o `flash` (0..1) para subir a lua, o luar assado, a névoa da
 * janela e o lá fora. O trovão do áudio (`GameAudio.onThunder`) chega por `strikeNow` e adia o relógio próprio: com o
 * som ligado o céu é um só (todo trovão tem clarão); sem som o relógio da prova segue (24–54 s).
 *
 * Movimento reduzido (WCAG 2.3.1): sem estrobo; um clarão só, que sobe e desce devagar, fraco e raro.
 */

export const STORM = {
  /** Segundos entre raios na chuva (prova: 24 + 30 × acaso). */
  gap: [24, 54] as const,
  /** O mesmo com movimento reduzido: raro. */
  softGap: [70, 130] as const,
  /** O 1º raio depois de a chuva chegar vem nesta fração do intervalo. */
  first: 0.5,
  /** Depois de um trovão do áudio, o relógio próprio espera pelo menos isto (o áudio troveja a cada 40–110 s). */
  defer: 130,
  /** Pulsos do raio forte: [atraso s, peso]. Um raio de verdade tem dois ou três retornos. */
  pulses: [
    [0, 1],
    [0.1, 0.55],
    [0.26, 0.8],
  ] as const,
  /** Queda de cada pulso (prova: `exp(-dt × 5,5)`). */
  decay: 5.5,
  /** Tremor do clarão (prova: `sin(t × 41) > −0,2 ? 1 : 0,25`). */
  flicker: 41,
  softRise: 0.45,
  softDecay: 1.6,
  softPeak: 0.32,
  /** Com movimento reduzido, raio a menos disto do último é ignorado. */
  softMinGap: 45,
  /** Abaixo disto o raio acabou. */
  done: 0.002,
} as const;

export type Strike = { age: number; strength: number; soft: boolean; phase: number };
export type StormState = {
  /** Estado do gerador (mulberry32). */
  seed: number;
  untilNext: number;
  strike: Strike | null;
  /** Segundos desde o último raio (próprio ou do trovão). */
  sinceLast: number;
};
export type StormEnv = { raining: boolean; reduced: boolean };

/** mulberry32 em forma pura: o próximo estado e o valor (0..1). */
function rand(seed: number): [number, number] {
  const a = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [a, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

const lerp = (r: readonly [number, number], k: number) => r[0] + (r[1] - r[0]) * k;

export function createStorm(seed: number): StormState {
  const [s, k] = rand(seed | 0);
  return { seed: s, untilNext: lerp(STORM.gap, k) * STORM.first, strike: null, sinceLast: Infinity };
}

/** A curva sem o tremor (decide quando o raio acabou). */
function envelope(s: Strike): number {
  if (s.soft) {
    const rise = Math.min(1, s.age / STORM.softRise);
    const up = rise * rise * (3 - 2 * rise);
    const down = s.age <= STORM.softRise ? 1 : Math.exp(-(s.age - STORM.softRise) / STORM.softDecay);
    return STORM.softPeak * s.strength * up * down;
  }
  let f = 0;
  for (const [at, w] of STORM.pulses) if (s.age >= at) f += w * Math.exp(-(s.age - at) * STORM.decay);
  return Math.min(1, f * s.strength);
}

/** O clarão de um raio na idade dele (0..1). */
export function flashOf(s: Strike): number {
  if (s.soft) return envelope(s);
  return envelope(s) * (Math.sin(s.age * STORM.flicker + s.phase) > -0.2 ? 1 : 0.25);
}

const fresh = (seed: number, strength: number, reduced: boolean): [number, Strike] => {
  const [next, k] = rand(seed);
  return [next, { age: 0, strength: Math.min(1, Math.max(0, strength)), soft: reduced, phase: k * Math.PI * 2 }];
};

/** Raio agora (o trovão do áudio, `?raio=1`). Com movimento reduzido e um raio recente, não faz nada. */
export function strikeNow(s: StormState, strength: number, env: Pick<StormEnv, "reduced">): StormState {
  if (env.reduced && s.sinceLast < STORM.softMinGap) return s;
  const [seed, strike] = fresh(s.seed, strength, env.reduced);
  return { seed, strike, sinceLast: 0, untilNext: Math.max(s.untilNext, STORM.defer) };
}

/** Anda `dt` segundos. `struck` = a força do raio que caiu neste passo (relógio próprio), senão `null`. */
export function stepStorm(s: StormState, dt: number, env: StormEnv): { state: StormState; flash: number; struck: number | null } {
  const step = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.25)) : 0;
  let { seed, untilNext, strike } = s;
  let sinceLast = s.sinceLast + step;
  let struck: number | null = null;
  if (strike) {
    strike = { ...strike, age: strike.age + step };
    const past = strike.age > (strike.soft ? STORM.softRise : STORM.pulses[STORM.pulses.length - 1][0]);
    if (past && envelope(strike) < STORM.done) strike = null;
  }
  if (env.raining) {
    untilNext -= step;
    if (untilNext <= 0) {
      let k: number;
      [seed, k] = rand(seed);
      untilNext = lerp(env.reduced ? STORM.softGap : STORM.gap, k);
      let power: number;
      [seed, power] = rand(seed);
      const strength = env.reduced ? 1 : 0.6 + power * 0.4;
      [seed, strike] = fresh(seed, strength, env.reduced);
      sinceLast = 0;
      struck = strength;
    }
  }
  return { state: { seed, untilNext, strike, sinceLast }, flash: strike ? flashOf(strike) : 0, struck };
}
