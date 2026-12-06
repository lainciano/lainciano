import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHdKit, legacyColor, shininessToRoughness } from "./hdKit";
import { createLightUniforms } from "./surface";

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }) });
});
afterEach(() => vi.unstubAllGlobals());

const kit = () => createHdKit(THREE, createLightUniforms(THREE));

describe("superfícies e pintura", () => {
  it("surface: mesma chave, mesmo material", () => {
    const k = kit();
    expect(k.surface("x", { roughness: 0.4 })).toBe(k.surface("x", { roughness: 0.9 }));
  });
  it("paint de cor é sRGB com anisotropia 8; de dado é sem espaço de cor", () => {
    const k = kit();
    const c = k.paint("c", () => {}, 256, "color");
    expect(c.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(c.anisotropy).toBe(8);
    expect(k.paint("d", () => {}, 256, "data").colorSpace).toBe(THREE.NoColorSpace);
    expect(k.paint("c", () => {}, 256, "color")).toBe(c);
  });
});

describe("compatível com as peças antigas", () => {
  it("phong devolve o material físico sem luz assada, com a rugosidade convertida", () => {
    const m = kit().phong({ shininess: 12 }) as THREE.MeshStandardMaterial;
    expect(m.isMeshStandardMaterial).toBe(true);
    expect(m.roughness).toBeCloseTo(shininessToRoughness(12), 6);
    expect(m.userData.surface).toEqual({ lit: true, baked: false });
  });
  it("phong lê a cor como o kit antigo (hex linear)", () => {
    const m = kit().phong({ color: 0x808080 });
    expect(m.color.r).toBeCloseTo(0x80 / 255, 6);
  });
  it("baked devolve um gêmeo com luz assada, um por origem, com os mesmos mapas", () => {
    const k = kit();
    const tex = new THREE.Texture();
    const m = k.phong({ map: tex });
    const twin = k.baked(m) as THREE.MeshStandardMaterial;
    expect(twin).not.toBe(m);
    expect(k.baked(m)).toBe(twin);
    expect(twin.map).toBe(tex);
    expect(twin.userData.surface).toEqual({ lit: true, baked: true });
  });
  it("basic sem escrita de cor (o corpo de sombra do jogador) continua sem escrever cor", () => {
    const m = kit().basic({ colorWrite: false, depthWrite: false });
    expect(m.colorWrite).toBe(false);
    expect(m.depthWrite).toBe(false);
  });

  it("basic opaco vira emissivo sem luz; transparente continua Basic", () => {
    const k = kit();
    const a = k.basic({ color: 0xff0000 }) as THREE.MeshStandardMaterial;
    expect(a.isMeshStandardMaterial).toBe(true);
    expect(a.emissive.r).toBeGreaterThan(0.9);
    expect(a.color.r).toBe(0);
    expect((k.basic({ color: 0xffffff, transparent: true, opacity: 0.3 }) as THREE.MeshBasicMaterial).isMeshBasicMaterial).toBe(true);
  });
  it("texture continua sem espaço de cor (pixels antigos são lineares)", () => {
    expect(kit().texture("t", () => {}, 64).colorSpace).toBe(THREE.NoColorSpace);
  });
  it("dispose descarta materiais e texturas, e é idempotente", () => {
    const k = kit();
    const m = k.surface("x", {});
    const t = k.paint("c", () => {}, 256, "color");
    const dm = vi.spyOn(m, "dispose");
    const dt = vi.spyOn(t, "dispose");
    k.dispose();
    k.dispose();
    expect(dm).toHaveBeenCalledTimes(1);
    expect(dt).toHaveBeenCalledTimes(1);
  });
});

describe("conversões", () => {
  it("shininessToRoughness: 0 → 1, muito alto → ≥ 0,25, monótona", () => {
    expect(shininessToRoughness(0)).toBe(1);
    expect(shininessToRoughness(1000)).toBeGreaterThanOrEqual(0.25);
    expect(shininessToRoughness(30)).toBeLessThan(shininessToRoughness(12));
  });
  it("legacyColor lê hex como linear", () => {
    expect(legacyColor(THREE, 0x336699).g).toBeCloseTo(0x66 / 255, 6);
  });
});
