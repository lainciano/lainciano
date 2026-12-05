import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { createLook, readCaps } from "./look";

function fakeRenderer(o: { renderer?: string; halfFloat?: boolean; maxSamples?: number } = {}) {
  const info = { render: { calls: 0, triangles: 0 } };
  const gl = {
    RENDERER: 0x1f01,
    getExtension: (n: string) => (n === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null),
    getParameter: () => o.renderer ?? "ANGLE (NVIDIA GeForce GTX 1660 SUPER)",
  };
  return {
    info,
    capabilities: { maxSamples: o.maxSamples ?? 8, isWebGL2: true },
    extensions: { has: (n: string) => (n === "EXT_color_buffer_float" || n === "EXT_color_buffer_half_float" ? (o.halfFloat ?? true) : false) },
    getContext: () => gl,
    setRenderTarget: vi.fn(),
    clear: vi.fn(),
    render: vi.fn(() => {
      info.render.calls += 1;
      info.render.triangles += 10;
    }),
    compileAsync: vi.fn(async () => {}),
    autoClear: true,
  } as unknown as THREE.WebGLRenderer;
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera();

describe("capacidades", () => {
  it("lê o nome da placa, o meio-float e as amostras", () => {
    expect(readCaps(fakeRenderer({ renderer: "llvmpipe", halfFloat: false, maxSamples: 4 }), true)).toEqual({ renderer: "llvmpipe", halfFloatTarget: false, coarse: true, maxSamples: 4 });
  });
});

describe("cadeia de quadro", () => {
  it("software sem meio-float: nível baixo, alvo de 8 bits sem MSAA", () => {
    const look = createLook(THREE, fakeRenderer({ renderer: "SwiftShader", halfFloat: false }), { coarse: false, forced: null });
    look.resize(800, 500);
    const i = look.info();
    expect(i).toMatchObject({ level: "baixo", software: true, halfFloat: false, samples: 0 });
    expect(i.target).toEqual({ width: 768, height: 480 });
  });
  it("alto a 1080p, e 60 quadros de 30 ms descem a escala para 0,88 (1688×950)", () => {
    const r = fakeRenderer();
    const look = createLook(THREE, r, { coarse: false, forced: null });
    look.resize(1920, 1080);
    expect(look.info()).toMatchObject({ level: "alto", halfFloat: true, samples: 4, scale: 1, target: { width: 1920, height: 1080 } });
    for (let k = 0; k < 60; k++) look.render(scene, camera, k / 60, 30);
    expect(look.info().scale).toBeCloseTo(0.88, 6);
    expect(look.info().target).toEqual({ width: 1688, height: 950 });
  });
  it("render devolve as chamadas da cena separadas do pós", () => {
    const r = fakeRenderer();
    const look = createLook(THREE, r, { coarse: false, forced: "medio" });
    look.resize(1280, 720);
    const out = look.render(scene, camera, 0, 16);
    expect(out.sceneCalls).toBe(1);
    expect(r.info.render.calls).toBeGreaterThan(5);
  });
  it("no baixo, sem oclusão nem brilho: cena + 1 passe", () => {
    const r = fakeRenderer();
    const look = createLook(THREE, r, { coarse: false, forced: "baixo" });
    look.resize(800, 500);
    look.render(scene, camera, 0, 16);
    expect(r.info.render.calls).toBe(2);
  });
  it("trocar de nível refaz os alvos; dispose solta tudo e é idempotente", () => {
    const look = createLook(THREE, fakeRenderer(), { coarse: false, forced: null });
    look.resize(1280, 720);
    expect(look.info().liveTargets).toBeGreaterThan(3);
    look.setLevel("baixo");
    expect(look.info().level).toBe("baixo");
    expect(look.info().target.height).toBe(480);
    look.dispose();
    look.dispose();
    expect(look.info().liveTargets).toBe(0);
  });
});
