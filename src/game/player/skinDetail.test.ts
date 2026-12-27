import { describe, expect, it } from "vitest";
import type { Digit } from "./handSculpt";
import { JOINT_AMP, skinDetail } from "./skinDetail";

// um dedo reto ao longo de +x, dorso em +y: junta da base em x = 0, do meio em 0,04, da ponta em 0,065
const finger: Digit = {
  cls: 1,
  nail: 1,
  knuckle: 1,
  segs: [
    { a: [0, 0, 0], b: [0.04, 0, 0], ra: 0.01, rb: 0.009, dorsal: [0, 1, 0], bone: 1 },
    { a: [0.04, 0, 0], b: [0.065, 0, 0], ra: 0.009, rb: 0.008, dorsal: [0, 1, 0], bone: 2 },
    { a: [0.065, 0, 0], b: [0.085, 0, 0], ra: 0.008, rb: 0.007, dorsal: [0, 1, 0], bone: 3 },
  ],
};
const hand = { o: [0, 0, 0] as [number, number, number], x: [0, 0, 1] as [number, number, number], y: [1, 0, 0] as [number, number, number], z: [0, -1, 0] as [number, number, number], back: [0, 1, 0] as [number, number, number] };

const run = (points: number[][], normals: number[][]) => skinDetail(new Float32Array(points.flat()), new Float32Array(normals.flat()), [finger], hand);

describe("pele · coordenadas do detalhe fino (vincos das juntas, linhas da palma, veias)", () => {
  it("no dorso da junta do meio: s ≈ 0, para cima ≈ 1, peso da junta do meio (PIP)", () => {
    const { joint } = run([[0.04, 0.009, 0]], [[0, 1, 0]]);
    expect(joint[0]).toBeCloseTo(0, 4);
    expect(joint[1]).toBeGreaterThan(0.9);
    expect(Math.abs(joint[2])).toBeLessThan(0.05);
    expect(joint[3]).toBeCloseTo(JOINT_AMP[1], 2);
  });

  it("na palma da junta da ponta: para cima negativo, s com sinal (para a ponta é positivo)", () => {
    const { joint } = run([[0.067, -0.008, 0]], [[0, -1, 0]]);
    expect(joint[0]).toBeCloseTo(0.002, 4);
    expect(joint[1]).toBeLessThan(-0.9);
    expect(joint[3]).toBeGreaterThan(0.5 * JOINT_AMP[2]);
  });

  it("no meio da falange (longe das juntas) o peso some: a interpolação entre juntas não desenha vinco", () => {
    const { joint } = run([[0.02, 0.0095, 0]], [[0, 1, 0]]);
    expect(joint[3]).toBe(0);
  });

  it("de lado: o terceiro canal dá o lado (−1..1) para o arco das rugas", () => {
    const { joint } = run([[0.04, 0, 0.009]], [[0, 0, 1]]);
    expect(joint[2]).toBeGreaterThan(0.9);
  });

  it("palma: coordenadas no referencial da mão (m) e o lado (dorso +, palma −) pela normal", () => {
    const { palm } = run(
      [
        [0.03, 0.01, 0.012],
        [0.03, -0.01, 0.012],
      ],
      [
        [0, 1, 0],
        [0, -1, 0],
      ],
    );
    expect(palm[0]).toBeCloseTo(0.012, 5);
    expect(palm[1]).toBeCloseTo(0.03, 5);
    expect(palm[2]).toBeCloseTo(-0.01, 5);
    expect(palm[3]).toBeCloseTo(1, 3);
    expect(palm[6]).toBeCloseTo(0.01, 5);
    expect(palm[7]).toBeCloseTo(-1, 3);
  });
});
