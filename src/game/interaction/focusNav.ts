/**
 * Navegação do painel de foco (B18), pura: o grafo de peças é dado por vizinhas (`left`, `right`, `up`, `down`, ids).
 * `dx` +1 = direita, `dy` +1 = cima. Sem vizinha naquela direção, o foco fica onde está (nunca dá a volta, nunca some).
 */
export type FocusLinks = { id: string; left?: string; right?: string; up?: string; down?: string };

export function moveFocus(pieces: readonly FocusLinks[], current: string, dx: -1 | 0 | 1, dy: -1 | 0 | 1): string {
  const here = pieces.find((p) => p.id === current);
  if (!here) return pieces[0]?.id ?? current;
  const want = dx < 0 ? here.left : dx > 0 ? here.right : dy > 0 ? here.up : dy < 0 ? here.down : undefined;
  return want !== undefined && pieces.some((p) => p.id === want) ? want : current;
}
