import { describe, expect, it } from "vitest";
import { segmentClear, type Box2 } from "../../world/collision";
import { pathBetween } from "../../world/places";
import { placesWithinReach, REACH_FLOOR } from "../../world/reach";
import { surfaceAt } from "../../world/surfaces";
import { initialSave } from "../../save/schema";
import {
  ANTESSALA_GRAPH,
  ANTESSALA_PLACES,
  COAT_RACK_AT,
  COUNTER,
  COUNTER_RETURN,
  FURNITURE_COLLIDERS,
  LOOSE_BOARD,
  OBJECT_ANCHORS,
  PLACE_CLEARANCE,
  PLAYER_RADIUS,
  RUG,
  SIDE_TABLE,
  SOFA,
  SURFACES,
  WALL_COLLIDERS,
  windowLightAt,
} from "./places";

const NO_BOUNDS: Box2 = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };
const COLLIDERS = [...WALL_COLLIDERS, ...FURNITURE_COLLIDERS];

/** Distância entre duas caixas no chão (0 se encostam ou se cruzam). */
const gap = (a: { x0: number; x1: number; z0: number; z1: number }, b: { x0: number; x1: number; z0: number; z1: number }) =>
  Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));

/** Distância de um ponto a uma caixa (0 dentro). */
const toBox = (p: { x: number; z: number }, b: Box2) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));

const PLAN_PLACES = ["entrada", "balcao", "atras-balcao", "relogio", "quadro", "janela", "sofa", "cabideiro", "vitrine", "porta-norte", "porta-porao"];

