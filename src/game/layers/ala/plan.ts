import type { Box2 } from "../../world/collision";
import type { Place, PlaceGraph } from "../../world/places";
import type { SurfaceZone } from "../../world/surfaces";
import type { SaveV1 } from "../../save/schema";

/**
 * A planta da ala dos quartos (Episódio 2, spec `2026-12-06-episodio-2-design.md` §2; E1). Coordenadas próprias da
 * camada (norte −z): o saguão nasce ao sul, com a porta para a portaria em z = 0; o corredor corre de leste a oeste ao
 * norte dele; os quartos 7–10 ficam ao norte do corredor, o 11 ao sul (a leste do saguão), o 12 no fim leste; a sala de
 * leitura no fim oeste. A sacada liga a janela do 11 (parede leste) à do 12 (parede sul).
 *
 * ```
 *   ┌[leitura]┐┌──7──┬──8──┬──9──┬─10──┐
 *   │         ├┘─────┴─────┴─────┴─────┴──corredor──┐┌───12───┐
 *   └─────────┘   ┌──── saguão ────┐┌──11──┐ sacada │└────────┘
 *                 └─────[porta]────┘└──────┘═════════
 * ```
 */

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
export const WALL = 0.16;
export const H = { saguao: 3.4, corredor: 2.5, quarto: 2.7, leitura: 3.2 } as const;

export const SAGUAO: Rect = { minX: -3, maxX: 3, minZ: -6, maxZ: 0 };
export const CORREDOR: Rect = { minX: -7, maxX: 7, minZ: -7.3, maxZ: -6 };
const north = (x0: number): Rect => ({ minX: x0, maxX: x0 + 3.2, minZ: -11.3, maxZ: -7.3 });
export const QUARTOS: Record<"7" | "8" | "9" | "10" | "11" | "12", Rect> = {
  "7": north(-7),
  "8": north(-3.8),
  "9": north(-0.6),
  "10": north(2.6),
  "11": { minX: 3.4, maxX: 6.6, minZ: -6, maxZ: -2 },
  "12": { minX: 7, maxX: 10.2, minZ: -8.9, maxZ: -4.9 },
};
export const SACADA: Rect = { minX: 6.6, maxX: 10.2, minZ: -4.9, maxZ: -4.0 };
export const LEITURA: Rect = { minX: -11.5, maxX: -7, minZ: -9.5, maxZ: -5 };

/** Portas (vãos) e janelas que viram passagem: centro e largura no lado dado de um retângulo. */
export type Gap = { side: "n" | "s" | "e" | "w"; at: number; w: number };
const DOOR = 0.9;
/** Vãos de cada cômodo (as portas dos quartos dão para o corredor; o 12, para o fim leste dele). */
export type AlaRoomId = "saguao" | "corredor" | "q7" | "q8" | "q9" | "q10" | "q11" | "q12" | "sacada" | "leitura";
export type AlaRoom = { id: AlaRoomId; rect: Rect; h: number; gaps: Gap[] };
const doorOf = (n: "7" | "8" | "9" | "10") => (QUARTOS[n].minX + QUARTOS[n].maxX) / 2;
export const ALA_ROOMS: AlaRoom[] = [
  { id: "saguao", rect: SAGUAO, h: H.saguao, gaps: [{ side: "s", at: 0, w: 1.2 }, { side: "n", at: 0, w: 1.2 }] },
  {
    id: "corredor",
    rect: CORREDOR,
    h: H.corredor,
    gaps: [
      ...(["7", "8", "9", "10"] as const).map((n) => ({ side: "n" as const, at: doorOf(n), w: DOOR })),
      { side: "s", at: 0, w: 1.2 },
      { side: "s", at: 5, w: DOOR },
      { side: "e", at: -6.65, w: DOOR },
      { side: "w", at: -6.65, w: 1.1 },
    ],
  },
  ...(["7", "8", "9", "10"] as const).map((n) => ({ id: `q${n}` as AlaRoomId, rect: QUARTOS[n], h: H.quarto, gaps: [{ side: "s" as const, at: doorOf(n), w: DOOR }] })),
  { id: "q11", rect: QUARTOS["11"], h: H.quarto, gaps: [{ side: "n", at: 5, w: DOOR }, { side: "e", at: -4.45, w: 0.8 }] },
  { id: "q12", rect: QUARTOS["12"], h: H.quarto, gaps: [{ side: "w", at: -6.65, w: DOOR }, { side: "s", at: 8.6, w: 0.8 }] },
  { id: "sacada", rect: SACADA, h: H.quarto, gaps: [{ side: "w", at: -4.45, w: 0.8 }, { side: "n", at: 8.6, w: 0.8 }] },
  { id: "leitura", rect: LEITURA, h: H.leitura, gaps: [{ side: "e", at: -6.65, w: 1.1 }] },
];
const GAPS = ALA_ROOMS;

