import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { validateRoomLight } from "../../render/light/spec";
import { CINZA_LIGHT, HD_PIECES, buildMugGeometry, nameStatic } from "./hd";

describe("luz da sala cinza", () => {
  it("é válida e tem a lâmpada no grupo A", () => {
    expect(validateRoomLight(CINZA_LIGHT)).toEqual([]);
    expect(CINZA_LIGHT.main.A).toBe("lampada");
    expect(CINZA_LIGHT.emitters.some((e) => e.group === "A" && e.kind === "sphere")).toBe(true);
  });
});

describe("peças novas", () => {
  it("ids únicos e ordem crescente", () => {
    const ids = HD_PIECES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const order = HD_PIECES.map((p) => p.order);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(ids).toEqual(["piso", "paredes", "caneca"]);
  });
  it("a caneca tem entre 1500 e 6000 triângulos e espessura de parede", () => {
    const parts = buildMugGeometry(THREE);
    const tris = parts.reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
    expect(tris).toBeGreaterThanOrEqual(1500);
    expect(tris).toBeLessThanOrEqual(6000);
    const box = new THREE.Box3().setFromBufferAttribute(parts[0].attributes.position as THREE.BufferAttribute);
    expect(box.max.y - box.min.y).toBeGreaterThan(0.08);
    expect(box.max.y - box.min.y).toBeLessThan(0.11);
  });
});

describe("chave de luz estável", () => {
  const tree = () => {
    const root = new THREE.Group();
    const a = new THREE.Group();
    const g = new THREE.BoxGeometry();
    const m1 = new THREE.Mesh(g);
    m1.name = "tampo";
    const m2 = new THREE.Mesh(g);
    const lote = new THREE.Mesh(new THREE.BoxGeometry());
    lote.name = "cinza:lote:3|0|1|0";
    a.add(m1, m2);
    root.add(a, lote);
    return { root, m1, m2, lote };
  };
  it("dá chave única e repetível a toda malha sem mexer no nome; o lote usa o próprio nome; separa geometria compartilhada", () => {
    const x = tree();
    nameStatic(x.root, "cinza", (geo) => geo.clone());
    const y = tree();
    nameStatic(y.root, "cinza", (geo) => geo.clone());
    expect(x.m1.userData.lightKey).toBe(y.m1.userData.lightKey);
    expect(x.m1.userData.lightKey).not.toBe(x.m2.userData.lightKey);
    expect(String(x.m1.userData.lightKey).startsWith("cinza:")).toBe(true);
    expect(x.m1.name).toBe("tampo");
    expect(x.lote.userData.lightKey).toBe("cinza:lote:3|0|1|0");
    expect(x.m1.geometry).not.toBe(x.m2.geometry);
  });
});

describe("quem recebe luz assada", () => {
  it("material sem luz (emissor) não recebe, mesmo com a marca de assado", async () => {
    const { receivesBaked } = await import("./hd");
    const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    m.material.userData.surface = { lit: false, baked: true };
    expect(receivesBaked(m)).toBe(false);
    m.material.userData.surface = { lit: true, baked: true };
    expect(receivesBaked(m)).toBe(true);
  });
});
