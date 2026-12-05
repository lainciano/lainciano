import type * as THREE from "three";
import { encodeOct, encodeRgbm, encodeSec } from "../light/codec";
import { BYTES_PER_VERTEX, geometryHash, LAYOUT, type LightChunk } from "../light/format";
import type { Emitter, Rgb, RoomLight, V3 } from "../light/spec";
import type { BakeGeometry, Receivers, TraceResult } from "./tracer";

/**
 * Ponte entre a cena montada e o traçador (spec do transplante §3.3): junta a geometria em mundo com um albedo por
 * triângulo, tira os receptores (um por vértice) de cada malha que recebe luz e empacota o resultado no formato do
 * `.light.bin`. O hash usa a geometria LOCAL, a mesma que `applyLight` confere no jogo.
 */

function linearAlbedo(mat: THREE.Material | undefined): Rgb {
  const m = mat as (THREE.Material & { color?: THREE.Color }) | undefined;
  const a = m?.userData?.albedo as Rgb | undefined;
  if (a) return a;
  // A cor do three já está no espaço de trabalho linear.
  return m?.color ? [m.color.r, m.color.g, m.color.b] : [0.5, 0.5, 0.5];
}

/** Junta malhas (as que recebem e as que só fazem sombra) em mundo, com índice e albedo por triângulo. */
export function collectGeometry(meshes: readonly THREE.Mesh[], occluders: readonly THREE.Mesh[]): BakeGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const alb: number[] = [];
  const v = { x: 0, y: 0, z: 0 };
  for (const mesh of [...meshes, ...occluders]) {
    mesh.updateWorldMatrix(true, false);
    const g = mesh.geometry;
    const p = g.attributes.position;
    const e = mesh.matrixWorld.elements;
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.x = p.getX(i);
      v.y = p.getY(i);
      v.z = p.getZ(i);
      pos.push(e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12], e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13], e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14]);
    }
    const index = g.index ? Array.from(g.index.array) : Array.from({ length: p.count }, (_, i) => i);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = g.groups.length > 0 ? g.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
    for (const grp of groups) {
      const color = linearAlbedo(mats[grp.materialIndex ?? 0]);
      const end = Math.min(index.length, grp.start + grp.count);
      for (let i = grp.start; i + 2 < end; i += 3) {
        idx.push(index[i] + base, index[i + 1] + base, index[i + 2] + base);
        alb.push(color[0], color[1], color[2]);
      }
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), albedo: new Float32Array(alb) };
}

/** Posição e normal de cada vértice da malha, em mundo. */
export function collectReceivers(mesh: THREE.Mesh): Receivers {
  mesh.updateWorldMatrix(true, false);
  const p = mesh.geometry.attributes.position;
  const n = mesh.geometry.attributes.normal;
  const e = mesh.matrixWorld.elements;
  // Matriz das normais = inversa transposta do 3×3 do mundo; para rotação e escala uniforme basta o 3×3 e normalizar.
  const positions = new Float32Array(p.count * 3);
  const normals = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    positions[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    positions[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    positions[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const a = n ? n.getX(i) : 0;
    const b = n ? n.getY(i) : 0;
    const c = n ? n.getZ(i) : 0;
    const nx = e[0] * a + e[4] * b + e[8] * c;
    const ny = e[1] * a + e[5] * b + e[9] * c;
    const nz = e[2] * a + e[6] * b + e[10] * c;
    const l = Math.hypot(nx, ny, nz) || 1;
    normals[i * 3] = nx / l;
    normals[i * 3 + 1] = ny / l;
    normals[i * 3 + 2] = nz / l;
  }
  return { positions, normals };
}

/** Empacota o resultado do traçador para uma malha (16 bytes por vértice). `r` traz só os vértices desta malha. */
export function packChunk(mesh: THREE.Mesh, r: TraceResult, light: RoomLight): LightChunk {
  const g = mesh.geometry;
  const count = g.attributes.position.count;
  const data = new Uint8Array(count * BYTES_PER_VERTEX);
  const amb = light.ambient;
  for (let i = 0; i < count; i++) {
    const at = i * BYTES_PER_VERTEX;
    encodeRgbm(r.A[i * 3] + amb[0], r.A[i * 3 + 1] + amb[1], r.A[i * 3 + 2] + amb[2], data, at + LAYOUT.la);
    encodeOct(r.dirA[i * 3], r.dirA[i * 3 + 1], r.dirA[i * 3 + 2], data, at + LAYOUT.da);
    encodeRgbm(r.B[i * 3], r.B[i * 3 + 1], r.B[i * 3 + 2], data, at + LAYOUT.lb);
    encodeOct(r.dirB[i * 3], r.dirB[i * 3 + 1], r.dirB[i * 3 + 2], data, at + LAYOUT.db);
    for (let k = 0; k < 4; k++) data[at + LAYOUT.ls + k] = encodeSec(r.S[i * 4 + k]);
  }
  return { name: mesh.name, vertexCount: count, hash: geometryHash(g.attributes.position.array, g.attributes.normal.array), data };
}

/* ------------------------------------------------------------------ luz para o worker (sem funções) */

const SKY_W = 32;
const SKY_H = 16;

export type WireEmitter =
  | Exclude<Emitter, { kind: "portal" }>
  | { kind: "portal-table"; group: Emitter["group"]; corners: readonly [V3, V3, V3, V3]; table: number[] };
export type WireLight = Omit<RoomLight, "emitters"> & { emitters: WireEmitter[] };

const cell = (d: V3): number => {
  const theta = Math.acos(Math.max(-1, Math.min(1, d[1])));
  const phi = Math.atan2(d[2], d[0]) + Math.PI;
  const row = Math.min(SKY_H - 1, Math.floor((theta / Math.PI) * SKY_H));
  const col = Math.min(SKY_W - 1, Math.floor((phi / (2 * Math.PI)) * SKY_W));
  return row * SKY_W + col;
};

/**
 * O céu distante de um portal vira uma tabela por direção (32 × 16, em latitude e longitude), que atravessa para o
 * `Worker` (funções não atravessam). A spec já pede isso: "o exterior distante entra como tabela por direção".
 */
export function serializeLight(light: RoomLight): WireLight {
  return {
    ...light,
    emitters: light.emitters.map((e): WireEmitter => {
      if (e.kind !== "portal") return e;
      const table: number[] = [];
      for (let row = 0; row < SKY_H; row++)
        for (let col = 0; col < SKY_W; col++) {
          const theta = ((row + 0.5) / SKY_H) * Math.PI;
          const phi = ((col + 0.5) / SKY_W) * 2 * Math.PI - Math.PI;
          const c = e.sky([Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)]);
          table.push(c[0], c[1], c[2]);
        }
      return { kind: "portal-table", group: e.group, corners: e.corners, table };
    }),
  };
}

export function skyFromTable(w: Extract<WireEmitter, { kind: "portal-table" }>): Emitter {
  return {
    kind: "portal",
    group: w.group,
    corners: w.corners,
    sky: (d) => {
      const i = cell(d) * 3;
      return [w.table[i], w.table[i + 1], w.table[i + 2]];
    },
  };
}

export function deserializeLight(w: WireLight): RoomLight {
  return { ...w, emitters: w.emitters.map((e) => (e.kind === "portal-table" ? skyFromTable(e) : e)) };
}
