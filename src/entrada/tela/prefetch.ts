// troca: cenário do jogo
// O pacote da sala começa a descer junto com o módulo do 3D (antes da hidratação), não depois que o tubo liga.
// Fica no JS inicial: não importa nada.
export const ROOM_PACK_URL = "/entrada-sala/portaria.pack";
let pending: Promise<Response> | null = null;

export function prefetchRoom(): void {
  if (!pending && typeof fetch === "function") pending = fetch(ROOM_PACK_URL);
}

/** A resposta já pedida (uma vez só; a próxima abertura pede de novo, do cache do navegador). */
export function takeRoom(signal: AbortSignal): Promise<Response> {
  const res = pending ?? fetch(ROOM_PACK_URL, { signal });
  pending = null;
  return res;
}
