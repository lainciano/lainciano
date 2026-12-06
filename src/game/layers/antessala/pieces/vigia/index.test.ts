import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHdKit } from "../../../../render/hdKit";
import { createLightUniforms } from "../../../../render/surface";
import type { Own } from "../../../types";
import type { DogInput } from "./animator";
import { clampInput, createDog } from "./index";

beforeEach(() => vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }) }) }) }));
afterEach(() => vi.unstubAllGlobals());

const own = Object.assign(<T extends { dispose(): void }>(r: T) => r, { add() {} }) as Own;
const kit = () => createHdKit(THREE, createLightUniforms(THREE));
const INPUT: DogInput = { pose: "em-pe", speed: 1, turn: 0.5, lookAt: [1, 0.5, 1], wag: 1, ears: 0, bark: false, breathing: 0 };
const drawables = (root: THREE.Object3D) => {
  let n = 0;
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) n++;
  });
  return n;
};

describe("o Vigia montado", () => {
  it("degrau A: corpo, cascas de pelo e córnea; dentro do orçamento", () => {
    const dog = createDog(THREE, kit(), own, "A");
    // corpo (~27 mil) + cascas de pelo (7 × ~7 mil, só perto da câmera)
    expect(dog.triangles).toBeLessThanOrEqual(80_000);
    expect(drawables(dog.root)).toBeLessThanOrEqual(3);
    dog.update(INPUT, 1 / 60, 0);
    dog.dispose();
    dog.dispose();
  });
  it("degrau C: sem pelo, no máximo 2 malhas", () => {
    expect(drawables(createDog(THREE, kit(), own, "C").root)).toBeLessThanOrEqual(2);
  });
  it("tirar a chave encurta o alcance de desenho do corpo", () => {
    const dog = createDog(THREE, kit(), own, "A");
    const before = dog.body.geometry.drawRange.count;
    dog.setKey(false);
    expect(dog.body.geometry.drawRange.count).toBeLessThan(before === Infinity ? Number.MAX_VALUE : before);
    dog.setKey(true);
    expect(dog.body.geometry.drawRange.count).toBe(Infinity);
  });
});

describe("o que cada degrau aceita", () => {
  it("A aceita tudo", () => expect(clampInput("A", INPUT, 1)).toEqual(INPUT));
  it("B não anda de perto, anda de longe", () => {
    expect(clampInput("B", INPUT, 2)).toMatchObject({ speed: 0, turn: 0, wag: 1 });
    expect(clampInput("B", INPUT, 6).speed).toBe(1);
  });
  it("C só as poses", () => expect(clampInput("C", INPUT, 6)).toMatchObject({ speed: 0, turn: 0, wag: 0, lookAt: null }));
});
