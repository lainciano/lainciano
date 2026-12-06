import { describe, expect, it } from "vitest";
import { adaptiveScale, INITIAL_SCALE, isSoftware, LEVELS, levelFromSearch, pickLevel, targetFormat, targetSize, type Caps, type ScaleState } from "./level";

const caps = (o: Partial<Caps> = {}): Caps => ({ renderer: "ANGLE (NVIDIA GeForce GTX 1660 SUPER)", halfFloatTarget: true, coarse: false, maxSamples: 8, ...o });
const run = (s: ScaleState, ms: number, n: number, range = LEVELS.alto.frameMs) => {
  for (let i = 0; i < n; i++) s = adaptiveScale(s, ms, range);
  return s;
};

describe("níveis", () => {
  it("tabela", () => {
    expect(LEVELS.alto).toMatchObject({ maxHeight: 1080, msaa: 4, ao: true, bloom: true, texScale: 1 });
    expect(LEVELS.medio).toMatchObject({ maxHeight: 720, msaa: 2 });
    expect(LEVELS.baixo).toMatchObject({ maxHeight: 480, msaa: 0, ao: false, bloom: false, texScale: 0.5, frameMs: [33, 45] });
  });
  it("reflexo do piso molhado: 1024 no alto (como a prova), 512 no médio, nada no baixo", () => {
    expect([LEVELS.alto.mirror, LEVELS.medio.mirror, LEVELS.baixo.mirror]).toEqual([1024, 512, 0]);
  });
  it("software", () => {
    expect(isSoftware("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))")).toBe(true);
    expect(isSoftware("llvmpipe (LLVM 17.0.6, 256 bits)")).toBe(true);
    expect(isSoftware("Microsoft Basic Render Driver")).toBe(true);
    expect(isSoftware("ANGLE (NVIDIA GeForce GTX 1660 SUPER)")).toBe(false);
  });
  it("escolha", () => {
    expect(pickLevel(caps(), null)).toEqual({ level: "alto", software: false });
    expect(pickLevel(caps({ coarse: true }), null)).toEqual({ level: "medio", software: false });
    expect(pickLevel(caps({ halfFloatTarget: false }), null)).toEqual({ level: "baixo", software: false });
    expect(pickLevel(caps({ renderer: "ANGLE (… SwiftShader …)" }), null)).toEqual({ level: "baixo", software: true });
    expect(pickLevel(caps({ renderer: "llvmpipe" }), "alto")).toEqual({ level: "alto", software: true });
  });
  it("formato do alvo", () => {
    expect(targetFormat(caps(), "alto")).toEqual({ halfFloat: true, samples: 4 });
    expect(targetFormat(caps({ maxSamples: 0 }), "alto")).toEqual({ halfFloat: true, samples: 0 });
    expect(targetFormat(caps({ halfFloatTarget: false }), "medio")).toEqual({ halfFloat: false, samples: 2 });
  });
  it("tamanho do alvo, para baixo ao par", () => {
    expect(targetSize("alto", 3840, 2160, 1)).toEqual({ width: 1920, height: 1080 });
    expect(targetSize("alto", 1920, 1080, 0.88)).toEqual({ width: 1688, height: 950 });
    expect(targetSize("baixo", 800, 500, 0.5)).toEqual({ width: 384, height: 240 });
    expect(targetSize("baixo", 1, 1, 0.5)).toEqual({ width: 2, height: 2 });
  });
  it("nível pela URL só com debug", () => {
    expect(levelFromSearch("?nivel=baixo", true)).toBe("baixo");
    expect(levelFromSearch("?nivel=baixo", false)).toBe(null);
    expect(levelFromSearch("?nivel=ultra", true)).toBe(null);
  });
});

describe("resolução adaptativa", () => {
  it("60 quadros de 30 ms no alto: desce uma vez, para 0,88", () => {
    expect(run(INITIAL_SCALE, 30, 60).scale).toBeCloseTo(0.88, 6);
  });
  it("nunca abaixo de 0,5", () => {
    expect(run(INITIAL_SCALE, 60, 2000).scale).toBe(0.5);
  });
  it("amostra acima de 250 ms (pausa) e inválida não mudam nada", () => {
    expect(adaptiveScale(INITIAL_SCALE, 2000, LEVELS.alto.frameMs)).toEqual(INITIAL_SCALE);
    expect(adaptiveScale(INITIAL_SCALE, NaN, LEVELS.alto.frameMs)).toEqual(INITIAL_SCALE);
    expect(adaptiveScale(INITIAL_SCALE, 0, LEVELS.alto.frameMs)).toEqual(INITIAL_SCALE);
  });
  it("5 janelas calmas a 16,7 ms sobem um passo; uma janela ruim depois da tentativa desfaz e trava 30 s", () => {
    const low = run(INITIAL_SCALE, 30, 34);
    expect(low.scale).toBeCloseTo(0.88, 6);
    const calm4 = run(low, 16.7, 60 * 4);
    expect(calm4.scale).toBeCloseTo(0.88, 6);
    const up = run(calm4, 16.7, 60);
    expect(up.scale).toBeCloseTo(0.88 * 1.06, 6);
    const back = run(up, 30, 34);
    expect(back.scale).toBeCloseTo(0.88, 6);
    expect(run(back, 16.7, 60 * 20).scale).toBeCloseTo(0.88, 6);
    expect(run(back, 16.7, 60 * 40).scale).toBeGreaterThan(0.88);
  });
  it("em 1 fica em 1", () => {
    expect(run(INITIAL_SCALE, 16.7, 60 * 10).scale).toBe(1);
  });
});