/** As quatro paredes de um retângulo como caixas, com os vãos abertos. */
export function wallsOf(r: Rect, gaps: readonly Gap[], t = WALL): Box2[] {
  const out: Box2[] = [];
  const run = (side: Gap["side"], from: number, to: number, fixed: number) => {
    const cuts = gaps.filter((g) => g.side === side).map((g) => [g.at - g.w / 2, g.at + g.w / 2] as const).sort((a, b) => a[0] - b[0]);
    let a = from;
    const push = (lo: number, hi: number) => {
      if (hi - lo < 1e-3) return;
      if (side === "n" || side === "s") out.push({ minX: lo, maxX: hi, minZ: fixed - t / 2, maxZ: fixed + t / 2 });
      else out.push({ minX: fixed - t / 2, maxX: fixed + t / 2, minZ: lo, maxZ: hi });
    };
    for (const [lo, hi] of cuts) {
      push(a, Math.max(a, lo));
      a = Math.max(a, hi);
    }
    push(a, to);
  };
  run("n", r.minX, r.maxX, r.minZ);
  run("s", r.minX, r.maxX, r.maxZ);
  run("w", r.minZ, r.maxZ, r.minX);
  run("e", r.minZ, r.maxZ, r.maxX);
  return out;
}

/** O que ocupa o chão (camas, poltronas, estantes): caixas de colisão dos móveis, ao lado das paredes. */
const bed = (r: Rect): Box2 => ({ minX: r.minX + 0.2, maxX: r.minX + 1.6, minZ: r.minZ + 0.2, maxZ: r.minZ + 2.2 });
export const FURNITURE: Box2[] = [
  bed(QUARTOS["9"]),
  bed(QUARTOS["10"]),
  { minX: QUARTOS["11"].minX + 0.2, maxX: QUARTOS["11"].minX + 1.6, minZ: QUARTOS["11"].maxZ - 2.2, maxZ: QUARTOS["11"].maxZ - 0.2 },
  { minX: QUARTOS["12"].maxX - 1.6, maxX: QUARTOS["12"].maxX - 0.2, minZ: QUARTOS["12"].minZ + 0.2, maxZ: QUARTOS["12"].minZ + 2.2 },
  // sala de leitura: estantes nas paredes norte e oeste, a mesa no meio-leste
  { minX: LEITURA.minX + 0.1, maxX: LEITURA.maxX - 0.6, minZ: LEITURA.minZ + 0.1, maxZ: LEITURA.minZ + 0.45 },
  { minX: LEITURA.minX + 0.1, maxX: LEITURA.minX + 0.45, minZ: LEITURA.minZ + 0.5, maxZ: LEITURA.maxZ - 0.2 },
  { minX: -9.2, maxX: -8.2, minZ: -7.6, maxZ: -6.9 },
  // saguão: o piano a oeste, os sofás cobertos a leste
  { minX: SAGUAO.minX + 0.3, maxX: SAGUAO.minX + 1.8, minZ: SAGUAO.minZ + 0.4, maxZ: SAGUAO.minZ + 1.3 },
  { minX: SAGUAO.maxX - 1.1, maxX: SAGUAO.maxX - 0.3, minZ: -4.2, maxZ: -2.2 },
];

