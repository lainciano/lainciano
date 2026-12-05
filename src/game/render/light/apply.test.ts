import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyLight, FLAT_LIGHT } from "./apply";
import { decodeRgbm } from "./codec";
import { BYTES_PER_VERTEX, geometryHash, type LightFile } from "./format";

function mesh(name: string, n = 3) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3).map((_, i) => i * 0.1);
  const q = new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0));
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(q, 3));
  const m = new THREE.Mesh(g);
  m.name = name;
  return m;
}
const chunkFor = (m: THREE.Mesh, fill = 128, hashDelta = 0) => {
  const g = m.geometry;
  const n = g.attributes.position.count;
  return { name: m.name, vertexCount: n, hash: (geometryHash(g.attributes.position.array, g.attributes.normal.array) + hashDelta) >>> 0, data: new Uint8Array(n * BYTES_PER_VERTEX).fill(fill) };
};
const file = (chunks: LightFile["chunks"]): LightFile => ({ room: "sala", variant: "base", main: { A: "a", B: null }, secondary: [], chunks });
const ATTRS = [["aLa", 4], ["aDa", 2], ["aLb", 4], ["aDb", 2], ["aLs", 4]] as const;

describe("applyLight", () => {
  it("pedaço certo: aplicado, cinco atributos normalizados com os tamanhos certos", () => {
    const m = mesh("cinza:a");
    const out = applyLight(THREE, [m], file([chunkFor(m)]), { checkHash: true });
    expect(out).toEqual({ applied: ["cinza:a"], flat: [] });
    for (const [k, size] of ATTRS) {
      const a = m.geometry.getAttribute(k);
      expect(a.itemSize).toBe(size);
      expect(a.normalized).toBe(true);
      expect(a.count).toBe(3);
    }
  });
  it("hash divergente com checagem: luz plana", () => {
    const m = mesh("cinza:a");
    const out = applyLight(THREE, [m], file([chunkFor(m, 128, 1)]), { checkHash: true });
    expect(out.flat).toEqual([{ name: "cinza:a", reason: "hash" }]);
    const a = m.geometry.getAttribute("aLa");
    const rgbm = new Uint8Array([a.getX(0) * 255, a.getY(0) * 255, a.getZ(0) * 255, a.getW(0) * 255].map(Math.round));
    decodeRgbm(rgbm, 0).forEach((v, i) => expect(v).toBeCloseTo(FLAT_LIGHT[i], 1));
  });
  it("hash divergente sem checagem (produção): aplicado", () => {
    const m = mesh("cinza:a");
    expect(applyLight(THREE, [m], file([chunkFor(m, 128, 1)]), { checkHash: false }).applied).toEqual(["cinza:a"]);
  });
  it("arquivo ausente: tudo plano", () => {
    const ms = [mesh("x"), mesh("y")];
    expect(applyLight(THREE, ms, null, { checkHash: true }).flat).toEqual([{ name: "x", reason: "ausente" }, { name: "y", reason: "ausente" }]);
    expect(ms[1].geometry.getAttribute("aLs").count).toBe(3);
  });
  it("contagem diferente: plano", () => {
    const m = mesh("cinza:a", 4);
    const c = { ...chunkFor(mesh("cinza:a", 3)), name: "cinza:a" };
    expect(applyLight(THREE, [m], file([c]), { checkHash: false }).flat).toEqual([{ name: "cinza:a", reason: "contagem" }]);
  });
});
