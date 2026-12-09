import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { RAIN_STRIDE, rainField } from "../../render/life/rainField";
import { WINDOW } from "../antessala/places";
import { lifeDebug, RAIN_COVER, RAIN_REGIONS, steamFor, windowQuads } from "./life";

describe("vida da portaria (F1)", () => {
  it("o vapor segue o café: nada antes do fogo; a chaleira cantando é o máximo; o bule esfria; bebido, a caneca para", () => {
    expect(steamFor("nada", 10)).toEqual({ kettle: 0, pot: 0, mug: 0 });
    expect(steamFor("fosforo", 10).kettle).toBe(0);
    expect(steamFor("fogo", 0).kettle).toBeLessThan(steamFor("fogo", 30).kettle);
    expect(steamFor("cantou", 0).kettle).toBe(1);
    expect(steamFor("coado", 0).pot).toBeGreaterThan(steamFor("coado", 300).pot);
    expect(steamFor("coado", 300).pot).toBeGreaterThan(0.3);
    expect(steamFor("caneca", 0).mug).toBeGreaterThan(0.9);
    expect(steamFor("bebido", 0).mug).toBe(0);
    expect(steamFor("cantou", Number.NaN).kettle).toBe(1);
  });

  it("?raio=1 prende o clarão no alto; ?raio=ciclo cai a cada 6 s; ?chuva=1 molha", () => {
    expect(lifeDebug("")).toEqual({});
    expect(lifeDebug("?raio=1").hold).toBeCloseTo(0.85);
    expect(lifeDebug("?raio=0.4").hold).toBeCloseTo(0.4);
    expect(lifeDebug("?raio=0")).toEqual({});
    expect(lifeDebug("?raio=ciclo")).toEqual({ every: 6 });
    expect(lifeDebug("?chuva=1&raio=1")).toEqual({ hold: 0.85, rain: true });
    expect(lifeDebug("?vapor=1")).toEqual({ steam: true });
  });

  it("as gotas ficam nas três vidraças da janela oeste, do lado da sala", () => {
    const quads = windowQuads(THREE);
    expect(quads).toHaveLength(3);
    const p = new THREE.Vector3();
    for (const q of quads) {
      p.setFromMatrixPosition(q.matrix);
      expect(p.x).toBeGreaterThan(WINDOW.wallX - 0.2);
      expect(p.x).toBeLessThan(WINDOW.wallX);
      expect(p.y).toBeGreaterThan(WINDOW.sill);
      expect(p.y).toBeLessThan(WINDOW.top);
      expect(p.z).toBeGreaterThan(WINDOW.z0);
      expect(p.z).toBeLessThan(WINDOW.z1);
      // a normal aponta para dentro da sala (+x)
      const n = new THREE.Vector3(0, 0, 1).transformDirection(q.matrix);
      expect(n.x).toBeGreaterThan(0.9);
    }
  });

  it("a chuva não cai dentro do prédio nem debaixo do telhado da varanda, e cabe no teto", () => {
    const f = rainField(RAIN_REGIONS, RAIN_COVER, 1717, 3200);
    const n = f.length / RAIN_STRIDE;
    expect(n).toBeGreaterThan(1500);
    expect(n).toBeLessThanOrEqual(3200);
    for (let i = 0; i < n; i++) {
      const x = f[i * RAIN_STRIDE];
      const z = f[i * RAIN_STRIDE + 1];
      for (const c of RAIN_COVER) expect(x >= c.min[0] && x <= c.max[0] && z >= c.min[2] && z <= c.max[2]).toBe(false);
    }
  });
});
