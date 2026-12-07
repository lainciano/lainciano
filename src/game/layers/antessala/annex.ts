import type { Box2, Vec2 } from "../../world/collision";
import type { Place, PlaceGraph } from "../../world/places";
import type { SurfaceZone } from "../../world/surfaces";
import { ANTESSALA_GRAPH, ANTESSALA_PLACES, BASEMENT_DOOR, FURNITURE_COLLIDERS, ROOM, SOUTH_DOOR, SURFACES } from "./places";

/**
 * O resto do térreo do Episódio 1 (spec do episódio §2), em volta da portaria (a sala que esta camada já monta):
 * a **copa do vigia** a leste, pelo vão que era a porta do Porão, e a **varanda da frente** ao sul, pela porta do pátio.
 * Metros, no mesmo referencial da portaria (x leste, z sul). As paredes ganham vãos nas duas portas; a porta norte
 * continua fechada (abre no fim do episódio). Lógica pura: a cena monta nestas medidas e o teste prova lugares, folga
 * e caminhos com o raio do jogador.
 *
 *            ┌──────── portaria ────────┐┌── copa ──┐
 *            │                          ║│ gel. filtro│
 *            │                 porta-porão     pia  │
 *            │                          ║│ mesa  fogão│
 *            └────────[ porta sul ]─────┘└──────────┘
 *            ┌──────── varanda ─────────┐
 *            │ cadeira   cinzeiro        │
 *            └──────────[degraus]────────┘
 */

const WALL = 0.2;
const OUT = 0.3;

export const COPA = { minX: ROOM.maxX + WALL, maxX: ROOM.maxX + WALL + 2.2, minZ: -0.6, maxZ: 2.4, h: 2.6 } as const;
export const VARANDA = { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.maxZ + WALL, maxZ: ROOM.maxZ + WALL + 2.2, h: 2.7 } as const;

/**
 * Copa (F3, 06/12): a cozinhinha dos funcionários, montada como um lugar que alguém usa de vez em quando. Na parede leste
 * o balcão de pia (gabinete pintado, tampo de fórmica, cuba de inox sob a janela) e, encostado no canto sudeste, o fogão
 * de quatro bocas com o botijão ao lado; no canto nordeste o filtro de barro no suporte, com o armário aéreo por cima;
 * no canto noroeste a geladeira velha; a mesa de fórmica com duas cadeiras de ferro encostada na parede sul.
 */
export const COPA_COUNTER = { x0: COPA.maxX - 0.57, x1: COPA.maxX, z0: -0.08, z1: 1.72, top: 0.88 } as const;
/** Fogão de 4 bocas (frente para oeste); `burner` é a boca da frente do lado norte (a da chaleira e da chama do café). */
export const COPA_STOVE = { x0: COPA.maxX - 0.58, x1: COPA.maxX, z0: 1.8, z1: 2.32, top: 0.86, burner: { x: COPA.maxX - 0.405, z: 1.935 } } as const;
/** Botijão de gás (P13) no chão, entre o fogão e a mesa. */
export const COPA_GAS = { x: 3.86, z: 2.2, r: 0.17 } as const;
export const COPA_FILTER = { x0: COPA.maxX - 0.45, x1: COPA.maxX, z0: COPA.minZ, z1: COPA.minZ + 0.45 } as const;
/** Armário aéreo na parede leste, por cima do filtro e do começo do balcão (acima da cabeça: sem colisão). */
export const COPA_WALL_CABINET = { x0: COPA.maxX - 0.33, x1: COPA.maxX, z0: COPA.minZ + 0.02, z1: 0.52, y0: 1.5, y1: 2.15 } as const;
/** Geladeira velha no canto noroeste, frente para o sul. */
export const COPA_FRIDGE = { x0: COPA.minX + 0.03, x1: COPA.minX + 0.63, z0: COPA.minZ + 0.02, z1: COPA.minZ + 0.66 } as const;
export const COPA_TABLE = { x0: 2.6, x1: 3.36, z0: COPA.maxZ - 0.59, z1: COPA.maxZ - 0.01 } as const;
/** As cadeiras: uma puxada (alguém sentou e saiu), outra meio enfiada debaixo da mesa. */
export const COPA_CHAIRS = [
  { x0: 2.9, x1: 3.28, z0: 1.36, z1: 1.76 },
  { x0: 2.62, x1: 3.0, z0: 1.7, z1: 2.08 },
] as const;
/** Janela alta da copa (parede leste): dá para o muro de tijolo e um pedaço de céu. */
export const COPA_WINDOW = { z0: 0.6, z1: 1.4, sill: 1.55, top: 2.2, wallX: COPA.maxX } as const;

