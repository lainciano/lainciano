import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Own } from "../../layers/types";
import type { MaterialKit } from "../materials";
import { triangleCount } from "../slab";
import { createMaker } from "./maker";
import { buildRug } from "./rug";
import { RUG_VARIANTS } from "./rugTextures";

/** Kit de mentira: materiais de verdade (o three não precisa de WebGL para isso) e texturas que só anotam a chave. */
function stub() {
  const keys: string[] = [];
  const kit = {
    phong: (o: THREE.MeshPhongMaterialParameters) => new THREE.MeshPhongMaterial(o),
    texture: (key: string) => {
      keys.push(key);
      return new THREE.Texture();
    },
  } as unknown as MaterialKit;
  const own = (<T>(x: T) => x) as unknown as Own;
  return { keys, m: createMaker(THREE, kit, own, "t") };
}

const BOX = { x0: -1.4, x1: 0.15, z0: 0.2, z1: 1.9 };
const OPTS = { box: BOX, ridge: { x: -0.2, lean: 0.08 }, fine: 0.04, coarse: 0.2, fringeStep: 0.2 } as const;

const meshes = (root: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
  });
  return out;
};
const tris = (root: THREE.Object3D) => meshes(root).reduce((s, mesh) => s + triangleCount(mesh.geometry), 0);

describe("tapete do kit · variante", () => {
  it("duas variantes têm a mesma topologia e texturas de chaves diferentes", () => {
    const a = stub();
    const b = stub();
    const ra = buildRug(a.m, { ...OPTS, variant: "brasa" });
    const rb = buildRug(b.m, { ...OPTS, variant: "mar" });
    expect(ra.xs).toEqual(rb.xs);
    expect(ra.zs).toEqual(rb.zs);
    expect(tris(ra.root)).toBe(tris(rb.root));
    expect(meshes(ra.root).map((x) => x.geometry.getAttribute("position").count)).toEqual(meshes(rb.root).map((x) => x.geometry.getAttribute("position").count));
    expect(a.keys.length).toBeGreaterThan(0);
    expect(a.keys.filter((k) => b.keys.includes(k))).toEqual([]);
    for (const k of a.keys) expect(k).toContain("t:");
  });

  it("as variantes existem, com ids e sementes próprios", () => {
    const ids = Object.values(RUG_VARIANTS).map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(Object.values(RUG_VARIANTS).map((v) => v.seed)).size).toBe(ids.length);
  });

  it("a ruga é a única coisa que sobe além da espessura, e só perto do centro dela", () => {
    const { m } = stub();
    const r = buildRug(m, { ...OPTS, variant: "brasa" });
    const c = r.ridgeAt(1.0)!;
    expect(r.heightAt(c, 1.0)).toBeCloseTo(0.007 + 0.014, 6);
    expect(r.heightAt(c + 0.4, 1.0)).toBeCloseTo(0.007, 3);
    expect(r.heightAt(-1.3, 1.0)).toBeCloseTo(0.007, 3);
    const flat = buildRug(stub().m, { ...OPTS, ridge: false, variant: "brasa" });
    expect(flat.ridgeAt(1.0)).toBeNull();
    expect(flat.heightAt(-0.2, 1.0)).toBe(0.007);
  });

  it("a grade é fina em volta da ruga e larga no resto (poucos triângulos)", () => {
    const { m } = stub();
    const r = buildRug(m, { ...OPTS, variant: "brasa" });
    const dx = r.xs.slice(1).map((x, i) => x - r.xs[i]);
    expect(Math.min(...dx)).toBeLessThan(0.05);
    expect(Math.max(...dx)).toBeLessThanOrEqual(0.22);
    expect(tris(r.root)).toBeLessThan(700);
  });

  it("topo para cima, laterais para fora e a franja rente ao chão, sem tocá-lo", () => {
    const { m } = stub();
    const r = buildRug(m, { ...OPTS, variant: "brasa" });
    const center = new THREE.Vector3((BOX.x0 + BOX.x1) / 2, 0, (BOX.z0 + BOX.z1) / 2);
    for (const mesh of meshes(r.root)) {
      const pos = mesh.geometry.getAttribute("position");
      const nor = mesh.geometry.getAttribute("normal");
      const ix = mesh.geometry.getIndex()!;
      const isSkirt = mesh.userData.part === "lateral";
      let minY = Infinity;
      for (let i = 0; i < pos.count; i++) minY = Math.min(minY, pos.getY(i));
      if (mesh.userData.part === "franja") expect(minY).toBeGreaterThan(0.002);
      for (let t = 0; t < ix.count; t += 3) {
        const P = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
        const [a, b, c] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
        const n = new THREE.Vector3().crossVectors(P(b).sub(P(a)), P(c).sub(P(a)));
        if (n.lengthSq() < 1e-14) continue;
        if (isSkirt) {
          // a normal geométrica aponta para longe do centro do tapete
          const mid = P(a).add(P(b)).add(P(c)).divideScalar(3).setY(0);
          expect(n.dot(mid.sub(center)), `lateral, triângulo ${t / 3}`).toBeGreaterThan(0);
        } else {
          const avg = new THREE.Vector3();
          for (const i of [a, b, c]) avg.add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)));
          expect(n.dot(avg), `${mesh.name}, triângulo ${t / 3}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("a lateral lê a borda do topo (mesmo material) quando não pede textura própria", () => {
    const { m } = stub();
    const r = buildRug(m, { ...OPTS, variant: "brasa" });
    const list = meshes(r.root);
    const top = list.find((x) => x.userData.part === "topo")!;
    for (const side of list.filter((x) => x.userData.part === "lateral")) expect(side.material).toBe(top.material);
    const own = buildRug(stub().m, { ...OPTS, variant: "brasa", sideDraw: () => undefined });
    const topOwn = meshes(own.root).find((x) => x.userData.part === "topo")!;
    expect(meshes(own.root).find((x) => x.userData.part === "lateral")!.material).not.toBe(topOwn.material);
  });
});
