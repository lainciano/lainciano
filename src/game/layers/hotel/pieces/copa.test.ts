import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHdKit, type HdKit } from "../../../render/hdKit";
import { createMaker } from "../../../render/kit";
import { createLightUniforms } from "../../../render/surface";
import { COPA, COPA_STOVE } from "../../antessala/annex";
import type { Own } from "../../types";
import { buildCopa } from "./copa";

const ctx2d = () => new Proxy({}, { get: (_t, k) => (k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => ({ data: new Uint8ClampedArray(4) })) });
beforeEach(() => vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: ctx2d }) }));
afterEach(() => vi.unstubAllGlobals());
const own = Object.assign(<T extends { dispose(): void }>(r: T) => r, { add() {} }) as Own;

function build() {
  const kit = createHdKit(THREE, createLightUniforms(THREE));
  // o teste não tem canvas de verdade: o material da prova vira uma superfície lisa
  const lean = { ...kit, pbr: undefined } as unknown as HdKit;
  const parts = buildCopa(createMaker(THREE, kit, own, "t"), lean);
  parts.root.updateMatrixWorld(true);
  return parts;
}

describe("a copa (F3)", () => {
  it("tem os nós que o jogo (F5) anima, com nome e soltos do lote", () => {
    const c = build();
    const names = [
      "fogao",
      "fogao:botao-1",
      "fogao:botao-4",
      "fogao:acendedor",
      "fogao:boca-1",
      "fogao:chama-1",
      "fogao:forno",
      "botijao:registro",
      "acendedor",
      "acendedor:gatilho",
      "chaleira",
      "chaleira:tampa",
      "bule",
      "bule:tampa",
      "coador",
      "lata-cafe",
      "lata-cafe:tampa",
      "lata-cafe:colher",
      "lata-cafe:po",
      "caneca",
      "caneca-lascada",
      "isqueiro",
      "filtro",
      "filtro:torneira-chave",
      "pano-prato",
      "pote-racao",
      "lanterna",
    ];
    for (const n of names) expect(c.root.getObjectByName(n), n).toBeDefined();
    const flagged = (o: THREE.Object3D) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.dynamic || p.userData.interactive) return true;
      return false;
    };
    for (const o of [c.kettle, c.flame, c.cleanMug, c.wetMug, c.coffeeTin, c.coffeePot, c.lighter, c.gasValve, c.sparkTrigger, c.dishTowel, ...c.stove.knobs, c.stove.igniter, c.stove.ovenDoor])
      expect(flagged(o), o.name).toBe(true);
    expect(c.stove.knobs).toHaveLength(4);
    expect(c.stove.flames.every((f) => !f.visible)).toBe(true);
    expect(c.matches).toBe(c.lighter);
  });

  it("a chama 1 fica sob a chaleira, no ponto da luz assada do fogão", () => {
    const c = build();
    const flame = new THREE.Vector3();
    c.flame.getWorldPosition(flame);
    expect(flame.x).toBeCloseTo(COPA_STOVE.burner.x, 2);
    expect(flame.z).toBeCloseTo(COPA_STOVE.burner.z, 2);
    const k = new THREE.Vector3();
    c.kettle.getWorldPosition(k);
    expect(Math.hypot(k.x - flame.x, k.z - flame.z)).toBeLessThan(0.01);
    expect(k.y).toBeGreaterThan(flame.y);
  });

  it("tudo dentro da copa, nada abaixo do piso; orçamento", () => {
    const c = build();
    const box = new THREE.Box3();
    let tris = 0;
    c.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      box.setFromObject(mesh, true);
      const who = mesh.name || mesh.parent?.name;
      expect(box.min.y, who).toBeGreaterThanOrEqual(-0.001);
      expect(box.max.y, who).toBeLessThanOrEqual(COPA.h + 0.001);
      expect(box.min.x, who).toBeGreaterThanOrEqual(COPA.minX - 0.001);
      expect(box.max.x, who).toBeLessThanOrEqual(COPA.maxX + 0.001);
      expect(box.min.z, who).toBeGreaterThanOrEqual(COPA.minZ - 0.001);
      expect(box.max.z, who).toBeLessThanOrEqual(COPA.maxZ + 0.001);
    });
    expect(tris).toBeLessThan(120_000);
  });
});