/** Varanda: cadeira de palha virada para o vale, cinzeiro de pé, tigela d'água; degraus no meio do lado sul. */
export const PORCH_CHAIR = { x0: -2.1, x1: -1.55, z0: 3.95, z1: 4.55 } as const;
export const PORCH_ASHTRAY = { x: -0.95, z: 4.4, r: 0.12 } as const;
export const PORCH_BOWL = { x: 0.95, z: 3.1 } as const;
export const PORCH_STEPS = { x0: -0.6, x1: 0.6 } as const;
/** Colunas da varanda (o telhado apoia nelas); o guarda-corpo corre entre elas. */
export const PORCH_POSTS: readonly Vec2[] = [
  { x: VARANDA.minX + 0.12, z: VARANDA.maxZ - 0.12 },
  { x: PORCH_STEPS.x0 - 0.1, z: VARANDA.maxZ - 0.12 },
  { x: PORCH_STEPS.x1 + 0.1, z: VARANDA.maxZ - 0.12 },
  { x: VARANDA.maxX - 0.12, z: VARANDA.maxZ - 0.12 },
];

const dir = (x: number, z: number) => {
  const l = Math.hypot(x, z);
  return { x: x / l, z: z / l };
};
const toward = (x: number, z: number, tx: number, tz: number) => dir(tx - x, tz - z);
const P = (id: string, x: number, z: number, face: Vec2, pitch: number, name: string): Place => ({ id, x, z, face, pitch, name });

const cx = (COPA.minX + COPA.maxX) / 2;
export const ANNEX_PLACES: Record<string, Place> = {
  copa: P("copa", cx - 0.25, 0.9, toward(cx - 0.25, 0.9, COPA.maxX, 1.0), -0.12, "a copa"),
  "copa-filtro": P("copa-filtro", COPA.maxX - 0.88, -0.05, toward(COPA.maxX - 0.88, -0.05, COPA.maxX - 0.2, COPA.minZ + 0.2), -0.25, "o filtro"),
  // o id fica (o jogo e o save o usam); o lugar agora é diante do fogão
  "copa-fogareiro": P("copa-fogareiro", 3.72, 1.62, toward(3.72, 1.62, COPA_STOVE.burner.x, (COPA_STOVE.z0 + COPA_STOVE.z1) / 2), -0.45, "o fogão"),
  varanda: P("varanda", 0, VARANDA.minZ + 0.6, dir(0, 1), -0.05, "a varanda"),
  "varanda-cadeira": P("varanda-cadeira", -1.3, VARANDA.minZ + 0.9, toward(-1.3, VARANDA.minZ + 0.9, -1.8, 4.6), -0.15, "a cadeira"),
  "varanda-degraus": P("varanda-degraus", 0.2, VARANDA.maxZ - 0.35, dir(0, 1), -0.1, "os degraus"),
};

const box = (b: { x0: number; x1: number; z0: number; z1: number }): Box2 => ({ minX: b.x0, maxX: b.x1, minZ: b.z0, maxZ: b.z1 });

