import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { InteractiveObject } from "../layers/types";
import { createGlow, GLOW, registerGlow } from "./glow";

function obj(id: string, mats: THREE.Material[]): InteractiveObject {
  const root = new THREE.Group();
  for (const m of mats) root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m));
  return { id, place: "x", roots: [root], material: "madeira", verb: () => id, enabled: () => true, act: () => {} };
}
const phong = (emissive = 0x000000) => new THREE.MeshPhongMaterial({ emissive });

describe("brilho do objeto mirado", () => {
  it("acende só os materiais do alvo e devolve o emissivo de base ao soltar", () => {
    const a = phong();
    const b = phong();
    const glow = createGlow([obj("a", [a]), obj("b", [b])], () => false);
    glow.set("a");
    glow.update(0);
    expect(a.emissive.r).toBeGreaterThan(0);
    expect(b.emissive.r).toBe(0);
    glow.set(null);
    expect(a.emissive.getHex()).toBe(0);
  });

  it("pulsa entre o mínimo e o máximo (ritmo do protótipo 7)", () => {
    const a = phong();
    const glow = createGlow([obj("a", [a])], () => false);
    glow.set("a");
    const seen: number[] = [];
    for (let t = 0; t < 2; t += 0.01) {
      glow.update(t);
      seen.push(a.emissive.r);
    }
    expect(Math.min(...seen)).toBeCloseTo(GLOW.base[0], 3);
    expect(Math.max(...seen)).toBeCloseTo(GLOW.base[0] + GLOW.pulse[0], 2);
    expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(GLOW.pulse[0] * 0.9);
  });

  it("movimento reduzido: realce fixo, sem pulso", () => {
    const a = phong();
    const glow = createGlow([obj("a", [a])], () => true);
    glow.set("a");
    glow.update(0);
    const first = a.emissive.r;
    for (let t = 0; t < 3; t += 0.1) {
      glow.update(t);
      expect(a.emissive.r).toBeCloseTo(first, 10);
    }
    expect(first).toBeGreaterThan(0);
  });

  it("level informa a intensidade: pulsa, fica em 0,5 com movimento reduzido e zera ao apagar", () => {
    const calm = createGlow([obj("a", [phong()])], () => true);
    calm.set("a");
    calm.update(0.3);
    expect(calm.level).toBe(0.5);
    const live = createGlow([obj("a", [phong()])], () => false);
    live.set("a");
    const seen = new Set<number>();
    for (let t = 0; t < 1.5; t += 0.07) {
      live.update(t);
      seen.add(Math.round(live.level * 1000));
    }
    expect(seen.size).toBeGreaterThan(5);
    live.set(null);
    expect(live.level).toBe(0);
  });

  it("soma ao emissivo que o material já tinha e restaura exatamente esse valor", () => {
    const a = phong(0x201008);
    const base = a.emissive.clone();
    const glow = createGlow([obj("a", [a])], () => false);
    glow.set("a");
    glow.update(0.3);
    expect(a.emissive.r).toBeGreaterThan(base.r);
    glow.set(null);
    expect(a.emissive.equals(base)).toBe(true);
  });

  it("trocar de alvo apaga o anterior", () => {
    const a = phong();
    const b = phong();
    const glow = createGlow([obj("a", [a]), obj("b", [b])], () => false);
    glow.set("a");
    glow.update(0);
    glow.set("b");
    glow.update(0);
    expect(a.emissive.getHex()).toBe(0);
    expect(b.emissive.r).toBeGreaterThan(0);
  });

  const matsOf = (o: InteractiveObject) => o.roots[0].children.map((c) => (c as THREE.Mesh).material as THREE.MeshPhongMaterial);

  it("material compartilhado é clonado na primeira mira: o alvo brilha, o vizinho não, e ao soltar volta o original", () => {
    const shared = phong();
    const a = obj("a", [shared]);
    const b = obj("b", [shared]);
    const glow = createGlow([a, b], () => false);
    glow.set("a");
    glow.update(0);
    const [twin] = matsOf(a);
    expect(twin).not.toBe(shared);
    expect(twin.emissive.r).toBeGreaterThan(0);
    expect(matsOf(b)[0]).toBe(shared);
    expect(shared.emissive.getHex()).toBe(0);
    glow.set(null);
    expect(matsOf(a)[0]).toBe(shared);
    glow.set("a");
    expect(matsOf(a)[0], "o clone é um só").toBe(twin);
    glow.dispose();
    expect(matsOf(a)[0]).toBe(shared);
  });

  it("compartilhado com o cenário (fora dos objetos) também é clonado, com o remendo de shader do original", () => {
    const shared = phong();
    const hook = () => {};
    shared.onBeforeCompile = hook;
    const a = obj("a", [shared]);
    const scene = new THREE.Group();
    scene.add(a.roots[0], new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared));
    const glow = createGlow([a], () => false);
    glow.set("a");
    glow.update(0);
    expect(shared.emissive.getHex()).toBe(0);
    expect(matsOf(a)[0]).not.toBe(shared);
    expect(matsOf(a)[0].onBeforeCompile).toBe(hook);
    expect(glow.materialCount("a")).toBe(1);
  });

  it("caixa de acerto invisível: acendem as malhas soltas da peça e a casca da parte que foi para o lote", () => {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ visible: false }));
    const piece = new THREE.Group();
    const loose = phong();
    piece.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), loose));
    const shellMat = phong();
    const shell = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shellMat);
    shell.visible = false;
    let built = 0;
    registerGlow(hit, { source: piece, shell: () => (built++, hit.add(shell), shell) });
    const o: InteractiveObject = { id: "a", place: "x", roots: [hit], material: "madeira", verb: () => "a", enabled: () => true, act: () => {} };
    const glow = createGlow([o], () => false);
    expect(built, "a casca nasce só na primeira mira").toBe(0);
    glow.set("a");
    glow.update(0);
    expect(shell.visible).toBe(true);
    const skin = shell.material as THREE.MeshPhongMaterial;
    expect(skin, "a casca usa um clone do material do lote").not.toBe(shellMat);
    expect(skin.emissive.r).toBeGreaterThan(0);
    expect(skin.polygonOffset).toBe(true);
    expect(shellMat.emissive.r).toBe(0);
    expect(loose.emissive.r).toBeGreaterThan(0);
    expect(glow.materialCount("a")).toBe(2);
    glow.set(null);
    expect(shell.visible).toBe(false);
    glow.set("a");
    expect(built).toBe(1);
  });

  it("material sem emissivo (basic) passa sem erro; id desconhecido não acende nada", () => {
    const basic = new THREE.MeshBasicMaterial();
    const glow = createGlow([obj("a", [basic])], () => false);
    expect(() => {
      glow.set("a");
      glow.update(0);
      glow.set("nenhum");
      glow.update(0);
    }).not.toThrow();
  });

  it("material em lista (caixa chanfrada com 7 grupos) e o mesmo material repetido na lista", () => {
    const a = phong();
    const b = phong();
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [a, b, a, b, a, b, a]));
    const o: InteractiveObject = { id: "a", place: "x", roots: [root], material: "madeira", verb: () => "a", enabled: () => true, act: () => {} };
    const glow = createGlow([o], () => false);
    glow.set("a");
    glow.update(0);
    const once = a.emissive.r;
    glow.update(0);
    expect(a.emissive.r).toBeCloseTo(once, 10);
    glow.set(null);
    expect(a.emissive.getHex()).toBe(0);
    expect(b.emissive.getHex()).toBe(0);
  });

  it("dispose devolve o emissivo e não cria nem descarta material", () => {
    const a = phong();
    let disposed = 0;
    a.addEventListener("dispose", () => disposed++);
    const glow = createGlow([obj("a", [a])], () => false);
    glow.set("a");
    glow.update(0);
    glow.dispose();
    expect(a.emissive.getHex()).toBe(0);
    expect(disposed).toBe(0);
  });
});