/** Folha fechada num vão (a espessura da parede): as portas 7 e 8 (trancadas), a do 12 (corrente) e a janela do 12. */
const leafX = (x: number, z: number, w: number): Box2 => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - WALL / 2, maxZ: z + WALL / 2 });
const leafZ = (x: number, z: number, w: number): Box2 => ({ minX: x - WALL / 2, maxX: x + WALL / 2, minZ: z - w / 2, maxZ: z + w / 2 });
const mid = (r: Rect) => (r.minX + r.maxX) / 2;
/** As portas 7 e 8 nunca abrem neste episódio (maçaneta gira em falso). */
export const DOORS_SHUT: Box2[] = [leafX(mid(QUARTOS["7"]), CORREDOR.minZ, DOOR), leafX(mid(QUARTOS["8"]), CORREDOR.minZ, DOOR)];
export const DOOR12_BOX: Box2 = leafZ(QUARTOS["12"].minX, -6.65, DOOR);
export const WINDOW12_BOX: Box2 = leafX(8.6, QUARTOS["12"].maxZ, 0.8);

/** Poltronas (E2): canto do 9, 10 e 11 junto da janela/porta, a cadeira do 12 e a poltrona funda da sala de leitura. */
export type Seat = { x: number; z: number; ry: number; kind: "poltrona" | "cadeira" };
export const SEATS: Seat[] = [
  { x: QUARTOS["9"].maxX - 0.5, z: QUARTOS["9"].minZ + 0.6, ry: -2.4, kind: "poltrona" },
  { x: QUARTOS["10"].maxX - 0.5, z: QUARTOS["10"].minZ + 0.6, ry: -2.4, kind: "poltrona" },
  { x: QUARTOS["11"].maxX - 0.55, z: QUARTOS["11"].maxZ - 0.55, ry: -0.8, kind: "poltrona" },
  { x: QUARTOS["12"].minX + 0.5, z: QUARTOS["12"].minZ + 0.5, ry: 2.4, kind: "cadeira" },
  { x: LEITURA.minX + 1.0, z: LEITURA.maxZ - 1.9, ry: 1.2, kind: "poltrona" },
];
const seatBox = (s: Seat): Box2 => {
  const r = s.kind === "poltrona" ? 0.4 : 0.26;
  return { minX: s.x - r, maxX: s.x + r, minZ: s.z - r, maxZ: s.z + r };
};

export const ALA_COLLIDERS: Box2[] = [...GAPS.flatMap((g) => wallsOf(g.rect, g.gaps)), ...FURNITURE, ...DOORS_SHUT, ...SEATS.map(seatBox)];

const dir = (x: number, z: number) => {
  const l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
};
const P = (id: string, x: number, z: number, fx: number, fz: number, pitch: number, name: string, extra: Partial<Place> = {}): Place => ({
  id,
  x,
  z,
  face: dir(fx, fz),
  pitch,
  name,
  ...extra,
});

/** O 12 abre pela sacada só depois da viagem (a janela entreaberta, `janela12:entreaberta`). */
export const WINDOW12_FLAG = "janela12:entreaberta";
/** A corrente do 12 solta por dentro (quem entrou pela janela a solta; dali a porta abre). */
export const DOOR12_FLAG = "porta12:aberta";
const window12Shut = (s: SaveV1) => s.flags[WINDOW12_FLAG] !== true;

/** O que fecha o 12 pelo estado do save (a camada soma isso às paredes a cada mudança; andar livre não atravessa). */
export function alaBlockers(s: SaveV1): Box2[] {
  const out: Box2[] = [];
  if (s.flags[DOOR12_FLAG] !== true) out.push(DOOR12_BOX);
  if (window12Shut(s)) out.push(WINDOW12_BOX);
  return out;
}