/** Paredes do térreo com os vãos das portas abertas (copa, varanda); a porta norte fechada. */
export const HOTEL_WALLS: Box2[] = [
  // portaria
  { minX: ROOM.minX - OUT, maxX: COPA.maxX + OUT, minZ: ROOM.minZ - OUT, maxZ: ROOM.minZ },
  { minX: ROOM.minX - OUT, maxX: ROOM.minX, minZ: ROOM.minZ, maxZ: ROOM.maxZ + WALL },
  { minX: ROOM.maxX, maxX: COPA.minX, minZ: ROOM.minZ, maxZ: BASEMENT_DOOR.z0 },
  { minX: ROOM.maxX, maxX: COPA.minX, minZ: BASEMENT_DOOR.z1, maxZ: ROOM.maxZ + WALL },
  { minX: ROOM.minX - OUT, maxX: SOUTH_DOOR.x0, minZ: ROOM.maxZ, maxZ: ROOM.maxZ + WALL },
  { minX: SOUTH_DOOR.x1, maxX: COPA.maxX + OUT, minZ: ROOM.maxZ, maxZ: ROOM.maxZ + WALL },
  // copa
  { minX: COPA.minX, maxX: COPA.maxX + OUT, minZ: COPA.minZ - OUT, maxZ: COPA.minZ },
  { minX: COPA.minX, maxX: COPA.maxX + OUT, minZ: COPA.maxZ, maxZ: COPA.maxZ + OUT },
  { minX: COPA.maxX, maxX: COPA.maxX + OUT, minZ: COPA.minZ, maxZ: COPA.maxZ },
  // varanda: guarda-corpo dos lados e na frente (os degraus levam ao jardim, fora do episódio)
  { minX: VARANDA.minX - OUT, maxX: VARANDA.minX, minZ: VARANDA.minZ, maxZ: VARANDA.maxZ + OUT },
  { minX: VARANDA.maxX, maxX: VARANDA.maxX + OUT, minZ: VARANDA.minZ, maxZ: VARANDA.maxZ + OUT },
  { minX: VARANDA.minX - OUT, maxX: VARANDA.maxX + OUT, minZ: VARANDA.maxZ, maxZ: VARANDA.maxZ + OUT },
];

export const ANNEX_FURNITURE: Box2[] = [
  box(COPA_COUNTER),
  box(COPA_STOVE),
  { minX: COPA_GAS.x - COPA_GAS.r, maxX: COPA_GAS.x + COPA_GAS.r, minZ: COPA_GAS.z - COPA_GAS.r, maxZ: COPA_GAS.z + COPA_GAS.r },
  box(COPA_FILTER),
  box(COPA_FRIDGE),
  box(COPA_TABLE),
  ...COPA_CHAIRS.map(box),
  box(PORCH_CHAIR),
  { minX: PORCH_ASHTRAY.x - PORCH_ASHTRAY.r, maxX: PORCH_ASHTRAY.x + PORCH_ASHTRAY.r, minZ: PORCH_ASHTRAY.z - PORCH_ASHTRAY.r, maxZ: PORCH_ASHTRAY.z + PORCH_ASHTRAY.r },
  ...PORCH_POSTS.map((p) => ({ minX: p.x - 0.07, maxX: p.x + 0.07, minZ: p.z - 0.07, maxZ: p.z + 0.07 })),
];

export const HOTEL_COLLIDERS: Box2[] = [...HOTEL_WALLS, ...FURNITURE_COLLIDERS, ...ANNEX_FURNITURE];

const PLACES: Record<string, Place> = { ...ANTESSALA_PLACES, ...ANNEX_PLACES };
const join = (edges: Record<string, string[]>, a: string, b: string) => {
  edges[a] = [...(edges[a] ?? []), b];
  edges[b] = [...(edges[b] ?? []), a];
};
const EDGES: Record<string, string[]> = Object.fromEntries(Object.entries(ANTESSALA_GRAPH.edges).map(([k, v]) => [k, [...v]]));
join(EDGES, "porta-porao", "copa");
join(EDGES, "copa", "copa-filtro");
join(EDGES, "copa", "copa-fogareiro");
join(EDGES, "copa-filtro", "copa-fogareiro");
join(EDGES, "entrada", "varanda");
join(EDGES, "varanda", "varanda-cadeira");
join(EDGES, "varanda", "varanda-degraus");
join(EDGES, "varanda-cadeira", "varanda-degraus");

export const HOTEL_GRAPH: PlaceGraph = { places: PLACES, edges: EDGES };

export const HOTEL_SURFACES: SurfaceZone[] = [
  { box: { minX: VARANDA.minX, maxX: VARANDA.maxX, minZ: VARANDA.minZ, maxZ: VARANDA.maxZ }, surface: "madeira" },
  ...SURFACES,
];
