import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createDogAnimator, type DogInput } from "./animator";
import { applyFrame, buildDogBody, buildSkeleton, coatColor, coatLength } from "./body";

const body = buildDogBody(THREE);
const pos = body.geometry.attributes.position;
const IDLE: DogInput = { pose: "em-pe", speed: 0, turn: 0, lookAt: null, wag: 0, ears: 0, bark: false, breathing: 0 };

describe("corpo do Vigia", () => {
  it("orçamento de triângulos e nenhuma face degenerada", () => {
    // F4: corpo esculpido e simplificado (26 mil) mais olhos, coleira e chave
    expect(body.triangles).toBeGreaterThanOrEqual(20000);
    expect(body.triangles).toBeLessThanOrEqual(30000);
    const idx = body.geometry.index!;
    expect(idx.count / 3).toBe(body.triangles);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(pos, idx.getX(i));
      b.fromBufferAttribute(pos, idx.getX(i + 1));
      c.fromBufferAttribute(pos, idx.getX(i + 2));
      expect(b.sub(a).cross(c.sub(a)).length() / 2).toBeGreaterThan(1e-9);
    }
  });
  it("pesos: somam 1 e usam no máximo 2 ossos", () => {
    const w = body.geometry.attributes.skinWeight;
    const s = body.geometry.attributes.skinIndex;
    expect(w.count).toBe(pos.count);
    for (let i = 0; i < w.count; i++) {
      expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 4);
      expect(w.getZ(i) + w.getW(i)).toBe(0);
      expect(s.getX(i)).toBeLessThan(32);
    }
  });
  it("o corpo é simétrico em x na forma (a malha simplificada não espelha vértice a vértice: até 1 cm)", () => {
    const cell = 0.02;
    const grid = new Map<string, number[]>();
    const k = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    for (let i = 0; i < body.symmetric; i++) {
      const key = k(pos.getX(i), pos.getY(i), pos.getZ(i));
      const list = grid.get(key) ?? [];
      list.push(i);
      grid.set(key, list);
    }
    let far = 0;
    let n = 0;
    for (let i = 0; i < body.symmetric; i += 7) {
      n++;
      const x = -pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      let best = Infinity;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++)
            for (const j of grid.get(`${Math.floor(x / cell) + dx},${Math.floor(y / cell) + dy},${Math.floor(z / cell) + dz}`) ?? [])
              best = Math.min(best, Math.hypot(pos.getX(j) - x, pos.getY(j) - y, pos.getZ(j) - z));
      if (best > 0.01) far++;
    }
    // a simplificação tira vértices de um lado e não do outro em uns poucos pontos (orelha, trufa)
    expect(far / n).toBeLessThan(0.025);
  });
  it("tamanho: altura, comprimento e largura de um cachorro médio para grande", () => {
    body.geometry.computeBoundingBox();
    const b = body.geometry.boundingBox!;
    expect(b.max.y - b.min.y).toBeGreaterThan(0.6);
    // F4: as orelhas semicaídas sobem acima do crânio
    expect(b.max.y - b.min.y).toBeLessThan(0.8);
    expect(b.max.z - b.min.z).toBeGreaterThan(0.98);
    expect(b.max.z - b.min.z).toBeLessThan(1.12);
    expect(b.max.x - b.min.x).toBeGreaterThan(0.2);
    expect(b.max.x - b.min.x).toBeLessThan(0.32);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.001);
  });
  it("a chave fica no fim do índice (some com o alcance de desenho)", () => {
    expect(body.keyRange.count).toBeGreaterThan(30);
    expect(body.keyRange.start + body.keyRange.count).toBe(body.geometry.index!.count);
  });
  it("cor e comprimento do pelo por região", () => {
    for (const x of [0.08, -0.08]) expect(coatColor([x, 0.05, 0.22])).toBe("caramelo");
    expect(coatColor([0.075, 0.08, -0.27])).toBe("caramelo");
    expect(coatColor([0, 0.34, 0.33])).toBe("caramelo");
    expect(coatColor([0, 0.56, 0])).toBe("preto");
    expect(coatLength([0, 0.36, 0.3])).toBeGreaterThanOrEqual(0.8);
    expect(coatLength([0.07, 0.35, -0.3])).toBeGreaterThanOrEqual(0.8);
    expect(coatLength([0, 0.3, -0.42])).toBeGreaterThanOrEqual(0.8);
    expect(coatLength([0, 0.65, 0.6])).toBeLessThanOrEqual(0.2);
    expect(coatLength([0.08, 0.05, 0.22])).toBeLessThanOrEqual(0.2);
  });
});

describe("esqueleto do three", () => {
  it("no repouso a malha não se move; com um quadro, os ossos vão para onde o animador manda", () => {
    const { bones, skeleton } = buildSkeleton(THREE);
    expect(bones.length).toBe(32);
    expect(skeleton.boneInverses.length).toBe(32);
    const f = createDogAnimator(1).update({ ...IDLE, pose: "em-pe" }, 1 / 60, 0);
    applyFrame(bones, f);
    bones[0].updateMatrixWorld(true);
    const p = new THREE.Vector3().setFromMatrixPosition(bones[7].matrixWorld);
    expect(p.y).toBeCloseTo(f.world[7 * 3 + 1], 5);
  });
});
