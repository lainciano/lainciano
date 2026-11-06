import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { COAT_OFFSET, COAT_RINGS, coatTorsoGeometry, hatGeometries } from "../layers/antessala/models/coatRack";
import { nonUnitNormals, wrongWinding } from "./geometryCheck";
import { ellipseRing, loftGeometry, type V3 } from "./loft";

/** Triângulos cuja normal GEOMÉTRICA (a que o FrontSide usa) não olha para fora de `center(m)`. */
function inward(geo: THREE.BufferGeometry, center: (m: V3) => V3, from = 0, to = Infinity): number {
  const pos = geo.getAttribute("position");
  const ix = geo.getIndex()!;
  const P = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
  let bad = 0;
  for (let t = from * 3; t < Math.min(ix.count, to * 3); t += 3) {
    const [a, b, c] = [P(ix.getX(t)), P(ix.getX(t + 1)), P(ix.getX(t + 2))];
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    if (n.lengthSq() < 1e-14) continue;
    const m = a.clone().add(b).add(c).divideScalar(3);
    const ref = center([m.x, m.y, m.z]);
    if (n.dot(m.sub(new THREE.Vector3(...ref))) <= 0) bad++;
  }
  return bad;
}

describe("loftGeometry", () => {
  const ball = () => {
    const rings: V3[][] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI;
      rings.push(ellipseRing(10, 0, 0.5 - Math.cos(a) * 0.5, 0, Math.max(0.001, Math.sin(a) * 0.4), Math.max(0.001, Math.sin(a) * 0.4)));
    }
    return rings;
  };

  it("um bojo fechado sai com todas as faces para fora, nas duas ordens de anel (de baixo para cima e de cima para baixo)", () => {
    for (const rings of [ball(), ball().reverse()]) {
      const geo = loftGeometry(THREE, rings, { capStart: true, capEnd: true });
      expect(inward(geo, () => [0, 0.5, 0])).toBe(0);
      expect(wrongWinding(THREE, geo)).toEqual([]);
      expect(nonUnitNormals(geo)).toEqual([]);
    }
  });

  it("a costura tem a mesma normal nos dois lados (sem emenda na luz) e a UV fecha de 0 a 1", () => {
    const geo = loftGeometry(THREE, ball());
    const nor = geo.getAttribute("normal");
    const uv = geo.getAttribute("uv");
    const K = 10;
    for (let r = 0; r <= 6; r++) {
      const a = r * (K + 1);
      const b = a + K;
      expect(nor.getX(a)).toBeCloseTo(nor.getX(b), 6);
      expect(nor.getY(a)).toBeCloseTo(nor.getY(b), 6);
      expect(nor.getZ(a)).toBeCloseTo(nor.getZ(b), 6);
      expect(uv.getX(a)).toBe(0);
      expect(uv.getX(b)).toBe(1);
    }
  });

  it("sem tampa o loft fica aberto; com as duas tampas, 2 × K triângulos a mais", () => {
    const open = loftGeometry(THREE, ball());
    const capped = loftGeometry(THREE, ball(), { capStart: true, capEnd: true });
    expect(capped.getIndex()!.count - open.getIndex()!.count).toBe(2 * 10 * 3);
  });
});

describe("casaco e chapéu · as faces olham para fora (o FrontSide não some com a peça)", () => {
  it("o corpo do casaco: toda face olha para longe do eixo (as dobras não viram o pano para dentro) e a tampa do pescoço, para cima", () => {
    const geo = coatTorsoGeometry(THREE);
    const K = 14;
    const body = (COAT_RINGS.length - 1) * K * 2;
    expect(inward(geo, (m) => [0, m[1], COAT_OFFSET.z], 0, body)).toBe(0);
    expect(inward(geo, () => [0, 1.1, COAT_OFFSET.z], body)).toBe(0);
  });

  it("o chapéu: copa para fora (o prato do topo, para cima), aba de baixo para baixo e a de cima para cima", () => {
    const hat = hatGeometries(THREE);
    // lados da copa (pares 0 a 2: 3 × 12 × 2 triângulos): para longe do eixo
    expect(inward(hat.crown, (m) => [0, m[1], 0], 0, 3 * 12 * 2)).toBe(0);
    // ombro, borda e prato (pares 3 a 5): olham para cima (referência abaixo do chapéu)
    expect(inward(hat.crown, () => [0, -0.1, 0], 3 * 12 * 2)).toBe(0);
    // aba: pares 0 e 1 (baixo), 2 (a borda vertical), 3 e 4 (cima)
    expect(inward(hat.brim, () => [0, 0.3, 0], 0, 2 * 12 * 2)).toBe(0);
    expect(inward(hat.brim, (m) => [0, m[1], 0], 2 * 12 * 2, 3 * 12 * 2)).toBe(0);
    expect(inward(hat.brim, () => [0, -0.3, 0], 3 * 12 * 2)).toBe(0);
    expect(inward(hat.band, (m) => [0, m[1], 0])).toBe(0);
  });
});
