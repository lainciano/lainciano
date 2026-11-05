import { BASEMENT_DOOR, NORTH_DOOR, ROOM, SOUTH_DOOR } from "../places";

/**
 * Peças de parede da Antessala (B11): onde cada uma pousa e que tamanho tem, em coordenadas de MUNDO (a sala é centrada
 * na origem; x para leste, z para o sul). Dados puros, sem three: a cena monta nestas poses, o teste prova que cabem nas
 * paredes sem tocar os vãos nem umas nas outras, e as tarefas seguintes (B16 as interações, B18 a corda do relógio e o
 * Porão, B19 o leitor e a caneca, B20 os documentos do quadro) leem daqui.
 *
 * Quadro local de cada peça: origem no CENTRO da peça na parede, +z para a sala, +x à direita de quem olha a peça, +y para cima.
 * Na parede norte a frente é +z (ry = 0); na sul, a placa gira meia volta (ry = π); a folha do Porão olha para o oeste
 * (ry = −π/2: o +x local é o sul, o lado do puxador).
 */

type Pose = { x: number; y: number; z: number; ry: number };

/** Folga entre a parede e o fundo da peça (evita o plano coincidente). */
const GAP = 0.002;

/* ------------------------------------------------------------------ relógio de parede */

/** Relógio de pêndulo de parede (regulador): 36 cm de largura, 86 cm do pé do soquete à ponta do coroamento. A origem é o CENTRO da base (y = 0 no pé do soquete). */
export const CLOCK_SIZE = { w: 0.36, h: 0.9, d: 0.13, below: 0.036 } as const;
export const CLOCK_AT: Pose = { x: -1.0, y: 1.3, z: ROOM.minZ + GAP, ry: 0 };

/* ------------------------------------------------------------------ quadro de cortiça */

/** Moldura de carvalho de 80 × 60 cm e 3,2 cm de fundo; a cortiça fica 1,6 cm para dentro da frente. A origem é o CENTRO do quadro. */
export const CORKBOARD = { w: 0.8, h: 0.6, bar: 0.03, depth: 0.032, corkZ: 0.016 } as const;
export const CORKBOARD_AT: Pose = { x: -1.78, y: 1.5, z: ROOM.minZ + GAP, ry: 0 };
/** Área da cortiça (dentro da moldura). */
export const CORK_INNER = { w: CORKBOARD.w - 2 * CORKBOARD.bar, h: CORKBOARD.h - 2 * CORKBOARD.bar } as const;

/** Um retângulo pregado no quadro: centro (x, y) no quadro local, tamanho e giro (graus, anti-horário). */
export type BoardRect = { id: string; x: number; y: number; w: number; h: number; rot: number };

/** Recortes e fotos que já estão no quadro (pintados na cortiça): a prévia dos projetos (bíblia §7, 9). */
export const CORKBOARD_PAPERS: readonly (BoardRect & { kind: "foto" | "recorte" })[] = [
  { id: "foto-a", kind: "foto", x: -0.25, y: 0.11, w: 0.09, h: 0.105, rot: -6 },
  { id: "recorte-b", kind: "recorte", x: -0.115, y: 0.15, w: 0.11, h: 0.07, rot: 3 },
  { id: "foto-c", kind: "foto", x: -0.285, y: -0.085, w: 0.07, h: 0.085, rot: 8 },
  { id: "recorte-d", kind: "recorte", x: -0.13, y: -0.07, w: 0.12, h: 0.15, rot: -2 },
];

/**
 * Lugares para os documentos achados (B20 prega aqui, na ordem em que o visitante os acha): cortiça limpa com o furo de
 * alfinete no topo. Mesmo quadro local do quadro.
 */
export const CORKBOARD_SLOTS: readonly BoardRect[] = [
  { id: "slot-1", x: 0.06, y: 0.125, w: 0.12, h: 0.15, rot: 4 },
  { id: "slot-2", x: 0.215, y: 0.105, w: 0.1, h: 0.13, rot: -5 },
  { id: "slot-3", x: 0.09, y: -0.1, w: 0.13, h: 0.1, rot: -3 },
  { id: "slot-4", x: 0.255, y: -0.1, w: 0.09, h: 0.11, rot: 6 },
];

/** Alfinetes (no topo de cada recorte e de cada lugar) e o barbante vermelho que passa por eles, na ordem. */
export const CORKBOARD_PINS: readonly { id: string; x: number; y: number; color: "ocre" | "osso" }[] = [
  { id: "foto-a", x: -0.25, y: 0.155, color: "ocre" },
  { id: "recorte-b", x: -0.115, y: 0.178, color: "osso" },
  { id: "slot-1", x: 0.06, y: 0.195, color: "ocre" },
  { id: "slot-2", x: 0.215, y: 0.165, color: "osso" },
  { id: "slot-4", x: 0.255, y: -0.045, color: "ocre" },
  { id: "slot-3", x: 0.09, y: -0.053, color: "osso" },
  { id: "recorte-d", x: -0.13, y: 0.0, color: "ocre" },
  { id: "foto-c", x: -0.285, y: -0.042, color: "osso" },
];
export const CORKBOARD_THREAD: readonly string[] = CORKBOARD_PINS.map((p) => p.id);