export const ALA_PLACES: Record<string, Place> = {
  "saguao-entrada": P("saguao-entrada", 0, -0.7, 0, -1, -0.05, "a porta da portaria"),
  saguao: P("saguao", 0.4, -3.2, -0.3, -1, -0.05, "o saguão"),
  "corredor-oeste": P("corredor-oeste", -5.4, -6.65, -1, 0, -0.05, "o corredor (oeste)"),
  "corredor-meio": P("corredor-meio", 0, -6.65, 1, 0, -0.05, "o corredor"),
  "corredor-leste": P("corredor-leste", 5.0, -6.65, 1, 0, -0.05, "o corredor (leste)"),
  "porta-9": P("porta-9", 1.0, -6.65, 0, -1, -0.05, "a porta do 9"),
  "porta-10": P("porta-10", 4.2, -6.65, 0, -1, -0.05, "a porta do 10"),
  "porta-7": P("porta-7", -5.4, -6.75, 0, -1, -0.05, "a porta do 7"),
  "porta-8": P("porta-8", -2.2, -6.75, 0, -1, -0.05, "a porta do 8"),
  "porta-12": P("porta-12", 6.4, -6.65, 1, 0, -0.05, "a porta do 12"),
  "quarto-9": P("quarto-9", 1.0, -8.4, -0.6, -1, -0.2, "o quarto 9"),
  "quarto-10": P("quarto-10", 4.2, -8.4, -0.6, -1, -0.2, "o quarto 10"),
  "quarto-11": P("quarto-11", 5.6, -4.6, 1, 0.2, -0.15, "o quarto 11"),
  // dentro do 12, logo atrás da porta: só com a corrente solta (o 12 em si se alcança também pela janela)
  "quarto-12-porta": P("quarto-12-porta", 7.5, -6.65, 1, 0, -0.1, "dentro do 12", { hidden: true, locked: (s) => s.flags[DOOR12_FLAG] !== true }),
  "quarto-12": P("quarto-12", 8.2, -6.3, 0.3, -1, -0.2, "o quarto 12", { locked: (s) => s.flags[DOOR12_FLAG] !== true && window12Shut(s) }),
  "cabeceira-9": P("cabeceira-9", 1.85, -9.9, -0.3, -1, -0.45, "a cabeceira do 9"),
  "cabeceira-10": P("cabeceira-10", 5.05, -9.9, -0.3, -1, -0.45, "a cabeceira do 10"),
  "cabeceira-11": P("cabeceira-11", 5.85, -3.3, -0.3, 1, -0.45, "a cabeceira do 11"),
  "cabeceira-12": P("cabeceira-12", 9.25, -5.65, 0.5, -1, -0.45, "a cabeceira do 12", { locked: (s) => s.flags[DOOR12_FLAG] !== true && window12Shut(s) }),
  sacada: P("sacada", 7.4, -4.45, 1, 0, -0.1, "a sacada"),
  "sacada-12": P("sacada-12", 8.6, -4.45, 0, -1, -0.1, "a janela do 12"),
  leitura: P("leitura", -8.0, -6.65, -1, -0.4, -0.1, "a sala de leitura"),
  "leitura-mesa": P("leitura-mesa", -9.7, -6.35, 0.6, -0.8, -0.35, "a mesa de leitura"),
};

const EDGES: Record<string, string[]> = {};
const join = (a: string, b: string) => {
  EDGES[a] = [...(EDGES[a] ?? []), b];
  EDGES[b] = [...(EDGES[b] ?? []), a];
};
join("saguao-entrada", "saguao");
join("saguao", "corredor-meio");
join("corredor-meio", "corredor-oeste");
join("corredor-meio", "corredor-leste");
join("corredor-meio", "porta-8");
join("corredor-oeste", "porta-7");
join("corredor-oeste", "porta-8");
join("corredor-oeste", "leitura");
join("leitura", "leitura-mesa");
join("corredor-meio", "porta-9");
join("porta-9", "quarto-9");
join("porta-9", "porta-10");
join("porta-10", "quarto-10");
join("porta-10", "corredor-leste");
join("corredor-leste", "quarto-11");
join("corredor-leste", "porta-12");
join("porta-12", "quarto-12-porta");
join("quarto-12-porta", "quarto-12");
join("quarto-11", "sacada");
join("quarto-9", "cabeceira-9");
join("quarto-10", "cabeceira-10");
join("quarto-11", "cabeceira-11");
join("quarto-12", "cabeceira-12");
join("sacada", "sacada-12");
join("sacada-12", "quarto-12");

export const ALA_GRAPH: PlaceGraph = { places: ALA_PLACES, edges: EDGES };

export const ALA_SURFACES: SurfaceZone[] = [
  { box: CORREDOR, surface: "tapete" },
  ...(["9", "10", "11", "12"] as const).map((n) => ({ box: QUARTOS[n], surface: "madeira" as const })),
  { box: SACADA, surface: "granilite" },
  { box: LEITURA, surface: "madeira" },
];
