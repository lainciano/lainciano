import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHdKit } from "../../../render/hdKit";
import { createMaker } from "../../../render/kit";
import { createLightUniforms } from "../../../render/surface";
import type { Own } from "../../types";
import { buildDesk } from "./desk";

const ctx2d = () => new Proxy({}, { get: (_t, k) => (k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => ({ data: new Uint8ClampedArray(4) })) });
beforeEach(() => vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: ctx2d }) }));
afterEach(() => vi.unstubAllGlobals());
const own = Object.assign(<T extends { dispose(): void }>(r: T) => r, { add() {} }) as Own;

describe("peças do balcão", () => {
  it("orçamento, partes do jogo e tudo sobre o tampo", () => {
    const kit = createHdKit(THREE, createLightUniforms(THREE));
    const d = buildDesk(createMaker(THREE, kit, own, "t"), kit);
    let tris = 0;
    d.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    d.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      box.setFromObject(mesh);
      expect(box.min.y, mesh.name || mesh.parent?.name).toBeGreaterThanOrEqual(0.99);
    });
    expect(tris).toBeLessThan(25_000);
    for (const p of [d.screen, d.machineLed, d.printerCard, d.bell, d.logbook]) expect(p).toBeDefined();
    expect(d.machineReels).toHaveLength(2);
  });
});
