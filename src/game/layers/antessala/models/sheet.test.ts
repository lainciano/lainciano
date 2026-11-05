import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bentSheet, profileLengths, profileNormals } from "./sheet";

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

/** Volume com sinal (positivo = faces para fora) e se cada aresta é compartilhada por exatamente duas faces. */
function solidness(g: THREE.BufferGeometry) {
  const pos = g.getAttribute("position");
  const idx = g.index!;
  const key = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 1e6)).join(",");
  const edges = new Map<string, number>();
  const directed = new Map<string, number>();
  let volume = 0;
  const v = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
  for (let t = 0; t < idx.count; t += 3) {
    const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const k = [key(p), key(q)].sort().join("|");
      edges.set(k, (edges.get(k) ?? 0) + 1);
      const d = `${key(p)}>${key(q)}`;
      directed.set(d, (directed.get(d) ?? 0) + 1);
    }
    volume += v(a).dot(new THREE.Vector3().crossVectors(v(b), v(c))) / 6;
  }
  return { volume, open: [...edges.values()].filter((n) => n !== 2).length, repeated: [...directed.values()].filter((n) => n !== 1).length };
}

describe("folha curva", () => {
  it("o perfil reto tem normais à esquerda de quem anda e comprimento acumulado", () => {
    const p: [number, number][] = [[0, 0], [1, 0], [2, 0]];
    for (const n of profileNormals(p)) expect(n[0]).toBeCloseTo(0, 9), expect(n[1]).toBeCloseTo(1, 9);
    expect(profileLengths(p)).toEqual([0, 1, 2]);
  });

  it("é um sólido fechado com as faces para fora (a sombra da lâmpada precisa dele)", () => {
    for (const along of ["x", "z"] as const) {
      for (const flip of [false, true]) {
        const g = bentSheet(THREE, {
          profile: [[0, 0], [0.05, 0.004], [0.1, 0.006], [0.15, 0.004], [0.2, 0]],
          width: 0.1,
          thickness: 0.001,
          along,
          flip,
          plain: [0.5, 0.5],
          across: 2,
        });
        const s = solidness(g);
        expect(s.open, `arestas abertas (${along}, flip ${flip})`).toBe(0);
        expect(Math.abs(s.volume)).toBeGreaterThan(0);
        // sinal do volume: o mesmo dos dois lados do perfil (as faces olham para fora); some se alguma estiver virada
        expect(s.volume).toBeGreaterThan(0);
        // orientação coerente: cada aresta orientada aparece uma vez só (uma tampa invertida repete o sentido de uma aresta vizinha)
        expect(s.repeated, `arestas orientadas repetidas (${along}, flip ${flip})`).toBe(0);
        // winding por triângulo: a normal geométrica concorda com a armazenada (uma tampa invertida não muda o volume o bastante)
        const pos = g.getAttribute("position");
        const nor = g.getAttribute("normal");
        const ix = g.index!;
        const P = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
        for (let t = 0; t < ix.count; t += 3) {
          const [a, b, c] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
          const cross = new THREE.Vector3().crossVectors(P(b).sub(P(a)), P(c).sub(P(a)));
          const avg = new THREE.Vector3();
          for (const i of [a, b, c]) avg.add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)));
          expect(cross.dot(avg), `triângulo ${t / 3} (${along}, flip ${flip})`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("a frente fica à esquerda do perfil e `flip` a troca", () => {
    const base = { profile: [[0, 0], [1, 0]] as [number, number][], width: 1, thickness: 0.002, along: "x" as const, plain: [0, 0] as [number, number] };
    for (const [flip, ny] of [[false, 1], [true, -1]] as const) {
      const g = bentSheet(THREE, { ...base, flip, uv: (u, v) => [0.25 + u * 0.5, 0.25 + v * 0.5] });
      const nor = g.getAttribute("normal");
      const uv = g.getAttribute("uv");
      // os vértices da frente são os únicos com UV dentro de (0,25..0,75); a normal deles aponta para ny
      let found = 0;
      for (let i = 0; i < uv.count; i++) {
        if (uv.getX(i) >= 0.25 && uv.getX(i) <= 0.75 && uv.getY(i) >= 0.25 && uv.getY(i) <= 0.75) {
          expect(nor.getY(i)).toBeCloseTo(ny, 6);
          found++;
        }
      }
      expect(found).toBe(4);
    }
  });

  it("conta triângulos: faces, bordas e pontas", () => {
    const g = bentSheet(THREE, { profile: [[0, 0], [1, 0], [2, 0], [3, 0]], width: 1, thickness: 0.001, along: "x", plain: [0, 0] });
    expect(tris(g)).toBe(3 * 2 * 2 + 2 * 3 * 2 + 2 * 2);
  });
});
