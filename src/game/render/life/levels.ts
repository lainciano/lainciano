import type { Level } from "../../runtime/level";

/**
 * Quanto de vida cada nível desenha (F1). Orçamento: no alto cinco chamadas a mais (gotas no vidro, a chuva lá fora em
 * linhas, o vapor e a poeira em pontos, todos animados no shader) e nenhum triângulo além dos 4 quadriláteros do vidro;
 * o relâmpago não cria luz: sobe a lua, o luar assado e a névoa que já existem.
 */
export type LifeLevel = {
  /** Gotas no vidro: 2 = duas camadas com refração e brilho; 1 = uma camada com brilho; 0 = simples (só a gota). */
  glass: 0 | 1 | 2;
  /** Fração das linhas de chuva lá fora (0 = nenhuma). */
  rain: number;
  /** Pontos de vapor por fonte (0 = sem vapor). */
  steam: number;
  /** Grãos de poeira no cone da lâmpada (0 = sem poeira). */
  dust: number;
};

export const LIFE: Record<Level, LifeLevel> = {
  alto: { glass: 2, rain: 1, steam: 28, dust: 520 },
  medio: { glass: 1, rain: 0.45, steam: 14, dust: 180 },
  baixo: { glass: 0, rain: 0, steam: 0, dust: 0 },
};

/** O máximo que se aloca (o alto); os outros níveis desenham um trecho (`drawRange`). */
export const LIFE_MAX = { steam: LIFE.alto.steam, dust: LIFE.alto.dust } as const;

/** O vidro molha depressa quando a chuva chega e seca devagar (as gotas ficam um tempo depois que ela passa). */
export const WET = { rise: 3, fall: 25 } as const;

export function approachWet(wet: number, raining: boolean, dt: number): number {
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const goal = raining ? 1 : 0;
  const tau = goal > wet ? WET.rise : WET.fall;
  const next = wet + (goal - wet) * (1 - Math.exp(-step / tau));
  return Math.abs(next - goal) < 1e-4 ? goal : next;
}