describe("antessala · planta e lugares", () => {
  it("tem os lugares do plano (mais o meio da sala e o fundo escondido, que a planta pede)", () => {
    const ids = Object.keys(ANTESSALA_PLACES);
    for (const id of PLAN_PLACES) expect(ids, id).toContain(id);
    expect(ANTESSALA_PLACES.fundo.hidden).toBe(true);
    for (const [id, p] of Object.entries(ANTESSALA_PLACES)) expect(p.id).toBe(id);
  });

  it("arestas simétricas e só entre lugares que existem", () => {
    const { places, edges } = ANTESSALA_GRAPH;
    for (const [a, list] of Object.entries(edges)) {
      expect(places[a], a).toBeDefined();
      for (const b of list) {
        expect(places[b], `${a} → ${b}`).toBeDefined();
        expect(edges[b] ?? [], `${b} → ${a}`).toContain(a);
      }
    }
  });

  it("grafo conexo com a porta norte fechada: nenhum lugar depende dela", () => {
    const closed = initialSave(0);
    const open = (id: string) => !ANTESSALA_PLACES[id]?.locked?.(closed);
    const ids = Object.keys(ANTESSALA_PLACES);
    for (const a of ids) for (const b of ids) expect(pathBetween(ANTESSALA_GRAPH, a, b, open), `${a} → ${b}`).not.toBeNull();
  });

  it("todo lugar fica a ≥ 0,25 m das caixas de colisão (raio 0,22 + folga)", () => {
    for (const p of Object.values(ANTESSALA_PLACES)) {
      const nearest = Math.min(...COLLIDERS.map((b) => toBox(p, b)));
      expect(nearest, `${p.id} a ${nearest.toFixed(3)} m`).toBeGreaterThanOrEqual(PLACE_CLEARANCE);
      expect(PLACE_CLEARANCE).toBeGreaterThan(PLAYER_RADIUS);
    }
  });

  it("toda aresta é andável com o raio do jogador (sem atravessar móvel nem parede)", () => {
    const { places, edges } = ANTESSALA_GRAPH;
    for (const [a, list] of Object.entries(edges)) {
      for (const b of list) expect(segmentClear(places[a], places[b], PLAYER_RADIUS, COLLIDERS, NO_BOUNDS), `${a}–${b}`).toBe(true);
    }
  });

  it("o canto atrás do balcão só se alcança contornando-o pelo norte", () => {
    expect(ANTESSALA_GRAPH.edges["atras-balcao"]).toEqual(["fundo"]);
    const path = pathBetween(ANTESSALA_GRAPH, "entrada", "atras-balcao", () => true);
    expect(path).toContain("fundo");
  });

  it("aperto: o sofá fica a ≥ 1,3 m livres do balcão, e a passagem mais estreita do estar também", () => {
    for (const c of [COUNTER, COUNTER_RETURN]) {
      expect(gap(SOFA, c)).toBeGreaterThanOrEqual(1.3);
      expect(gap(SIDE_TABLE, c), "mesinha ↔ balcão").toBeGreaterThanOrEqual(1.3);
    }
    // e não é um salão: a passagem entre o estar e o balcão fica perto do 1,3 m da bíblia
    expect(Math.min(gap(SIDE_TABLE, COUNTER), gap(SIDE_TABLE, COUNTER_RETURN))).toBeLessThan(1.45);
  });

  it("superfícies: tapete, tábua solta debaixo do tapete e granilite no resto", () => {
    const under = { x: (LOOSE_BOARD.x0 + LOOSE_BOARD.x1) / 2, z: (LOOSE_BOARD.z0 + LOOSE_BOARD.z1) / 2 };
    expect(surfaceAt(under, SURFACES, "granilite")).toBe("tabua-solta");
    // a tábua fica inteira debaixo do tapete (o som não escapa para o granilite)
    expect(LOOSE_BOARD.x0).toBeGreaterThan(RUG.x0);
    expect(LOOSE_BOARD.x1).toBeLessThan(RUG.x1);
    expect(LOOSE_BOARD.z0).toBeGreaterThan(RUG.z0);
    expect(LOOSE_BOARD.z1).toBeLessThan(RUG.z1);
    expect(surfaceAt({ x: RUG.x0 + 0.1, z: RUG.z0 + 0.1 }, SURFACES, "granilite")).toBe("tapete");
    expect(surfaceAt(ANTESSALA_PLACES.entrada, SURFACES, "granilite")).toBe("granilite");
    expect(surfaceAt(ANTESSALA_PLACES.balcao, SURFACES, "granilite")).toBe("granilite");
    // o caminho até o sofá (pelo centro, V0.2.3: o cabideiro fica na passagem da porta) pisa na tábua (o rangido sempre no mesmo lugar)
    expect(ANTESSALA_GRAPH.edges.sofa).toContain("centro");
    const a = ANTESSALA_PLACES.centro;
    const b = ANTESSALA_PLACES.sofa;
    let creaks = 0;
    for (let i = 0; i <= 40; i++) if (surfaceAt({ x: a.x + ((b.x - a.x) * i) / 40, z: a.z + ((b.z - a.z) * i) / 40 }, SURFACES, "granilite") === "tabua-solta") creaks++;
    expect(creaks).toBeGreaterThan(0);
  });

  it("a âncora de cada objeto fica a ≤ 1,45 m do seu lugar", () => {
    expect(OBJECT_ANCHORS.length).toBeGreaterThanOrEqual(18);
    const reach = placesWithinReach(
      ANTESSALA_GRAPH,
      OBJECT_ANCHORS.map((o) => ({ id: o.id, place: o.place, point: o.anchor })),
    );
    for (const r of reach) expect(r.distance, `${r.id} a ${r.distance.toFixed(2)} m`).toBeLessThanOrEqual(REACH_FLOOR);
  });

  it("pitch de todo lugar em [−0,55; +0,1] rad (fotografia §3.3 regra 11)", () => {
    for (const p of Object.values(ANTESSALA_PLACES)) {
      expect(p.pitch, p.id).toBeGreaterThanOrEqual(-0.55);
      expect(p.pitch, p.id).toBeLessThanOrEqual(0.1);
    }
  });

  it("V0.2.3: o cabideiro sai do eixo de nascimento (≥ 35° do olhar da entrada) e a entrada já não chega a ele em linha reta", () => {
    const e = ANTESSALA_PLACES.entrada;
    const to = { x: COAT_RACK_AT.x - e.x, z: COAT_RACK_AT.z - e.z };
    const cos = (to.x * e.face.x + to.z * e.face.z) / Math.hypot(to.x, to.z);
    expect((Math.acos(cos) * 180) / Math.PI).toBeGreaterThan(35);
    expect(ANTESSALA_GRAPH.edges.entrada).not.toContain("cabideiro");
    // 06/12: quase encostado na parede sul, à direita de quem entra (como na Antessala completa)
    expect(COAT_RACK_AT.x).toBeGreaterThan(ANTESSALA_PLACES.entrada.x + 0.5);
    expect(COAT_RACK_AT.z).toBeGreaterThan(2.1);
  });

  it("luz da janela pela hora local: dia, entardecer e noite", () => {
    expect(windowLightAt(6)).toBe("dia");
    expect(windowLightAt(12)).toBe("dia");
    expect(windowLightAt(16.99)).toBe("dia");
    expect(windowLightAt(17)).toBe("entardecer");
    expect(windowLightAt(18.5)).toBe("entardecer");
    expect(windowLightAt(19)).toBe("noite");
    expect(windowLightAt(0)).toBe("noite");
    expect(windowLightAt(4.73)).toBe("noite");
    expect(windowLightAt(-1)).toBe("noite");
    expect(windowLightAt(30)).toBe("dia");
  });
});
