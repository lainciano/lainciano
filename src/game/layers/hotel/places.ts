import type { Place, PlaceGraph } from "../../world/places";
import { HOTEL_COLLIDERS as BASE_COLLIDERS, HOTEL_GRAPH, HOTEL_SURFACES } from "../antessala/annex";
import { ROOM } from "../antessala/places";
import { BUS_COLLIDERS, BUS_EDGES, BUS_PLACES } from "./pieces/bus";

/**
 * Planta do térreo do Episódio 1 (camada `hotel`): a da portaria com a copa e a varanda (`antessala/annex.ts`), com os
 * nomes do hotel (a porta do Porão virou a porta da copa) e o lugar diante do quadro de chaves, na parede leste atrás
 * do balcão.
 */

const toward = (x: number, z: number, tx: number, tz: number) => {
  const dx = tx - x;
  const dz = tz - z;
  const l = Math.hypot(dx, dz);
  return { x: dx / l, z: dz / l };
};

export const KEY_BOARD = { z: -1.35, y: 1.45, w: 0.62, h: 0.48, wallX: ROOM.maxX } as const;

const renamed: Record<string, string> = { "porta-porao": "a porta da copa", entrada: "a porta da varanda", relogio: "o relógio alto", quadro: "o quadro de avisos", vitrine: "os achados e perdidos" };
const places: Record<string, Place> = Object.fromEntries(Object.entries(HOTEL_GRAPH.places).map(([id, p]) => [id, renamed[id] ? { ...p, name: renamed[id] } : p]));
places["quadro-chaves"] = { id: "quadro-chaves", x: 1.95, z: KEY_BOARD.z, face: toward(1.95, KEY_BOARD.z, ROOM.maxX, KEY_BOARD.z), pitch: -0.05, name: "o quadro de chaves" };

const edges: Record<string, string[]> = Object.fromEntries(Object.entries(HOTEL_GRAPH.edges).map(([k, v]) => [k, [...v]]));
edges["quadro-chaves"] = ["atras-balcao"];
edges["atras-balcao"] = [...edges["atras-balcao"], "quadro-chaves"];

// o ônibus do prólogo: uma ilha no grafo, longe da casa (nada liga a portaria a ele)
Object.assign(places, BUS_PLACES);
Object.assign(edges, BUS_EDGES);

export const HOTEL_PLACES: PlaceGraph = { places, edges };
/** O relógio alto de pé na parede norte (o de parede da 1B saiu). */
export const CLOCK_BOX = { minX: -1.25, maxX: -0.75, minZ: ROOM.minZ, maxZ: ROOM.minZ + 0.36 } as const;
/** O banco da mesinha da copa. */
export const COPA_BENCH = { minX: 2.9, maxX: 3.35, minZ: 1.4, maxZ: 1.7 } as const;
export const HOTEL_COLLIDERS = [...BASE_COLLIDERS, { ...CLOCK_BOX }, { ...COPA_BENCH }, ...BUS_COLLIDERS];
export { HOTEL_SURFACES };
