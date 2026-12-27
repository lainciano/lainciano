import type * as THREE from "three";
import { attachPatch, type LightmapUniforms, type LightUniforms } from "../surface";
import { islandSize, packIslands, planeDistance, planeFrame, paramOf, pointAt, uvOf, type Island, type V3 } from "./atlas";
import { decodePlanes } from "./compose";
import type { LightmapFile } from "./format";
import { rasterIsland } from "./raster";

/**
 * O lightmap da casca na cena (spec do transplante A2). A camada marca os materiais da casca com
 * `userData.lightmap = "<ilha>"` (piso, teto, parede-norte…); daqui saem o atlas e os texels que o assador traça
 * (`layoutLightmap`, `texelReceivers`) e, no jogo, a UV2 `aLmUv`, as texturas e o gêmeo do material que as lê
 * (`applyLightmap`). Malha que não casa com a ilha do arquivo segue com a luz por vértice (o padrão de antes).
 */

export const LIGHTMAP_DENSITY = 50;
export const LIGHTMAP_WIDTH = 512;
export const LIGHTMAP_PAD = 2;
/** Folga dos pontos amostrados até a borda da ilha e da beira do vão para dentro da peça (m). */
const INSET = 0.004;
const NUDGE = 0.003;
/** Quanto um vértice pode estar fora do plano ou da ilha para ainda casar (m e fração). */
const PLANE_SLACK = 0.01;
const PARAM_SLACK = 0.01;

export const lightmapTag = (mesh: THREE.Mesh): string | null => {
  if (Array.isArray(mesh.material)) return null;
  const tag = mesh.material?.userData?.lightmap;
  return typeof tag === "string" && tag ? tag : null;
};

/** As malhas de `root` cujo material tem a marca (e que `accept` aceita): simples, sem instância nem osso. */
export function lightmapReceivers(root: THREE.Object3D, accept: (mesh: THREE.Mesh) => boolean = () => true): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (lightmapTag(mesh) && accept(mesh)) out.push(mesh);
  });
  return out;
}