/* ------------------------------------------------------------------ placa e leitor */

/** Placa "lainciano · camada 01": chapa de latão de 40 × 12,5 cm e 6 mm, na parede sul à direita de quem entra. A origem é o CENTRO da chapa. */
export const PLAQUE = { w: 0.4, h: 0.125, t: 0.006 } as const;
export const PLAQUE_AT: Pose = { x: 1.32, y: 1.5825, z: ROOM.maxZ - GAP, ry: Math.PI };

/** Leitor de cartão ao lado da porta norte: caixa de 8,5 × 14 × 2 cm. A origem é o CENTRO da caixa. */
export const READER = { w: 0.085, h: 0.14, d: 0.02 } as const;
export const READER_AT: Pose = { x: 0.86, y: 1.25, z: ROOM.minZ + GAP, ry: 0 };

/* ------------------------------------------------------------------ folha do Porão */

/**
 * Folha da porta do Porão: 71,6 × 192,4 cm e 3,8 cm de madeira, DENTRO do vão (a face da frente 2 cm atrás do plano da parede,
 * 2 mm de folga de cada lado e 17 mm de fresta embaixo, que dá no escuro). A origem é o CENTRO do pé da folha; o +x local é o sul.
 */
export const BASEMENT_LEAF = { w: 0.716, h: BASEMENT_DOOR.top - 0.04 - 0.004 - 0.032, t: 0.038, gapBottom: 0.032 } as const;
/** Planta da folha (montantes, travessas, almofadas): larguras em metros. O modelo ergue as almofadas 8 mm da face, com `PANEL_MARGIN` de margem até a travessa. */
export const LEAF_PLAN = { stile: 0.1, mullion: 0.07, railBottom: 0.2, railMid: [1.3, 1.4] as const, railTop: 0.12, panelMargin: 0.012, panelRise: 0.008 } as const;
export const BASEMENT_LEAF_AT: Pose = { x: BASEMENT_DOOR.wallX + 0.04, y: BASEMENT_LEAF.gapBottom, z: (BASEMENT_DOOR.z0 + BASEMENT_DOOR.z1) / 2, ry: -Math.PI / 2 };

/* ------------------------------------------------------------------ pegadas na parede (para o teste) */

/** Retângulo que a peça ocupa no plano da parede: `u0..u1` ao longo dela (x na norte e na sul), `y0..y1` a altura. */
export type WallFootprint = { id: string; wall: "n" | "s"; u0: number; u1: number; y0: number; y1: number };

export const WALL_FOOTPRINTS: readonly WallFootprint[] = [
  { id: "relogio", wall: "n", u0: CLOCK_AT.x - CLOCK_SIZE.w / 2, u1: CLOCK_AT.x + CLOCK_SIZE.w / 2, y0: CLOCK_AT.y - CLOCK_SIZE.below, y1: CLOCK_AT.y + CLOCK_SIZE.h },
  { id: "quadro", wall: "n", u0: CORKBOARD_AT.x - CORKBOARD.w / 2, u1: CORKBOARD_AT.x + CORKBOARD.w / 2, y0: CORKBOARD_AT.y - CORKBOARD.h / 2, y1: CORKBOARD_AT.y + CORKBOARD.h / 2 },
  { id: "leitor", wall: "n", u0: READER_AT.x - READER.w / 2, u1: READER_AT.x + READER.w / 2, y0: READER_AT.y - READER.h / 2, y1: READER_AT.y + READER.h / 2 },
  { id: "placa", wall: "s", u0: PLAQUE_AT.x - PLAQUE.w / 2, u1: PLAQUE_AT.x + PLAQUE.w / 2, y0: PLAQUE_AT.y - PLAQUE.h / 2, y1: PLAQUE_AT.y + PLAQUE.h / 2 },
];

/** Batente de ferro de cada porta com a aba sobre o reboco (6 cm de montante + 3,5 cm de aba): o vão ocupado, em x. */
export const DOOR_FRAME_X = {
  n: { u0: NORTH_DOOR.x0 - 0.035, u1: NORTH_DOOR.x1 + 0.035 },
  s: { u0: SOUTH_DOOR.x0 - 0.035, u1: SOUTH_DOOR.x1 + 0.035 },
} as const;

/** Ponto (x, y) do quadro local sobre a cortiça, em MUNDO (a B20 prega os documentos aqui; z é a face da cortiça). */
export function corkboardPoint(x: number, y: number): { x: number; y: number; z: number } {
  return { x: CORKBOARD_AT.x + x, y: CORKBOARD_AT.y + y, z: CORKBOARD_AT.z + CORKBOARD.corkZ };
}
