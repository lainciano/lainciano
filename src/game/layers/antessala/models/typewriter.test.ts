import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { atlasCell } from "./assemble";
import { bedY, keyGeometry, KEYS_PER_ROW, KEY_ROWS, paperProfile, TYPEWRITER, typewriterKeys } from "./typewriter";
import { KEY_ATLAS, KEY_CELL } from "./typewriter.textures";

describe("máquina de escrever · teclado", () => {
  const keys = typewriterKeys();

  it("4 fileiras de 11, 44 teclas", () => {
    expect(KEY_ROWS * KEYS_PER_ROW).toBe(44);
    expect(keys).toHaveLength(44);
    for (let r = 0; r < KEY_ROWS; r++) expect(keys.filter((k) => k.row === r)).toHaveLength(KEYS_PER_ROW);
  });

  it("nenhuma tecla se sobrepõe a outra em XZ (as de cima dão folga ao disco)", () => {
    const min = 2 * TYPEWRITER.key.rTop;
    let closest = Infinity;
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) closest = Math.min(closest, Math.hypot(keys[i].x - keys[j].x, keys[i].z - keys[j].z));
    expect(closest).toBeGreaterThan(min + 0.003);
  });

  it("as fileiras andam para trás, ficam escalonadas e o conjunto é centrado e cabe na base", () => {
    for (let r = 1; r < KEY_ROWS; r++) {
      const a = keys.find((k) => k.row === r - 1 && k.col === 0)!;
      const b = keys.find((k) => k.row === r && k.col === 0)!;
      expect(b.z).toBeLessThan(a.z);
      expect(b.x).not.toBeCloseTo(a.x, 4);
      expect(b.y).toBeGreaterThan(a.y);
    }
    const xs = keys.map((k) => k.x);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0, 9);
    expect(Math.max(...xs.map(Math.abs)) + TYPEWRITER.key.rTop).toBeLessThan(TYPEWRITER.w / 2 - 0.02);
  });

  it("a base de cada tecla fica na rampa", () => {
    for (const k of keys) expect(k.y).toBeCloseTo(bedY(k.z), 9);
    expect(bedY(0)).toBeGreaterThan(bedY(0.1));
  });

  it("a tecla tem 24 triângulos, normais unitárias e UV dentro das células certas", () => {
    const g = keyGeometry(THREE);
    expect(g.index!.count / 3).toBe(24);
    const nor = g.getAttribute("normal");
    for (let i = 0; i < nor.count; i++) expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeCloseTo(1, 5);
    // winding: a normal geométrica de cada triângulo concorda com a normal armazenada (FrontSide só desenha faces para fora)
    const pos = g.getAttribute("position");
    const ix = g.index!;
    for (let t = 0; t < ix.count; t += 3) {
      const [a, b, c] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
      const P = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const cross = new THREE.Vector3().crossVectors(P(b).sub(P(a)), P(c).sub(P(a)));
      const avg = new THREE.Vector3();
      for (const i of [a, b, c]) avg.add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)));
      expect(cross.dot(avg), `triângulo ${t / 3}`).toBeGreaterThan(0);
    }
    const top = atlasCell(KEY_ATLAS.cols, KEY_ATLAS.rows, KEY_CELL.top, 0.01);
    const side = atlasCell(KEY_ATLAS.cols, KEY_ATLAS.rows, KEY_CELL.side, 0.01);
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      const inCell = (c: typeof top) => uv.getX(i) >= c.u0 - 1e-6 && uv.getX(i) <= c.u1 + 1e-6 && uv.getY(i) >= c.v0 - 1e-6 && uv.getY(i) <= c.v1 + 1e-6;
      expect(inCell(top) || inCell(side)).toBe(true);
    }
  });
});

describe("máquina de escrever · folha", () => {
  const p = paperProfile();
  it("sobe, sai do rolo inclinada para trás e fica à frente do cilindro", () => {
    expect(p.length).toBeGreaterThan(4);
    const last = p[p.length - 1];
    const prev = p[p.length - 2];
    expect(last[1]).toBeGreaterThan(prev[1]);
    expect(last[0]).toBeLessThan(prev[0]); // para trás (−z)
    expect(Math.hypot(last[0] - prev[0], last[1] - prev[1])).toBeCloseTo(TYPEWRITER.paper.straight, 6);
    const { platen } = TYPEWRITER;
    // a parte curva nunca entra no rolo
    for (const [z, y] of p.slice(0, -1)) expect(Math.hypot(z - platen.z, y - platen.y)).toBeGreaterThan(platen.r);
  });
});
