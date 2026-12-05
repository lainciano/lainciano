import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { decodeRgbm, decodeSec } from "../light/codec";
import { BYTES_PER_VERTEX, geometryHash, LAYOUT, readLight, writeLight } from "../light/format";
import type { RoomLight } from "../light/spec";
import { collectGeometry, collectReceivers, packChunk, serializeLight, skyFromTable } from "./collect";
import { buildBvh, traceIrradiance, type TraceResult } from "./tracer";

const spec = (over: Partial<RoomLight> = {}): RoomLight => ({
  room: "sala",
  main: { A: "a", B: null },
  secondary: ["s", null, null, null],
  secondaryColor: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]],
  emitters: [{ kind: "rect", group: "A", corners: [[-0.5, 2, -0.5], [0.5, 2, -0.5], [0.5, 2, 0.5], [-0.5, 2, 0.5]], radiance: [2, 2, 2] }],
  ambient: [0.05, 0.05, 0.05],
  ...over,
});

function placed() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x808080 }));
  mesh.position.set(10, 1, 0);
  mesh.rotation.y = Math.PI / 2;
  mesh.name = "sala:piso";
  mesh.updateMatrixWorld(true);
  return mesh;
}

describe("coleta", () => {
  it("geometria em mundo, um albedo por triângulo, userData.albedo vence a cor", () => {
    const m = placed();
    const g = collectGeometry([m], []);
    expect(g.indices.length).toBe(6);
    expect(g.albedo.length).toBe(6);
    for (let i = 0; i < g.positions.length; i += 3) expect(g.positions[i + 1]).toBeCloseTo(1, 6);
    expect(g.positions[0]).toBeGreaterThan(9);
    m.material = new THREE.MeshStandardMaterial({ color: 0xffffff });
    m.material.userData.albedo = [0.3, 0.2, 0.1];
    expect(Array.from(collectGeometry([m], []).albedo.subarray(0, 3)).map((v) => +v.toFixed(3))).toEqual([0.3, 0.2, 0.1]);
  });
  it("receptores em mundo com normal girada", () => {
    const r = collectReceivers(placed());
    expect(r.positions.length).toBe(12);
    expect(r.normals[1]).toBeCloseTo(1, 6);
    expect(r.positions[0]).toBeGreaterThan(9);
  });
});

describe("empacotamento", () => {
  it("16 bytes por vértice, hash das posições locais, ambiente somado em A", () => {
    const m = placed();
    const n = m.geometry.attributes.position.count;
    const r: TraceResult = { A: new Float32Array(n * 3).fill(0.5), B: new Float32Array(n * 3), dirA: new Float32Array(n * 3), dirB: new Float32Array(n * 3), S: new Float32Array(n * 4).fill(0.25) };
    const c = packChunk(m, r, spec());
    expect(c.data.length).toBe(n * BYTES_PER_VERTEX);
    expect(c.hash).toBe(geometryHash(m.geometry.attributes.position.array, m.geometry.attributes.normal.array));
    expect(decodeRgbm(c.data, LAYOUT.la)[0]).toBeCloseTo(0.55, 2);
    expect(decodeSec(c.data[LAYOUT.ls])).toBeCloseTo(0.25, 2);
  });
  it("de ponta a ponta: duas execuções com a mesma semente dão os mesmos bytes", () => {
    const m = placed();
    const run = () => {
      const geo = collectGeometry([m], []);
      const rec = collectReceivers(m);
      const r = traceIrradiance(geo, buildBvh(geo), spec(), rec, { samples: 32, bounces: 2, seed: 0x51a });
      return writeLight({ room: "sala", variant: "base", main: { A: "a", B: null }, secondary: ["s", null, null, null], chunks: [packChunk(m, r, spec())] });
    };
    const a = run();
    expect(Buffer.from(run()).equals(Buffer.from(a))).toBe(true);
    expect(readLight(a).ok).toBe(true);
  });
});

describe("luz para o worker", () => {
  it("portal vira tabela de céu por direção; o resto passa como está", () => {
    const s = spec({ emitters: [...spec().emitters, { kind: "portal", group: "A", corners: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], sky: (d) => (d[1] > 0 ? [3, 3, 3] : [1, 1, 1]) }] });
    const wire = serializeLight(s);
    expect(() => structuredClone(wire)).not.toThrow();
    const back = skyFromTable(wire.emitters[1] as Extract<(typeof wire.emitters)[number], { kind: "portal-table" }>);
    expect(back.kind).toBe("portal");
    if (back.kind === "portal") {
      expect(back.sky([0, 1, 0])[0]).toBeCloseTo(3, 6);
      expect(back.sky([0, -1, 0])[0]).toBeCloseTo(1, 6);
    }
  });
});
