import { describe, expect, it } from "vitest";
import { segmentClear, type Box2 } from "../../world/collision";
import { pathBetween } from "../../world/places";
import { PLACE_CLEARANCE, PLAYER_RADIUS } from "../antessala/places";
import { initialSave } from "../../save/schema";
import { ALA_COLLIDERS, ALA_GRAPH, DOOR12_FLAG, QUARTOS, WINDOW12_FLAG, alaBlockers, wallsOf } from "./plan";

const NO_BOUNDS: Box2 = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };
const toBox = (p: { x: number; z: number }, b: Box2) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));

describe("ala dos quartos · planta (E1)", () => {
  it("paredes com vão: o vão fica livre e o resto da parede fecha", () => {
    const boxes = wallsOf({ minX: 0, maxX: 4, minZ: 0, maxZ: 4 }, [{ side: "s", at: 2, w: 1 }]);
    expect(segmentClear({ x: 2, z: 3 }, { x: 2, z: 5 }, 0.2, boxes, NO_BOUNDS)).toBe(true);
    expect(segmentClear({ x: 0.8, z: 3 }, { x: 0.8, z: 5 }, 0.2, boxes, NO_BOUNDS)).toBe(false);
  });

  it("todo lugar com folga; toda aresta andável com o raio do jogador e simétrica", () => {
    for (const p of Object.values(ALA_GRAPH.places)) expect(Math.min(...ALA_COLLIDERS.map((b) => toBox(p, b))), p.id).toBeGreaterThanOrEqual(PLACE_CLEARANCE);
    for (const [a, list] of Object.entries(ALA_GRAPH.edges))
      for (const b of list) {
        expect(ALA_GRAPH.edges[b]?.includes(a), `${b}→${a}`).toBe(true);
        expect(segmentClear(ALA_GRAPH.places[a], ALA_GRAPH.places[b], PLAYER_RADIUS, ALA_COLLIDERS, NO_BOUNDS), `${a}–${b}`).toBe(true);
      }
  });

  it("todos os lugares se alcançam da entrada; o 12 só pela porta aberta ou pela janela da sacada", () => {
    const save = initialSave(0);
    const open = (id: string) => !ALA_GRAPH.places[id].locked?.(save);
    for (const id of Object.keys(ALA_GRAPH.places)) if (!ALA_GRAPH.places[id].locked) expect(pathBetween(ALA_GRAPH, "saguao-entrada", id, open), id).not.toBeNull();
    expect(pathBetween(ALA_GRAPH, "saguao-entrada", "quarto-12", open)).toBeNull();
    const after = { ...save, flags: { [WINDOW12_FLAG]: true } };
    expect(pathBetween(ALA_GRAPH, "saguao-entrada", "quarto-12", (id) => !ALA_GRAPH.places[id].locked?.(after))).toContain("sacada-12");
  });

  it("as portas 7 e 8 são sólidas (não há quarto atrás delas para andar)", () => {
    for (const n of ["7", "8"] as const) {
      const x = (QUARTOS[n].minX + QUARTOS[n].maxX) / 2;
      expect(segmentClear({ x, z: -6.65 }, { x, z: -8.5 }, PLAYER_RADIUS, ALA_COLLIDERS, NO_BOUNDS), n).toBe(false);
    }
  });

  it("andando livre (WASD): o 12 fica fechado pela porta com a corrente e pela janela até as flags (Review Focus 3)", () => {
    const save = initialSave(0);
    const shut = [...ALA_COLLIDERS, ...alaBlockers(save)];
    const P = ALA_GRAPH.places;
    expect(segmentClear(P["porta-12"], P["quarto-12-porta"], PLAYER_RADIUS, shut, NO_BOUNDS)).toBe(false);
    expect(segmentClear(P["sacada-12"], P["quarto-12"], PLAYER_RADIUS, shut, NO_BOUNDS)).toBe(false);
    const window = { ...save, flags: { [WINDOW12_FLAG]: true } };
    expect(segmentClear(P["sacada-12"], P["quarto-12"], PLAYER_RADIUS, [...ALA_COLLIDERS, ...alaBlockers(window)], NO_BOUNDS)).toBe(true);
    const door = { ...save, flags: { [DOOR12_FLAG]: true } };
    expect(segmentClear(P["porta-12"], P["quarto-12-porta"], PLAYER_RADIUS, [...ALA_COLLIDERS, ...alaBlockers(door)], NO_BOUNDS)).toBe(true);
  });
});
