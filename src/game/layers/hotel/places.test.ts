import { describe, expect, it } from "vitest";
import { segmentClear, type Box2 } from "../../world/collision";
import { PLACE_CLEARANCE, PLAYER_RADIUS } from "../antessala/places";
import { HOTEL_COLLIDERS, HOTEL_PLACES } from "./places";

const NO_BOUNDS: Box2 = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };
const toBox = (p: { x: number; z: number }, b: Box2) => Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));

describe("planta do hotel", () => {
  it("os nomes do hotel e o quadro de chaves", () => {
    expect(HOTEL_PLACES.places["porta-porao"].name).toBe("a porta da copa");
    expect(HOTEL_PLACES.places["quadro-chaves"]).toBeDefined();
  });
  it("todo lugar com folga e toda aresta andável e simétrica", () => {
    for (const p of Object.values(HOTEL_PLACES.places)) expect(Math.min(...HOTEL_COLLIDERS.map((b) => toBox(p, b))), p.id).toBeGreaterThanOrEqual(PLACE_CLEARANCE);
    for (const [a, list] of Object.entries(HOTEL_PLACES.edges))
      for (const b of list) {
        expect(HOTEL_PLACES.edges[b]?.includes(a), `${b}→${a}`).toBe(true);
        expect(segmentClear(HOTEL_PLACES.places[a], HOTEL_PLACES.places[b], PLAYER_RADIUS, HOTEL_COLLIDERS, NO_BOUNDS), `${a}–${b}`).toBe(true);
      }
  });
});

describe("objetos do episódio", () => {
  it("todo objeto de play.ts mora num lugar que existe (id errado seria um objeto que nunca se alcança)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./play.ts", import.meta.url), "utf8");
    const ids = [...src.matchAll(/place: "([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(HOTEL_PLACES.places[id], id).toBeDefined();
  });
});
