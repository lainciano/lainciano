import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ANCHORS, createLightUniforms, createSurface, patchShader } from "./surface";

const physical = () => ({ vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader });
const count = (s: string, sub: string) => s.split(sub).length - 1;
const compile = (m: THREE.Material) => {
  const shader = { ...physical(), uniforms: {} as Record<string, THREE.IUniform> };
  m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  return shader;
};

describe("âncoras do three instalado", () => {
  it("cada âncora aparece exatamente uma vez no shader do MeshStandardMaterial", () => {
    const s = physical();
    for (const a of ANCHORS.vertex) expect(count(s.vertexShader, a)).toBe(1);
    for (const a of ANCHORS.fragment) expect(count(s.fragmentShader, a)).toBe(1);
  });
  it("sem a âncora, o remendo lança com o nome dela e a palavra three", () => {
    expect(() => patchShader({ vertexShader: "void main(){}", fragmentShader: "void main(){}" }, true)).toThrow(/three[\s\S]*#include|#include[\s\S]*three/);
  });
});

describe("remendo", () => {
  it("material com luz assada: atributos no vértice, direção em vista, grupos no fragmento", () => {
    const s = physical();
    patchShader(s, true);
    expect(s.vertexShader).toContain("attribute vec4 aLa");
    expect(s.vertexShader).toContain("mat3(viewMatrix)");
    expect(s.vertexShader).toContain("decodeRgbm(");
    expect(s.fragmentShader).toContain("uGroupA");
    expect(s.fragmentShader).toContain("irradiance += ");
    expect(s.fragmentShader).not.toContain("attribute");
  });
  it("material sem luz assada: nenhum atributo novo, soma a luz plana", () => {
    const s = physical();
    patchShader(s, false);
    expect(s.vertexShader).not.toContain("attribute vec4 aLa");
    expect(s.fragmentShader).toContain("uUnbaked");
    expect(s.fragmentShader).not.toContain("vIrrA");
  });
});

describe("createSurface", () => {
  const light = createLightUniforms(THREE);
  it("ORM liga ao, rugosidade e metal à mesma textura", () => {
    const orm = new THREE.Texture();
    const m = createSurface(THREE, { ormMap: orm }, light);
    expect(m.aoMap).toBe(orm);
    expect(m.roughnessMap).toBe(orm);
    expect(m.metalnessMap).toBe(orm);
  });
  it("os uniformes da luz são os mesmos objetos (pesos ao vivo)", () => {
    const sh = compile(createSurface(THREE, {}, light));
    expect(sh.uniforms.uGroupA).toBe(light.uGroupA);
    expect(sh.uniforms.uUnbaked).toBe(light.uUnbaked);
  });
  it("lit: false não altera o shader", () => {
    const before = physical();
    const sh = compile(createSurface(THREE, { lit: false }, light));
    expect(sh.vertexShader).toBe(before.vertexShader);
    expect(sh.fragmentShader).toBe(before.fragmentShader);
  });
  it("baked: false compila sem os atributos e com a luz plana; a chave de programa separa os três casos", () => {
    const a = createSurface(THREE, { baked: false }, light);
    const sh = compile(a);
    expect(sh.vertexShader).not.toContain("attribute vec4 aLa");
    expect(sh.fragmentShader).toContain("uUnbaked");
    const keys = new Set([a, createSurface(THREE, {}, light), createSurface(THREE, { lit: false }, light)].map((m) => m.customProgramCacheKey()));
    expect(keys.size).toBe(3);
  });
  it("repassa alphaTest, vertexColors e alphaToCoverage", () => {
    const m = createSurface(THREE, { alphaTest: 0.5, vertexColors: true, alphaToCoverage: true }, light);
    expect(m.alphaTest).toBe(0.5);
    expect(m.vertexColors).toBe(true);
    expect(m.alphaToCoverage).toBe(true);
  });
});
