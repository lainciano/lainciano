import type * as THREE from "three";
import { lightKey } from "../light/apply";
import { encodeOct, encodeRgbm, encodeSec } from "../light/codec";
import { BYTES_PER_VERTEX, geometryHash, LAYOUT, type LightChunk } from "../light/format";
import type { Emitter, Rgb, RoomLight, V3 } from "../light/spec";
import type { BakeGeometry, Receivers, TraceResult } from "./tracer";

/**
 * Ponte entre a cena montada e o traçador (spec do transplante §3.3): junta a geometria em mundo com um albedo por
 * triângulo, tira os receptores (um por vértice) de cada malha que recebe luz e empacota o resultado no formato do
 * `.light.bin`. O hash usa a geometria LOCAL, a mesma que `applyLight` confere no jogo.
 */

const MAX_ALBEDO = 0.9;
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Média de cor de uma textura (0–1, no espaço dos pixels), guardada em `userData.mean`; lida do canvas na 1ª vez. */
function textureMean(t: THREE.Texture): readonly [number, number, number] | null {
  const cached = t.userData.mean as [number, number, number] | undefined;
  if (cached) return cached;
  const img = t.image as CanvasImageSource | undefined;
  if (!img || typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  const m: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k] / 255 / 256;
  t.userData.mean = m;
  return m;
}

/**
 * Albedo linear de um material para o assador: `userData.albedo` se a peça disser; senão a cor vezes a média da
 * textura (convertida de sRGB quando é de cor), com teto de 0,9 (nada real devolve toda a luz).
 */
