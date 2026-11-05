import type * as THREE from "three";
import { mergeGeometries, type MergePart } from "../../../render/slab";

/**
 * Montagem de uma peça de vários pedaços numa malha só, com um ATLAS de textura (B10): cada pedaço escolhe uma célula
 * do atlas (esmalte, borracha, cromado…) e a UV dele, que nasce de 0 a 1 (`chamferBox` em modo `face`, cilindros), é
 * encolhida para dentro da célula. O resultado é uma geometria, um material, uma chamada de desenho. Sem three em
 * tempo de execução (o módulo chega por parâmetro).
 */

/** Célula do atlas em UV (0..1, v para cima como a textura do kit). */
export type Cell = { u0: number; v0: number; u1: number; v1: number };

/** Atlas de `cols × rows` células iguais; a célula `i` conta da esquerda para a direita, de cima para baixo. */
export function atlasCell(cols: number, rows: number, i: number, inset = 0.004): Cell {
  const col = i % cols;
  const row = Math.floor(i / cols);
  return { u0: col / cols + inset, u1: (col + 1) / cols - inset, v1: 1 - row / rows - inset, v0: 1 - (row + 1) / rows + inset };
}

/** Encolhe a UV de uma geometria (já em 0..1) para dentro da célula, no lugar. */
export function remapUv(geo: THREE.BufferGeometry, cell: Cell): THREE.BufferGeometry {
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    const u = Math.min(1, Math.max(0, uv.getX(i)));
    const v = Math.min(1, Math.max(0, uv.getY(i)));
    uv.setXY(i, cell.u0 + u * (cell.u1 - cell.u0), cell.v0 + v * (cell.v1 - cell.v0));
  }
  uv.needsUpdate = true;
  return geo;
}

export type Assembly = {
  /** Soma uma geometria na célula, com a pose dada (posição, rotação em radianos x/y/z, escala). A geometria é descartada. */
  add(geo: THREE.BufferGeometry, cell: Cell, at?: { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }): void;
  /** Junta tudo numa geometria (a de cada pedaço já foi descartada). */
  build(): THREE.BufferGeometry;
  /** Triângulos acumulados até agora. */
  triangles(): number;
};

export function createAssembly(T: typeof THREE): Assembly {
  const parts: MergePart[] = [];
  return {
    add(geo, cell, at = {}) {
      remapUv(geo, cell);
      const matrix = new T.Matrix4().compose(
        new T.Vector3(at.x ?? 0, at.y ?? 0, at.z ?? 0),
        new T.Quaternion().setFromEuler(new T.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, "YXZ")),
        new T.Vector3(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1),
      );
      parts.push({ geo, matrix });
    },
    build() {
      const merged = mergeGeometries(T, parts);
      for (const p of parts) p.geo.dispose();
      parts.length = 0;
      return merged;
    },
    triangles: () => parts.reduce((s, p) => s + (p.geo.index ? p.geo.index.count : p.geo.getAttribute("position").count) / 3, 0),
  };
}
