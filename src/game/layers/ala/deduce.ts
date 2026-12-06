/**
 * As deduções do Episódio 2 (spec §5), puras, sobre as flags do save (as duas camadas escrevem: o livro e as rondas
 * ficam na portaria, os maços e a foto nos quartos). Nada é dito: o mundo responde quando os fatos foram vistos.
 *
 * 5.1 "todas as estadias são minhas": o livro de hóspedes (a mesma letra), as rondas (as noites dos quartos) e o
 * mesmo maço nos três quartos. Quando fecha, grava `HOSPEDES_DONE` (a arandela perto do 12 firma a luz).
 */

export const FACTS = ["livro", "rondas", "maco9", "maco10", "maco11", "foto", "corrente", "trinco"] as const;
export type Fact = (typeof FACTS)[number];

const flagOf = (f: Fact) => `ep2:${f}`;
export const HOSPEDES_DONE = "deducao:hospedes";
const HOSPEDES: readonly Fact[] = ["livro", "rondas", "maco9", "maco10", "maco11"];

export const seen = (flags: Readonly<Record<string, boolean>>, f: Fact) => flags[flagOf(f)] === true;
export const hospedesDone = (flags: Readonly<Record<string, boolean>>) => HOSPEDES.every((f) => seen(flags, f));

/** As flags a gravar por ver `f` (vazio se já visto); inclui o fecho da dedução quando este é o último fato. */
export function seeFact(flags: Readonly<Record<string, boolean>>, f: Fact): Record<string, boolean> {
  if (seen(flags, f)) return {};
  const out: Record<string, boolean> = { [flagOf(f)]: true };
  if (hospedesDone({ ...flags, ...out }) && flags[HOSPEDES_DONE] !== true) out[HOSPEDES_DONE] = true;
  return out;
}

/** "Chamar": o primeiro fato da ordem ainda não visto, ou null. */
export function nextFact(flags: Readonly<Record<string, boolean>>): Fact | null {
  return FACTS.find((f) => !seen(flags, f)) ?? null;
}