export function albedoOf(mat: THREE.Material | undefined): Rgb {
  const m = mat as (THREE.Material & { color?: THREE.Color; map?: THREE.Texture | null }) | undefined;
  const given = m?.userData?.albedo as Rgb | undefined;
  const base: [number, number, number] = given ? [given[0], given[1], given[2]] : m?.color ? [m.color.r, m.color.g, m.color.b] : [0.5, 0.5, 0.5];
  const map = given ? null : m?.map;
  const mean = map ? textureMean(map) : null;
  if (mean && map) {
    const srgb = map.colorSpace === "srgb";
    for (let k = 0; k < 3; k++) base[k] *= srgb ? toLinear(mean[k]) : mean[k];
  }
  return [Math.min(MAX_ALBEDO, base[0]), Math.min(MAX_ALBEDO, base[1]), Math.min(MAX_ALBEDO, base[2])];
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
      const color = albedoOf(mats[grp.materialIndex ?? 0]);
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
  // Material de lado de trás (o interior de uma cúpula): a face que se vê olha para o outro lado.
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const flip = mat?.side === 1 ? -1 : 1;
  // Matriz das normais = inversa transposta do 3×3 do mundo; para rotação e escala uniforme basta o 3×3 e normalizar.
  // Sentido das faces (enrolamento), somado por vértice: é o que o three desenha como frente. Normal de vértice que
  // discorda dele (perfis torneados invertidos, por exemplo) é virada, senão o receptor sai para o lado de dentro.
  const wind = new Float32Array(p.count * 3);
  const idx = mesh.geometry.index;
  const tri = idx ? idx.count : p.count;
  for (let t = 0; t + 2 < tri; t += 3) {
    const a = idx ? idx.getX(t) : t;
    const b = idx ? idx.getX(t + 1) : t + 1;
    const c = idx ? idx.getX(t + 2) : t + 2;
    const ux = p.getX(b) - p.getX(a);
    const uy = p.getY(b) - p.getY(a);
    const uz = p.getZ(b) - p.getZ(a);
    const vx = p.getX(c) - p.getX(a);
    const vy = p.getY(c) - p.getY(a);
    const vz = p.getZ(c) - p.getZ(a);
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      wind[v * 3] += fx;
      wind[v * 3 + 1] += fy;
      wind[v * 3 + 2] += fz;
    }
  }
  const positions = new Float32Array(p.count * 3);
  const normals = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    positions[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    positions[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    positions[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    let a = n ? n.getX(i) : wind[i * 3];
    let b = n ? n.getY(i) : wind[i * 3 + 1];
    let c = n ? n.getZ(i) : wind[i * 3 + 2];
    if (a * wind[i * 3] + b * wind[i * 3 + 1] + c * wind[i * 3 + 2] < 0) {
      a = -a;
      b = -b;
      c = -c;
    }
    const nx = e[0] * a + e[4] * b + e[8] * c;
    const ny = e[1] * a + e[5] * b + e[9] * c;
    const nz = e[2] * a + e[6] * b + e[10] * c;
    const l = (Math.hypot(nx, ny, nz) || 1) * flip;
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
  return { name: lightKey(mesh), vertexCount: count, hash: geometryHash(g.attributes.position.array, g.attributes.normal.array), data };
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

/* ------------------------------------------------------------------ coleta final */

/**
 * Passo final de coleta (spec do transplante §3.3): cada receptor vira a média ponderada dos vizinhos a menos de
 * `radius` com a normal quase igual (cosseno > 0,8), peso 1 − d/r. Tira o ruído de baixa frequência da luz indireta
 * sem misturar faces opostas (os dois lados de uma parede fina) nem coisas longe; com `group` (a malha de cada
 * receptor), só dentro da mesma malha (a lâmpada não contamina a cúpula). Só a indireta entra na média. Determinístico.
 */
export function smoothReceivers(positions: Float32Array, normals: Float32Array, r: TraceResult, radius: number, group?: Uint32Array): TraceResult {
  const n = positions.length / 3;
  if (!(radius > 0) || n === 0) return r;
  const out: TraceResult = { A: new Float32Array(n * 3), B: new Float32Array(n * 3), dirA: new Float32Array(n * 3), dirB: new Float32Array(n * 3), S: new Float32Array(n * 4) };
  const cell = (v: number) => Math.floor(v / radius);
  const dA = r.direct?.A;
  const dB = r.direct?.B;
  const dS = r.direct?.S;
  const grid = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = `${cell(positions[i * 3])},${cell(positions[i * 3 + 1])},${cell(positions[i * 3 + 2])}`;
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  }
  for (let i = 0; i < n; i++) {
    const px = positions[i * 3];
    const py = positions[i * 3 + 1];
    const pz = positions[i * 3 + 2];
    const cx = cell(px);
    const cy = cell(py);
    const cz = cell(pz);
    let wsum = 0;
    const a = [0, 0, 0, 0, 0, 0];
    const s = [0, 0, 0, 0];
    const d = [0, 0, 0, 0, 0, 0];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!list) continue;
          for (const j of list) {
            // só a indireta entra na média: a direta (sem ruído com amostragem do emissor) fica onde está
            const dist = Math.hypot(positions[j * 3] - px, positions[j * 3 + 1] - py, positions[j * 3 + 2] - pz);
            if (dist > radius) continue;
            const cos = normals[i * 3] * normals[j * 3] + normals[i * 3 + 1] * normals[j * 3 + 1] + normals[i * 3 + 2] * normals[j * 3 + 2];
            if (j !== i && (cos <= 0.8 || (group && group[j] !== group[i]))) continue;
            const w = j === i ? 1 : 1 - dist / radius;
            wsum += w;
            for (let c = 0; c < 3; c++) {
              a[c] += (r.A[j * 3 + c] - (dA?.[j * 3 + c] ?? 0)) * w;
              a[3 + c] += (r.B[j * 3 + c] - (dB?.[j * 3 + c] ?? 0)) * w;
              d[c] += r.dirA[j * 3 + c] * w;
              d[3 + c] += r.dirB[j * 3 + c] * w;
            }
            for (let k = 0; k < 4; k++) s[k] += (r.S[j * 4 + k] - (dS?.[j * 4 + k] ?? 0)) * w;
          }
        }
    for (let c = 0; c < 3; c++) {
      out.A[i * 3 + c] = Math.max(0, a[c] / wsum + (dA?.[i * 3 + c] ?? 0));
      out.B[i * 3 + c] = Math.max(0, a[3 + c] / wsum + (dB?.[i * 3 + c] ?? 0));
    }
    for (let k = 0; k < 4; k++) out.S[i * 4 + k] = Math.max(0, s[k] / wsum + (dS?.[i * 4 + k] ?? 0));
    for (let g = 0; g < 2; g++) {
      const l = Math.hypot(d[g * 3], d[g * 3 + 1], d[g * 3 + 2]);
      const target = g === 0 ? out.dirA : out.dirB;
      if (l > 0) for (let c = 0; c < 3; c++) target[i * 3 + c] = d[g * 3 + c] / l;
    }
  }
  return out;
}