/** Triângulos da malha em mundo (9 números cada) e a normal média dela. */
export function worldTriangles(mesh: THREE.Mesh): { tris: Float32Array; points: Float32Array; normal: V3 } {
  mesh.updateWorldMatrix(true, false);
  const g = mesh.geometry;
  const p = g.attributes.position;
  const nrm = g.attributes.normal;
  const e = mesh.matrixWorld.elements;
  const points = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    points[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    points[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    points[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  const sum = [0, 0, 0];
  if (nrm) for (let i = 0; i < nrm.count; i++) for (let k = 0; k < 3; k++) sum[k] += [nrm.getX(i), nrm.getY(i), nrm.getZ(i)][k];
  const n = [e[0] * sum[0] + e[4] * sum[1] + e[8] * sum[2], e[1] * sum[0] + e[5] * sum[1] + e[9] * sum[2], e[2] * sum[0] + e[6] * sum[1] + e[10] * sum[2]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  const idx = g.index;
  const count = idx ? idx.count : p.count;
  const groups = g.groups.length > 0 ? g.groups : [{ start: 0, count }];
  const list: number[] = [];
  for (const grp of groups)
    for (let t = grp.start; t + 2 < Math.min(count, grp.start + grp.count); t += 3)
      for (let k = 0; k < 3; k++) {
        const v = idx ? idx.getX(t + k) : t + k;
        list.push(points[v * 3], points[v * 3 + 1], points[v * 3 + 2]);
      }
  return { tris: Float32Array.from(list), points, normal: [n[0] / l, n[1] / l, n[2] / l] };
}

export type LightmapLayout = {
  width: number;
  height: number;
  density: number;
  islands: Island[];
  /** Triângulos em mundo de cada ilha (todas as malhas dela juntas). */
  tris: Map<string, Float32Array>;
  /** Ilhas recusadas (não planas, normais que discordam). */
  skipped: { name: string; reason: string }[];
};

/** Agrupa as malhas pela marca, acha o plano de cada grupo e empacota as ilhas. */
export function layoutLightmap(receivers: readonly THREE.Mesh[], o: { density?: number; width?: number; pad?: number } = {}): LightmapLayout {
  const density = o.density ?? LIGHTMAP_DENSITY;
  const groups = new Map<string, THREE.Mesh[]>();
  for (const mesh of receivers) {
    const tag = lightmapTag(mesh);
    if (!tag) continue;
    const list = groups.get(tag);
    if (list) list.push(mesh);
    else groups.set(tag, [mesh]);
  }
  const ok: { name: string; frame: Island["frame"]; tris: Float32Array }[] = [];
  const skipped: LightmapLayout["skipped"] = [];
  for (const [name, meshes] of groups) {
    const parts = meshes.map(worldTriangles);
    const n0 = parts[0].normal;
    if (parts.some((p) => p.normal[0] * n0[0] + p.normal[1] * n0[1] + p.normal[2] * n0[2] < 0.999)) {
      skipped.push({ name, reason: "normais que discordam" });
      continue;
    }
    const f = planeFrame(
      parts.map((p) => p.points),
      n0,
    );
    if (!f.ok) {
      skipped.push({ name, reason: f.reason });
      continue;
    }
    const all = new Float32Array(parts.reduce((s, p) => s + p.tris.length, 0));
    let at = 0;
    for (const p of parts) {
      all.set(p.tris, at);
      at += p.tris.length;
    }
    ok.push({ name, frame: f.frame, tris: all });
  }
  const sized = ok.map((g) => ({ name: g.name, w: islandSize(Math.hypot(...g.frame.u), density), h: islandSize(Math.hypot(...g.frame.v), density) }));
  const pack = packIslands(sized, { width: o.width ?? LIGHTMAP_WIDTH, pad: o.pad ?? LIGHTMAP_PAD });
  const islands = pack.rects.map((r, i) => ({ ...r, frame: ok[i].frame }));
  return { width: pack.width, height: pack.height, density, islands, tris: new Map(ok.map((g) => [g.name, g.tris])), skipped };
}

/** Os texels que o assador traça: posição e normal em mundo, o pixel do atlas e a ilha de cada um. */
export function texelReceivers(layout: LightmapLayout): { positions: Float32Array; normals: Float32Array; pixel: Uint32Array; count: number } {
  const pos: number[] = [];
  const nor: number[] = [];
  const pix: number[] = [];
  for (const isl of layout.islands) {
    const r = rasterIsland(isl, layout.tris.get(isl.name) ?? new Float32Array(), { insetMeters: INSET, nudgeMeters: NUDGE });
    const n = isl.frame.normal;
    for (let j = 0; j < isl.h; j++)
      for (let i = 0; i < isl.w; i++) {
        const at = j * isl.w + i;
        if (!r.state[at]) continue;
        pos.push(...pointAt(isl.frame, r.s[at], r.t[at]));
        nor.push(n[0], n[1], n[2]);
        pix.push((isl.y + j) * layout.width + isl.x + i);
      }
  }
  return { positions: Float32Array.from(pos), normals: Float32Array.from(nor), pixel: Uint32Array.from(pix), count: pix.length };
}

/** UV2 de cada vértice da malha na ilha; `null` se algum vértice sai do plano ou da ilha (geometria mudou). */
export function lightmapUv(mesh: THREE.Mesh, island: Island, atlas: { width: number; height: number }): Float32Array | null {
  const { points } = worldTriangles(mesh);
  const out = new Float32Array((points.length / 3) * 2);
  for (let i = 0; i < points.length / 3; i++) {
    const p: V3 = [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]];
    if (Math.abs(planeDistance(island.frame, p)) > PLANE_SLACK) return null;
    const [s, t] = paramOf(island.frame, p);
    if (s < -PARAM_SLACK || s > 1 + PARAM_SLACK || t < -PARAM_SLACK || t > 1 + PARAM_SLACK) return null;
    const uv = uvOf(island, atlas, p);
    out[i * 2] = uv[0];
    out[i * 2 + 1] = uv[1];
  }
  return out;
}

export type LightmapOutcome = { applied: string[]; skipped: { name: string; reason: "ilha" | "fora" | "planos" }[] };

/**
 * Liga o lightmap às malhas: a UV2 `aLmUv` na geometria e um gêmeo do material (o original segue intacto para quem
 * mais o usa) com o remendo que lê as três texturas. As texturas (meio-float, filtro linear, sem mipmap) e os gêmeos
 * passam pelo `own`. Malha sem ilha ou fora dela fica como estava (luz por vértice).
 */
export function applyLightmap(
  three: typeof THREE,
  file: LightmapFile,
  receivers: readonly THREE.Mesh[],
  light: LightUniforms,
  own: <T extends { dispose(): void }>(r: T) => T,
): LightmapOutcome {
  const out: LightmapOutcome = { applied: [], skipped: [] };
  const planes = decodePlanes(file);
  if (!planes) {
    for (const m of receivers) out.skipped.push({ name: m.name, reason: "planos" });
    return out;
  }
  const texture = (data: Float32Array) => {
    const half = new Uint16Array(data.length);
    for (let i = 0; i < data.length; i++) half[i] = three.DataUtils.toHalfFloat(data[i]);
    const t = own(new three.DataTexture(half, file.width, file.height, three.RGBAFormat, three.HalfFloatType));
    t.minFilter = three.LinearFilter;
    t.magFilter = three.LinearFilter;
    t.wrapS = three.ClampToEdgeWrapping;
    t.wrapT = three.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.name = `lightmap:${file.room}`;
    t.needsUpdate = true;
    return t;
  };
  let uniforms: LightmapUniforms | null = null;
  const twins = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const islands = new Map(file.islands.map((i) => [i.name, i]));
  for (const mesh of receivers) {
    const tag = lightmapTag(mesh);
    const island = tag ? islands.get(tag) : undefined;
    const src = mesh.material as THREE.MeshStandardMaterial;
    if (!island || !src.isMeshStandardMaterial) {
      out.skipped.push({ name: mesh.name, reason: "ilha" });
      continue;
    }
    const uv = lightmapUv(mesh, island, file);
    if (!uv) {
      out.skipped.push({ name: mesh.name, reason: "fora" });
      continue;
    }
    uniforms ??= { uLmA: { value: texture(planes.A) }, uLmB: { value: texture(planes.B) }, uLmS: { value: texture(planes.S) } };
    mesh.geometry.setAttribute("aLmUv", new three.BufferAttribute(uv, 2));
    let twin = twins.get(src);
    if (!twin) {
      twin = own(src.clone());
      twin.name = `${src.name}:lightmap`;
      attachPatch(twin, light, { lit: true, baked: true, lightmap: uniforms });
      twins.set(src, twin);
    }
    mesh.material = twin;
    out.applied.push(mesh.name);
  }
  return out;
}
