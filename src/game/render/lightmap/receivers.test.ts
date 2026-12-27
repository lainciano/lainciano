import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createLightUniforms, createSurface } from "../surface";
import { composeLightmap, LM_CHANNELS } from "./compose";
import type { LightmapFile } from "./format";
import { applyLightmap, layoutLightmap, lightmapReceivers, texelReceivers } from "./receivers";

const light = createLightUniforms(THREE);
const own = <T,>(r: T) => r;

/** Piso 2 × 3 m em y = 0 (duas malhas, dois materiais marcados "piso") e uma parede norte de 2 × 1 m. */
function room() {
  const root = new THREE.Group();
  const mat = (tag: string) => {
    const m = createSurface(THREE, {}, light);
    m.userData.lightmap = tag;
    return m;
  };
  const floorA = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.5, 4, 3).rotateX(-Math.PI / 2).translate(0, 0, -0.75), mat("piso"));
  const floorB = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.5, 4, 3).rotateX(-Math.PI / 2).translate(0, 0, 0.75), mat("piso"));
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 4, 2).translate(0, 0.5, -1.5), mat("parede-norte"));
  const loose = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), createSurface(THREE, {}, light));
  for (const [m, n] of [[floorA, "a"], [floorB, "b"], [wall, "n"], [loose, "x"]] as const) m.name = n;
  root.add(floorA, floorB, wall, loose);
  root.updateMatrixWorld(true);
  return { root, floorA, floorB, wall, loose };
}

describe("layoutLightmap", () => {
  it("uma ilha por marca, o piso juntando as duas malhas, na densidade pedida", () => {
    const r = room();
    const rec = lightmapReceivers(r.root);
    expect(rec.map((m) => m.name)).toEqual(["a", "b", "n"]);
    const lay = layoutLightmap(rec, { density: 10, width: 64, pad: 2 });
    expect(lay.skipped).toEqual([]);
    const piso = lay.islands.find((i) => i.name === "piso");
    expect(piso && [piso.w, piso.h]).toEqual([21, 31]);
    expect(piso?.frame.normal).toEqual([0, 1, 0]);
    const norte = lay.islands.find((i) => i.name === "parede-norte");
    expect(norte?.frame.normal).toEqual([0, 0, 1]);
    // texels: piso inteiro + parede inteira
    expect(texelReceivers(lay).count).toBe(21 * 31 + 21 * 11);
  });

  it("recusa a ilha que não é plana", () => {
    const r = room();
    r.floorB.position.y = 0.05;
    r.root.updateMatrixWorld(true);
    const lay = layoutLightmap(lightmapReceivers(r.root), { density: 10, width: 64, pad: 2 });
    expect(lay.skipped.map((s) => s.name)).toEqual(["piso"]);
  });
});

function fileFor(lay: ReturnType<typeof layoutLightmap>): LightmapFile {
  const tex = texelReceivers(lay);
  const total = new Float32Array(tex.count * LM_CHANNELS).fill(0.5);
  const { planes } = composeLightmap({ width: lay.width, height: lay.height, islands: lay.islands, pixel: tex.pixel, total, direct: new Float32Array(total.length) }, { sigmaIndirect: 1, sigmaDirect: 0, ambient: [0, 0, 0], pad: 2 });
  return { room: "sala", width: lay.width, height: lay.height, density: lay.density, islands: lay.islands, planes };
}

describe("applyLightmap", () => {
  it("UV2 dentro da ilha, gêmeo do material com o remendo do lightmap, texturas em meio-float", () => {
    const r = room();
    const rec = lightmapReceivers(r.root);
    const file = fileFor(layoutLightmap(rec, { density: 10, width: 64, pad: 2 }));
    const srcMat = r.floorA.material;
    const out = applyLightmap(THREE, file, rec, light, own);
    expect(out.applied).toEqual(["a", "b", "n"]);
    const uv = r.floorA.geometry.getAttribute("aLmUv");
    expect(uv.count).toBe(r.floorA.geometry.getAttribute("position").count);
    const piso = file.islands.find((i) => i.name === "piso")!;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i) * file.width).toBeGreaterThanOrEqual(piso.x + 0.5 - 1e-4);
      expect(uv.getX(i) * file.width).toBeLessThanOrEqual(piso.x + piso.w - 0.5 + 1e-4);
      expect(uv.getY(i) * file.height).toBeGreaterThanOrEqual(piso.y + 0.5 - 1e-4);
    }
    const twin = r.floorA.material as THREE.MeshStandardMaterial;
    expect(twin).not.toBe(srcMat);
    expect(twin.userData.surface).toEqual({ lit: true, baked: true, lightmap: true });
    expect(twin.userData.lightmap).toBe("piso");
    expect((srcMat as THREE.Material).userData.surface.lightmap).toBeUndefined();
    const shader = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
    twin.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    const tex = shader.uniforms.uLmA.value as THREE.DataTexture;
    expect(tex.type).toBe(THREE.HalfFloatType);
    expect(tex.image.width).toBe(file.width);
    expect(r.loose.geometry.getAttribute("aLmUv")).toBeUndefined();
  });

  it("malha que saiu do plano (geometria mudou depois do assado) fica com a luz por vértice", () => {
    const r = room();
    const file = fileFor(layoutLightmap(lightmapReceivers(r.root), { density: 10, width: 64, pad: 2 }));
    r.wall.position.z = 0.3;
    r.root.updateMatrixWorld(true);
    const before = r.wall.material;
    const out = applyLightmap(THREE, file, lightmapReceivers(r.root), light, own);
    expect(out.skipped).toEqual([{ name: "n", reason: "fora" }]);
    expect(r.wall.material).toBe(before);
    expect(r.wall.geometry.getAttribute("aLmUv")).toBeUndefined();
  });

  it("arquivo sem os planos esperados: nada muda", () => {
    const r = room();
    const file = { ...fileFor(layoutLightmap(lightmapReceivers(r.root), { density: 10, width: 64, pad: 2 })), planes: [] };
    const out = applyLightmap(THREE, file, lightmapReceivers(r.root), light, own);
    expect(out.applied).toEqual([]);
    expect(out.skipped.every((s) => s.reason === "planos")).toBe(true);
  });
});
