import { describe, expect, it } from "vitest";
import { emitterArea, emitterPower, validateRoomLight, type RoomLight } from "./spec";

const quad = (y: number, s = 1) => [[0, y, 0], [s, y, 0], [s, y, s], [0, y, s]] as const;
const base = (): RoomLight => ({
  room: "sala",
  main: { A: "lampada", B: null },
  secondary: ["fluorescente", null],
  secondaryColor: [[1, 1, 1], [1, 1, 1]],
  emitters: [{ kind: "sphere", group: "A", center: [0, 2, 0], radius: 0.04, radiance: [5, 4, 3] }],
  ambient: [0, 0, 0],
});

describe("validateRoomLight", () => {
  it("aceita uma sala válida", () => expect(validateRoomLight(base())).toEqual([]));
  it("acusa mais de 4 secundários", () => {
    const s = { ...base(), secondary: ["a", "b", "c", "d", "e"], secondaryColor: Array(5).fill([1, 1, 1]) } as RoomLight;
    expect(validateRoomLight(s).join()).toMatch(/secund/);
  });
  it("acusa emissor em secundário sem nome", () => {
    const s = { ...base(), emitters: [{ kind: "rect", group: 1, corners: quad(2), radiance: [1, 1, 1] }] } as RoomLight;
    expect(validateRoomLight(s).join()).toMatch(/sem nome/);
  });
  it("acusa emissor no grupo B quando B não existe", () => {
    const s = { ...base(), emitters: [{ kind: "sphere", group: "B", center: [0, 1, 0], radius: 0.1, radiance: [1, 1, 1] }] } as RoomLight;
    expect(validateRoomLight(s).join()).toMatch(/grupo B/);
  });
  it("acusa retângulo degenerado", () => {
    const s = { ...base(), emitters: [{ kind: "rect", group: "A", corners: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], radiance: [1, 1, 1] }] } as RoomLight;
    expect(validateRoomLight(s).join()).toMatch(/área/);
  });
  it("acusa radiância negativa ou NaN", () => {
    const s = { ...base(), emitters: [{ kind: "sphere", group: "A", center: [0, 1, 0], radius: 0.1, radiance: [1, NaN, -1] }] } as RoomLight;
    expect(validateRoomLight(s).join()).toMatch(/radiância/);
  });
  it("acusa cores secundárias de tamanho errado", () => {
    const s = { ...base(), secondaryColor: [[1, 1, 1]] } as RoomLight;
    expect(validateRoomLight(s).join()).toMatch(/secondaryColor/);
  });
});

describe("área e potência", () => {
  it("retângulo 2×3 tem área 6", () => {
    expect(emitterArea({ kind: "rect", group: "A", corners: [[0, 0, 0], [2, 0, 0], [2, 0, 3], [0, 0, 3]], radiance: [1, 1, 1] })).toBeCloseTo(6, 6);
  });
  it("esfera de raio 0,5 tem área π", () => {
    expect(emitterArea({ kind: "sphere", group: "A", center: [0, 0, 0], radius: 0.5, radiance: [1, 1, 1] })).toBeCloseTo(Math.PI, 6);
  });
  it("retângulo 1×1 de radiância 1 tem potência π", () => {
    const p = emitterPower({ kind: "rect", group: "A", corners: quad(0), radiance: [1, 1, 1] });
    p.forEach((v) => expect(v).toBeCloseTo(Math.PI, 6));
  });
  it("portal de céu uniforme 2 tem potência 2π por m²", () => {
    const p = emitterPower({ kind: "portal", group: "A", corners: quad(0), sky: () => [2, 2, 2] });
    p.forEach((v) => expect(v).toBeCloseTo(2 * Math.PI, 6));
  });
});
