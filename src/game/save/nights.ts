import type { SaveV1 } from "./schema";

/**
 * As noites do ciclo (espinha: cada noite termina às 04:44 no apagão e recomeça com a pessoa chegando de novo, sem
 * lembrar). Lógica pura. `nextNight` é o apagão visto pelo save: o progresso da noite zera; fica o que não é da noite
 * (ajustes, relíquias, tempo jogado) e o que a casa lembra da pessoa (`puzzles.hospede`: o nome, se desenhou o rosto,
 * se fumou o último cigarro). As diferenças da chegada viram flags `chegada:*` que a camada mostra (o casaco já no
 * cabideiro, a caneca usada, a linha antiga no livro).
 */

export type Hospede = { name: string | null; face: boolean; smoked: boolean };

export const nightOf = (s: SaveV1): number => s.night ?? 1;

const ARRIVALS = ["chegada:casaco", "chegada:caneca", "chegada:livro"] as const;

export function nextNight(s: SaveV1): SaveV1 {
  const ep1 = (s.puzzles.ep1 ?? {}) as { name?: string | null; face?: boolean; pack?: string };
  const before = (s.puzzles.hospede ?? {}) as Partial<Hospede>;
  const hospede: Hospede = {
    name: ep1.name ?? before.name ?? null,
    face: !!(ep1.face || before.face),
    smoked: ep1.pack === "aceso" || !!before.smoked,
  };
  const flags: Record<string, boolean> = { "ep1:inicio": true };
  for (const f of ARRIVALS) flags[f] = true;
  return { ...s, night: nightOf(s) + 1, layer: "hotel", place: "varanda", items: [], flags, puzzles: { hospede } };
}
