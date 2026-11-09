import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createSkinBuilder, mergePieces, pieceMatrix, ringWeight, rigidWeight, WHOLE_UV } from "./handSkin";

describe("handSkin · pesos", () => {
  it("osso rígido: peso 1, sem vizinho", () => {
    expect(rigidWeight(3)).toEqual({ a: 3, b: -1, wa: 1, wb: 0 });
  });

  it("anel da falange: divide com a junta de trás em u = 0, com a da frente em u = 1, e o meio é rígido", () => {
    expect(ringWeight(0, 2, 1, 3)).toEqual({ a: 2, b: 1, wa: 0.5, wb: 0.5 });
    expect(ringWeight(1, 2, 1, 3)).toEqual({ a: 2, b: 3, wa: 0.5, wb: 0.5 });
    expect(ringWeight(0.5, 2, 1, 3)).toEqual(rigidWeight(2));
  });

  it("sem vizinho (raiz do dedo, ponta): o anel fica rígido", () => {
    expect(ringWeight(0, 2, null, 3)).toEqual(rigidWeight(2));
    expect(ringWeight(1, 2, 1, null)).toEqual(rigidWeight(2));
  });

  it("em qualquer u os pesos somam 1 e o osso principal nunca some", () => {
    for (let u = 0; u <= 1; u += 0.125) {
      const w = ringWeight(u, 5, 4, 6);
      expect(w.wa + w.wb).toBe(1);
      expect(w.wa).toBeGreaterThan(0);
    }
  });
});

describe("handSkin · fusão", () => {
  const piece = (material: number, rect = WHOLE_UV) => ({ geo: new THREE.BoxGeometry(1, 1, 1), matrix: new THREE.Matrix4(), material, rect, bone: material });

  it("um grupo por material, em ordem, mesmo com as peças fora de ordem", () => {
    const { geometry } = mergePieces(THREE, [piece(1), piece(0), piece(1)], false);
    expect(geometry.groups.map((g) => [g.materialIndex, g.count])).toEqual([
      [0, 36],
      [1, 72],
    ]);
    expect(geometry.getAttribute("skinIndex")).toBeUndefined();
  });

  it("aplica a matriz da peça e leva a UV à região do atlas", () => {
    const p = piece(0, [0.5, 0.25, 1, 0.75]);
    p.matrix.makeTranslation(2, 0, 0);
    const { geometry } = mergePieces(THREE, [p], false);
    geometry.computeBoundingBox();
    expect(geometry.boundingBox?.min.x).toBeCloseTo(1.5);
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0.5);
      expect(uv.getY(i)).toBeLessThanOrEqual(0.75);
    }
  });

  it("rígido com osso: índice do osso, peso 1; os dois canais de sobra zerados", () => {
    const { geometry, ranges } = mergePieces(THREE, [piece(1)], true);
    const idx = geometry.getAttribute("skinIndex");
    const w = geometry.getAttribute("skinWeight");
    expect([idx.getX(0), idx.getY(0), idx.getZ(0), idx.getW(0)]).toEqual([1, 0, 0, 0]);
    expect([w.getX(0), w.getY(0), w.getZ(0), w.getW(0)]).toEqual([1, 0, 0, 0]);
    expect([...ranges.values()]).toEqual([{ start: 0, count: 24 }]);
  });

  it("a matriz local compõe posição, giro e escala", () => {
    const v = new THREE.Vector3(1, 0, 0).applyMatrix4(pieceMatrix(THREE, { at: [0, 1, 0], rot: [0, 0, Math.PI / 2], scale: [2, 2, 2] }));
    expect(v.x).toBeCloseTo(0);
    expect(v.y).toBeCloseTo(3);
  });
});

describe("handSkin · esqueleto", () => {
  it("um vértice segue o osso dele com a raiz em qualquer lugar; a junta dividida fica no meio do giro", () => {
    const root = new THREE.Group();
    root.position.set(5, 0, 0);
    root.scale.setScalar(2);
    const b = createSkinBuilder(THREE);
    const base = b.bone(root);
    const joint = b.bone(base);
    joint.position.set(1, 0, 0);
    const baseId = b.index(base);
    const jointId = b.index(joint);
    // barra de x = 0 a x = 1 presa à junta: a ponta gira com ela, a base (x = 0) divide com o osso de trás
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
    b.piece(geo, joint, { material: 0, rect: WHOLE_UV, weight: (x) => ringWeight(x, jointId, baseId, null) });
    const { mesh } = b.build(root, [new THREE.MeshBasicMaterial()], "teste");
    joint.rotation.z = Math.PI / 2;
    root.position.set(-3, 2, 0);
    root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    // ponta: (1,0) na junta gira para (0,1); em volta da junta em (1,0) do osso, × escala 2, + raiz
    mesh.getVertexPosition(1, v).applyMatrix4(mesh.matrixWorld);
    expect(v.x).toBeCloseTo(-3 + 2 * 1);
    expect(v.y).toBeCloseTo(2 + 2 * 1);
    // x = 0 no osso da junta está no espaço de ligação em (1,0): o ponto do pivô, igual para os dois ossos
    mesh.getVertexPosition(0, v).applyMatrix4(mesh.matrixWorld);
    expect(v.x).toBeCloseTo(-3 + 2 * 1);
    expect(v.y).toBeCloseTo(2);
  });
});
