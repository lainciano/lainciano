import { describe, expect, it } from "vitest";
import { polygonize, roundCone, skinWeight, smin, type Part } from "./sculpt";

describe("escultor · poligonização", () => {
  const sphere = (x: number, y: number, z: number) => Math.hypot(x, y, z) - 0.01;
  const mesh = polygonize(sphere, { min: [-0.01, -0.01, -0.01], max: [0.01, 0.01, 0.01], cell: 0.001 });

  it("vértices na superfície e normais para fora", () => {
    expect(mesh.positions.length / 3).toBeGreaterThan(500);
    for (let v = 0; v < mesh.positions.length; v += 3) {
      const [x, y, z] = [mesh.positions[v], mesh.positions[v + 1], mesh.positions[v + 2]];
      expect(Math.abs(Math.hypot(x, y, z) - 0.01)).toBeLessThan(1e-4);
      expect(mesh.normals[v] * x + mesh.normals[v + 1] * y + mesh.normals[v + 2] * z).toBeGreaterThan(0);
    }
  });

  it("triângulos com a frente para fora (sentido anti-horário visto de fora)", () => {
    const p = mesh.positions;
    let out = 0;
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [mesh.indices[t] * 3, mesh.indices[t + 1] * 3, mesh.indices[t + 2] * 3];
      const e1 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const e2 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (n[0] * p[a] + n[1] * p[a + 1] + n[2] * p[a + 2] > 0) out++;
    }
    expect(out).toBe(mesh.indices.length / 3);
  });
});

describe("escultor · formas e pesos", () => {
  it("cone arredondado: zero na superfície das pontas", () => {
    expect(roundCone(0, 0, -0.01, [0, 0, 0], [0, 0, 0.05], 0.01, 0.005)).toBeCloseTo(0, 6);
    expect(roundCone(0, 0, 0.055, [0, 0, 0], [0, 0, 0.05], 0.01, 0.005)).toBeCloseTo(0, 6);
  });
  it("smin funde abaixo do mínimo só dentro da costura", () => {
    expect(smin(0.01, 0.01, 0.004)).toBeLessThan(0.01);
    expect(smin(0.01, 0.02, 0.004)).toBe(0.01);
  });
  it("pesos: só pai e filho dividem; dois dedos vizinhos não", () => {
    const parts: Part[] = [
      { bone: 1, cls: 0, d: (x, y, z) => roundCone(x, y, z, [0, 0, 0], [0.03, 0, 0], 0.008, 0.008) },
      { bone: 2, cls: 0, d: (x, y, z) => roundCone(x, y, z, [0.03, 0, 0], [0.06, 0, 0], 0.008, 0.007) },
      { bone: 3, cls: 1, d: (x, y, z) => roundCone(x, y, z, [0, 0, 0.017], [0.06, 0, 0.017], 0.008, 0.007) },
    ];
    const linked = (a: number, b: number) => Math.abs(a - b) === 1 && a < 3 && b < 3;
    const atJoint = skinWeight(parts, linked, 0.006, 0.03, 0.008, 0);
    expect(atJoint.wb).toBeGreaterThan(0.3);
    const between = skinWeight(parts, linked, 0.006, 0.015, 0, 0.0085);
    expect(between.b === 3 || between.a === 3 ? between.wb === 0 || between.b === between.a : true).toBe(true);
  });
});
