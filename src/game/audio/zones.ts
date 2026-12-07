import { CORREDOR, LEITURA, QUARTOS, SACADA, SAGUAO, type Rect } from "../layers/ala/plan";
import { COPA, COPA_WINDOW, VARANDA } from "../layers/antessala/annex";
import { SOUTH_DOOR, WINDOW } from "../layers/antessala/places";
import { BUS_AT } from "../layers/hotel/pieces/bus";

/**
 * Onde o ouvido está (F6): a zona de som de cada camada, tirada da POSIÇÃO do jogador (não do lugar do grafo, que é
 * `null` longe dos pontos). Puro: a chuva e a trilha leem só a zona e o quanto se está perto de uma janela.
 */
export type SoundZone =
  // Episódio 1, camada `hotel`
  | "portaria"
  | "copa"
  | "varanda"
  | "onibus"
  // Episódio 2, camada `ala`
  | "saguao"
  | "corredor"
  | "leitura"
  | "quarto"
  | "sacada";

export const SOUND_ZONES: readonly SoundZone[] = ["portaria", "copa", "varanda", "onibus", "saguao", "corredor", "leitura", "quarto", "sacada"];

/**
 * `window`: 0 longe de qualquer janela, 1 encostado no vidro (as gotas no vidro sobem com ele). `open`: quanto do lado
 * de fora chega ao ouvido (0 fundo da casa, 1 ao ar livre); anda com o jogador, então a chuva muda dentro da sala.
 */
export type Hearing = { zone: SoundZone; window: number; open: number };

type Spot = { x: number; z: number };
const inside = (r: Rect, x: number, z: number, pad = 0) => x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad;
/** Perto da janela: 1 no vidro, 0 a partir de `reach` metros. */
const nearness = (spots: readonly Spot[], x: number, z: number, reach: number) => {
  let best = 0;
  for (const s of spots) best = Math.max(best, 1 - Math.hypot(x - s.x, z - s.z) / reach);
  return Math.max(0, Math.min(1, best));
};

const PORTARIA_WINDOW: Spot = { x: WINDOW.wallX, z: (WINDOW.z0 + WINDOW.z1) / 2 };
const COPA_GLASS: Spot = { x: COPA_WINDOW.wallX, z: (COPA_WINDOW.z0 + COPA_WINDOW.z1) / 2 };
/** As janelas da ala que dão para a sacada (11 a leste, 12 ao sul) e a da sala de leitura (a oeste). */
const ALA_GLASS: Spot[] = [
  { x: QUARTOS["11"].maxX, z: -4.45 },
  { x: 8.6, z: QUARTOS["12"].maxZ },
  { x: LEITURA.minX, z: (LEITURA.minZ + LEITURA.maxZ) / 2 },
];
const QUARTO_RECTS = Object.values(QUARTOS);
/** O vão da porta sul (portaria → varanda), aberto: a chuva de fora entra por ele. */
const SOUTH_GAP: Spot = { x: (SOUTH_DOOR.x0 + SOUTH_DOOR.x1) / 2, z: SOUTH_DOOR.wallZ };
/** O vidro deixa passar pouco do lado de fora; o vão aberto, bastante. */
const GLASS_OPEN = 0.15;
const DOOR_OPEN = 0.6;

function hotelZone(x: number, z: number): Hearing {
  // o ônibus do prólogo é uma ilha longe da casa (x ≈ 40); a lataria fecha quase tudo
  if (x > BUS_AT.x - 15) return { zone: "onibus", window: 0.6, open: 0.1 };
  if (inside(COPA, x, z, 0.05)) {
    const w = nearness([COPA_GLASS], x, z, 2.2);
    return { zone: "copa", window: w, open: GLASS_OPEN * w };
  }
  // a varanda e o que fica além dela (degraus, a alameda): ao ar livre; colado à fachada o beiral cobre um pouco
  if (z > VARANDA.minZ - 0.15 && x <= COPA.minX) return { zone: "varanda", window: 0, open: 0.85 + 0.15 * Math.min(1, Math.max(0, (z - VARANDA.minZ) / 1.6)) };
  const w = nearness([PORTARIA_WINDOW], x, z, 2.6);
  const door = nearness([SOUTH_GAP], x, z, 3);
  return { zone: "portaria", window: w, open: Math.max(GLASS_OPEN * w, DOOR_OPEN * door * door) };
}

function alaZone(x: number, z: number): Hearing {
  if (inside(SACADA, x, z, 0.02)) return { zone: "sacada", window: 0, open: 1 };
  const glass = nearness(ALA_GLASS, x, z, 2.2);
  // nos quartos 11 e 12 o vidro é a porta da sacada: passa um pouco mais
  if (inside(LEITURA, x, z, 0.05)) return { zone: "leitura", window: glass, open: GLASS_OPEN * glass };
  if (QUARTO_RECTS.some((r) => inside(r, x, z, 0.05))) return { zone: "quarto", window: glass, open: 0.3 * glass * glass };
  if (inside(SAGUAO, x, z, 0.05)) return { zone: "saguao", window: 0, open: 0 };
  if (inside(CORREDOR, x, z, 0.1)) return { zone: "corredor", window: 0, open: 0 };
  // fora de qualquer cômodo (no vão de uma porta): o mais perto entre corredor e saguão
  return { zone: z < CORREDOR.maxZ ? "corredor" : "saguao", window: 0, open: 0 };
}

/** As camadas que têm mapa de som (as outras, como a sala cinza dos testes, não têm trilha). */
const MAPPED: Record<string, (x: number, z: number) => Hearing> = { hotel: hotelZone, ala: alaZone };

/** A zona do ouvido na camada `layer`; `null` numa camada sem mapa de som. */
export function hearingAt(layer: string, x: number, z: number): Hearing | null {
  const zoneOf = MAPPED[layer];
  if (!zoneOf) return null;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { zone: layer === "ala" ? "saguao" : "portaria", window: 0, open: 0 };
  return zoneOf(x, z);
}
