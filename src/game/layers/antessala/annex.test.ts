import { describe, expect, it } from "vitest";
import { initialSave } from "../../save/schema";
import { segmentClear, type Box2 } from "../../world/collision";
import { pathBetween } from "../../world/places";
import { COPA, HOTEL_COLLIDERS, HOTEL_GRAPH, HOTEL_SURFACES, VARANDA } from "./annex";
import { PLACE_CLEARANCE, PLAYER_RADIUS, ROOM } from "./places";
import { surfaceAt } from "../../world/surfaces";

const NO_BOUNDS: Box2 = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };
const toBox = (p: { x: number; z: number }, b: Box2) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));

describe("portaria, copa e varanda juntas", () => {
  it("a copa fica a leste e a varanda ao sul, encostadas na portaria pela espessura da parede", () => {
    expect(COPA.minX).toBeCloseTo(ROOM.maxX + 0.2, 6);
    expect(VARANDA.minZ).toBeCloseTo(ROOM.maxZ + 0.2, 6);
  });
  it("tem os lugares novos", () => {
    for (const id of ["copa", "copa-filtro", "copa-fogareiro", "varanda", "varanda-cadeira", "varanda-degraus"]) expect(HOTEL_GRAPH.places[id], id).toBeDefined();
  });
  it("todo lugar fica a ≥ 0,25 m das caixas de colisão", () => {
    for (const p of Object.values(HOTEL_GRAPH.places)) {
      const nearest = Math.min(...HOTEL_COLLIDERS.map((b) => toBox(p, b)));
      expect(nearest, `${p.id} a ${nearest.toFixed(3)} m`).toBeGreaterThanOrEqual(PLACE_CLEARANCE);
    }
  });
  it("toda aresta é andável e simétrica", () => {
    const { places, edges } = HOTEL_GRAPH;
    for (const [a, list] of Object.entries(edges)) {
      for (const b of list) {
        expect(edges[b]?.includes(a), `${b} → ${a}`).toBe(true);
        expect(segmentClear(places[a], places[b], PLAYER_RADIUS, HOTEL_COLLIDERS, NO_BOUNDS), `${a}–${b}`).toBe(true);
      }
    }
  });
  it("conexo: da varanda se chega à copa passando pela portaria", () => {
    const s = initialSave(0);
    const open = (id: string) => !HOTEL_GRAPH.places[id]?.locked?.(s);
    expect(pathBetween(HOTEL_GRAPH, "varanda", "copa-fogareiro", open)).not.toBeNull();
    expect(pathBetween(HOTEL_GRAPH, "varanda-degraus", "atras-balcao", open)).not.toBeNull();
  });
  it("superfícies: assoalho de madeira na varanda, ladrilho na copa", () => {
    expect(surfaceAt({ x: 0, z: VARANDA.minZ + 0.6 }, HOTEL_SURFACES, "granilite")).toBe("madeira");
    expect(surfaceAt({ x: (COPA.minX + COPA.maxX) / 2, z: (COPA.minZ + COPA.maxZ) / 2 }, HOTEL_SURFACES, "granilite")).toBe("granilite");
  });
});

describe("luz do térreo", () => {
  it("é válida, com a copa e o fogareiro nos secundários e o céu da varanda no grupo do luar", async () => {
    const { validateRoomLight } = await import("../../render/light/spec");
    const { ANTESSALA_LIGHT } = await import("./hd");
    expect(validateRoomLight(ANTESSALA_LIGHT)).toEqual([]);
    expect(ANTESSALA_LIGHT.secondary.slice(0, 3)).toEqual(["aquecedor", "copa", "fogareiro"]);
    expect(ANTESSALA_LIGHT.emitters.filter((e) => e.kind === "portal" && e.group === "B").length).toBe(4);
  });
});
