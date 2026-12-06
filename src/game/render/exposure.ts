/**
 * Exposição por plano (prova B2, `main.js:534–550`): cada close tem a sua (`focus`, multiplicador sobre a de andar),
 * no escuro o olho abre 1,9× e a exposição anda até o alvo em exponencial: rápido com luz, devagar no escuro (o olho
 * se acostuma). Lógica pura; quem aplica é `look.ts`.
 */

export const DARK_GAIN = 1.9;
const RATE = { lit: 4, dark: 0.9 } as const;

export type ExposureState = { focus: number | null; dark: boolean };

export function exposureGoal(base: number, s: ExposureState): number {
  return base * (s.focus ?? 1) * (s.dark ? DARK_GAIN : 1);
}

export function stepExposure(current: number, goal: number, dtSec: number, dark: boolean): number {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return current;
  return current + (goal - current) * (1 - Math.exp(-dtSec * (dark ? RATE.dark : RATE.lit)));
}
