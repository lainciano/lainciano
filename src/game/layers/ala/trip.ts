import type { SaveV1 } from "../../save/schema";
import { nightOf } from "../../save/nights";
import { DOOR12_FLAG, WINDOW12_FLAG } from "./plan";

/**
 * A viagem pelo diário (Episódio 2 §6), pura: da linha "noite 3" do livro de hóspedes a pessoa vai à noite 3, às
 * 04:30, na porta do 12 (aberto, sem corrente). Lá, uma mudança só: destravar a janela. A mão vai e volta vazia (o que
 * ela carregava fica guardado em `puzzles.viagem` e volta com ela). Termina pela mudança ou em `TRIP_SECONDS`.
 */

export const TRIP_FLAG = "viagem:noite3";
export const TRIP_DONE = "viagem:noite3:feita";
export const TRIP_SECONDS = 180;
const KEY = "viagem";

export const onTrip = (s: SaveV1) => s.flags[TRIP_FLAG] === true;

export const canTravel = (s: SaveV1) => nightOf(s) >= 2 && !onTrip(s) && s.flags[WINDOW12_FLAG] !== true && s.flags[DOOR12_FLAG] !== true;

export function enterTrip(s: SaveV1): Partial<SaveV1> {
  // na noite 3 o 12 está aberto e sem corrente: a porta destrancada só enquanto a viagem dura
  return { flags: { [TRIP_FLAG]: true, [DOOR12_FLAG]: true }, items: [], puzzles: { [KEY]: { items: s.items } }, layer: "ala", place: "porta-12" };
}

/** Volta ao agora, diante do livro; `changed` = a janela foi destravada na noite 3. */
export function leaveTrip(s: SaveV1, changed: boolean): Partial<SaveV1> {
  const kept = ((s.puzzles[KEY] ?? {}) as { items?: string[] }).items ?? s.items;
  const flags: Record<string, boolean> = { [TRIP_FLAG]: false, [DOOR12_FLAG]: false };
  if (changed) Object.assign(flags, { [WINDOW12_FLAG]: true, [TRIP_DONE]: true });
  return { flags, items: kept, puzzles: { [KEY]: {} }, layer: "hotel", place: "balcao" };
}
