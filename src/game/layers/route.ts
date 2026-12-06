import type { LayerId, SaveV1 } from "../save/schema";

/**
 * Rota → camada (1B): toda rota abre a Antessala. A sala cinza (prova do motor da 1A) só abre por debug:
 * `?debug=1&camada=cinza` (decisão 10 do dono). `debug` é o `debugEnabled` da URL (quem chama passa; aqui fica puro).
 */
export function layerForPath(pathname: string, search = "", debug = false, saved?: LayerId): LayerId {
  void pathname;
  // T4: o jogo é o hotel (Episódio 1); a sala cinza fica só por debug, como sala de engenharia
  const asked = debug ? new URLSearchParams(search).get("camada") : null;
  if (asked === "cinza" || asked === "ala") return asked;
  // Episódio 2 (E1): a porta norte troca de camada gravando a ala no save; reabrir o jogo volta para ela
  return saved === "ala" ? "ala" : "hotel";
}

/** Flag do save: esta pessoa já chegou à Antessala (o save não é mais um save velho da sala cinza). */
export const ANTESSALA_ARRIVED = "antessala:chegou";

/**
 * O que fazer com o save ao entrar na camada `target`:
 * - `keep`: nada muda;
 * - `patch`: aplicar o patch (troca de camada sem perder nada);
 * - `fresh`: começar um save novo (`reset`) e aplicar o patch por cima.
 *
 * Um save da 1A (camada `cinza`, sem a flag de chegada) que abre a Antessala recomeça na `entrada`, preservando só os
 * ajustes (o progresso da sala cinza não vale aqui: a chave e o bilhete eram de outra sala). Quem já chegou à
 * Antessala e passou pela cinza de debug volta sem perder nada (só a camada e o lugar mudam). Abrir a cinza de debug
 * só troca a camada (o lugar salvo vale se existir lá; senão, a entrada).
 */
export type LayerEntry = { kind: "keep" } | { kind: "patch"; patch: Partial<SaveV1> } | { kind: "fresh"; patch: Partial<SaveV1> };

export function layerEntry(save: SaveV1, target: LayerId): LayerEntry {
  if (target === "cinza") return save.layer === "cinza" ? { kind: "keep" } : { kind: "patch", patch: { layer: "cinza" } };
  if (target === "ala") return save.layer === "ala" ? { kind: "keep" } : { kind: "patch", patch: { layer: "ala", place: "saguao-entrada" } };
  // o hotel nasce na varanda; quem já está nele fica onde estava
  return save.layer === "hotel" ? { kind: "keep" } : { kind: "patch", patch: { layer: "hotel", place: "varanda" } };
}
