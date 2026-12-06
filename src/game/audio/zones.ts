import { CORREDOR, LEITURA, QUARTOS, SACADA, SAGUAO, type Rect } from "../layers/ala/plan";
import { COPA, COPA_WINDOW, VARANDA } from "../layers/antessala/annex";
import { WINDOW } from "../layers/antessala/places";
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

/** `window`: 0 longe de qualquer janela, 1 encostado no vidro (as gotas no vidro sobem com ele). */
export type Hearing = { zone: SoundZone; window: number };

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

function hotelZone(x: number, z: number): Hearing {
  // o ônibus do prólogo é uma ilha longe da casa (x ≈ 40)
  if (x > BUS_AT.x - 15) return { zone: "onibus", window: 0.6 };
  if (inside(COPA, x, z, 0.05)) return { zone: "copa", window: nearness([COPA_GLASS], x, z, 2.2) };
  // a varanda e o que fica além dela (degraus, a alameda): ao ar livre
  if (z > VARANDA.minZ - 0.15 && x <= COPA.minX) return { zone: "varanda", window: 0 };
  return { zone: "portaria", window: nearness([PORTARIA_WINDOW], x, z, 2.6) };
}

function alaZone(x: number, z: number): Hearing {
  if (inside(SACADA, x, z, 0.02)) return { zone: "sacada", window: 0 };
  const glass = nearness(ALA_GLASS, x, z, 2.2);
  if (inside(LEITURA, x, z, 0.05)) return { zone: "leitura", window: glass };
  if (QUARTO_RECTS.some((r) => inside(r, x, z, 0.05))) return { zone: "quarto", window: glass };
  if (inside(SAGUAO, x, z, 0.05)) return { zone: "saguao", window: 0 };
  if (inside(CORREDOR, x, z, 0.1)) return { zone: "corredor", window: 0 };
  // fora de qualquer cômodo (no vão de uma porta): o mais perto entre corredor e saguão
  return { zone: z < CORREDOR.maxZ ? "corredor" : "saguao", window: 0 };
}

/** As camadas que têm mapa de som (as outras, como a sala cinza dos testes, não têm trilha). */
const MAPPED: Record<string, (x: number, z: number) => Hearing> = { hotel: hotelZone, ala: alaZone };

/** A zona do ouvido na camada `layer`; `null` numa camada sem mapa de som. */
export function hearingAt(layer: string, x: number, z: number): Hearing | null {
  const zoneOf = MAPPED[layer];
  if (!zoneOf) return null;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { zone: layer === "ala" ? "saguao" : "portaria", window: 0 };
  return zoneOf(x, z);
}
