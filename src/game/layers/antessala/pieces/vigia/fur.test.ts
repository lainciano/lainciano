import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildDogBody, coatColor, coatLength } from "./body";
import { buildFur } from "./fur";

const body = buildDogBody(THREE);
const fur = buildFur(THREE, body);

describe("pelo em cartões", () => {
  it("orçamento, pesos válidos e determinismo", () => {
    expect(fur.triangles).toBeLessThanOrEqual(6000);
    expect(fur.triangles).toBeGreaterThan(4000);
    const w = fur.geometry.attributes.skinWeight;
    for (let i = 0; i < w.count; i++) expect(w.getX(i) + w.getY(i)).toBeCloseTo(1, 4);
    const again = buildFur(THREE, buildDogBody(THREE));
    expect(Array.from(again.geometry.attributes.position.array)).toEqual(Array.from(fur.geometry.attributes.position.array));
  });
  it("todo cartão nasce na pele (≤ 3 mm), nenhum no focinho nem nos olhos", () => {
    const pos = body.geometry.attributes.position;
    const idx = body.geometry.index!;
    const tris: THREE.Triangle[] = [];
    for (let i = 0; i < idx.count; i += 3) {
      tris.push(new THREE.Triangle(new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i)), new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i + 1)), new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i + 2))));
    }
    const p = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let k = 0; k < fur.roots.length; k += 3 * 25) {
      p.set(fur.roots[k], fur.roots[k + 1], fur.roots[k + 2]);
      let best = Infinity;
      for (const t of tris) best = Math.min(best, t.closestPointToPoint(p, c).distanceTo(p));
      expect(best).toBeLessThanOrEqual(0.003);
    }
    for (let k = 0; k < fur.roots.length; k += 3) {
      expect(fur.roots[k + 2]).toBeLessThanOrEqual(0.54);
      const eye = Math.hypot(Math.abs(fur.roots[k]) - 0.035, fur.roots[k + 1] - 0.672, fur.roots[k + 2] - 0.528);
      expect(eye).toBeGreaterThan(0.012);
    }
  });
  it("mais comprido no peito que nas patas; caramelo entre 12% e 30%", () => {
    let chest = 0;
    let nChest = 0;
    let paws = 0;
    let nPaws = 0;
    let tan = 0;
    const n = fur.roots.length / 3;
    for (let i = 0; i < n; i++) {
      const p: [number, number, number] = [fur.roots[i * 3], fur.roots[i * 3 + 1], fur.roots[i * 3 + 2]];
      if (coatColor(p) === "caramelo") tan++;
      if (coatLength(p) >= 0.8 && p[2] > 0.2) {
        chest += fur.lengths[i];
        nChest++;
      } else if (p[1] < 0.13) {
        paws += fur.lengths[i];
        nPaws++;
      }
    }
    expect(nChest).toBeGreaterThan(10);
    expect(nPaws).toBeGreaterThan(10);
    expect(chest / nChest).toBeGreaterThanOrEqual((2 * paws) / nPaws);
    expect(tan / n).toBeGreaterThanOrEqual(0.12);
    expect(tan / n).toBeLessThanOrEqual(0.3);
  });
});
