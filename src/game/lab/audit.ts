import type * as THREE from "three";
import { nonUnitNormals, wrongWindingOf } from "../render/geometryCheck";
import { CLASSES, type ModelClass } from "./classes";
import { measure } from "./stats";
import type { V3 } from "./registry";

/**
 * Auditoria automática de modelo (V0.1.2): a arte §3.4 e §6 como checklist. Lógica pura sobre `three` (os testes rodam
 * em Node, sem WebGL). Unidades: metros (como o resto do jogo); os limiares da arte vêm em cm e ficam escritos como
 * constantes abaixo. NÃO conserta nada e não afrouxa limiar: o que falha vai para a lista de exceções conhecidas
 * (`audit-baseline.json`) até a V0.4.0 decidir passa / retoca / refaz.
 */
export type AuditItem = "winding" | "normais" | "coplanar" | "espessura" | "classe" | "tamanho" | "textura" | "brilho" | "lote";
export const AUDIT_ITEMS: readonly AuditItem[] = ["winding", "normais", "coplanar", "espessura", "classe", "tamanho", "textura", "brilho", "lote"];
/** `count`: quantos achados o item tem (triângulos, vértices, pares, excesso de tri + chamadas, eixos, texturas, nós, malhas): o baseline guarda esse número e a lista só encolhe. */
export type AuditResult = { id: string; ok: boolean; items: { item: AuditItem; ok: boolean; detail: string; count: number }[] };
export type LabEntry = { id: string; class: ModelClass; size?: V3 };

/** Triângulo "solto" só conta acima de 1 cm² (arte §3.4 regra 1; plano V0.1.2). */
const MIN_AREA = 1e-4;
/** Face de trás a ≤ 4 cm: o plano tem espessura. */
const BACK_REACH = 0.04;
/** Tolerância do tamanho: o maior entre ±2 % do declarado e meio passo de arredondamento do próprio número declarado (0,05 cm). */
const SIZE_REL = 0.02;
const SIZE_ROUND_CM = 0.05;
const MAX_TEXTURE = 256;
/** Peso de quantização para soldar vértices (0,01 mm). */
const WELD = 1e5;

type Tris = { p: Float64Array; n: number };

/** Triângulos (9 números cada) em coordenadas do espaço `m` aplicado à geometria. */
function worldTris(g: THREE.BufferGeometry, m?: THREE.Matrix4): Tris {
  const pos = g.getAttribute("position");
  if (!pos) return { p: new Float64Array(0), n: 0 };
  const ix = g.getIndex();
  const count = ix ? ix.count : pos.count;
  const n = Math.floor(count / 3);
  const p = new Float64Array(n * 9);
  const e = m?.elements;
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const v = ix ? ix.getX(t * 3 + k) : t * 3 + k;
      const x = pos.getX(v);
      const y = pos.getY(v);
      const z = pos.getZ(v);
      const o = t * 9 + k * 3;
      if (e) {
        const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
        p[o] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
        p[o + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
        p[o + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      } else {
        p[o] = x;
        p[o + 1] = y;
        p[o + 2] = z;
      }
    }
  }
  return { p, n };
}

/** Normal (não normalizada: o módulo é o dobro da área) do triângulo `t`. */
function triNormal(p: Float64Array, t: number, out: number[]): number {
  const o = t * 9;
  const ux = p[o + 3] - p[o];
  const uy = p[o + 4] - p[o + 1];
  const uz = p[o + 5] - p[o + 2];
  const vx = p[o + 6] - p[o];
  const vy = p[o + 7] - p[o + 1];
  const vz = p[o + 8] - p[o + 2];
  out[0] = uy * vz - uz * vy;
  out[1] = uz * vx - ux * vz;
  out[2] = ux * vy - uy * vx;
  return Math.hypot(out[0], out[1], out[2]);
}

/**
 * Triângulos de espessura zero visíveis de lado: área > 1 cm², com ao menos uma aresta livre (nenhum outro triângulo
 * a divide, depois de soldar os vértices por posição: o miolo de uma folha ou de uma casca fechada não mostra a borda;
 * aresta de 3 ou mais triângulos, como a de uma aleta presa na quina de um sólido, não é livre) e sem face de trás a ≤ 4 cm.
 * Folha dupla colada (frente e verso com os mesmos vértices soldados, espessura 0) também conta, uma vez por par. Devolve os índices.
 */
function zeroThicknessOf({ p, n }: Tris): number[] {
  if (n === 0) return [];
  // 1. arestas livres (vértices soldados por posição)
  const ids = new Map<string, number>();
  const vid = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const key = `${Math.round(p[i * 3] * WELD)},${Math.round(p[i * 3 + 1] * WELD)},${Math.round(p[i * 3 + 2] * WELD)}`;
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = ids.size));
    vid[i] = id;
  }
  const edges = new Map<string, number>();
  const edgeKey = (t: number, k: number) => {
    const a = vid[t * 3 + k];
    const b = vid[t * 3 + ((k + 1) % 3)];
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  };
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      if (vid[t * 3 + k] === vid[t * 3 + ((k + 1) % 3)]) continue;
      const key = edgeKey(t, k);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  const hasFreeEdge = (t: number) => [0, 1, 2].some((k) => vid[t * 3 + k] !== vid[t * 3 + ((k + 1) % 3)] && edges.get(edgeKey(t, k))! === 1);
  // 2. triângulos grandes com borda livre: procura a face de trás
  const nrm = [0, 0, 0];
  const nj = [0, 0, 0];
  const bad: number[] = [];
  // folha dupla colada: o mesmo trio de vértices soldados com a ordem inversa
  const oriented = (t: number, reverse: boolean) => {
    const v = [vid[t * 3], vid[t * 3 + 1], vid[t * 3 + 2]];
    if (reverse) v.reverse();
    const m = v.indexOf(Math.min(...v));
    return `${v[m]},${v[(m + 1) % 3]},${v[(m + 2) % 3]}`;
  };
  const byOrder = new Map<string, number>();
  for (let t = 0; t < n; t++) byOrder.set(oriented(t, false), t);
  const doubled = new Set<number>();
  for (let t = 0; t < n; t++) {
    const j = byOrder.get(oriented(t, true));
    if (j === undefined || j === t) continue;
    triNormal(p, t, nrm);
    if (Math.hypot(nrm[0], nrm[1], nrm[2]) / 2 > MIN_AREA) {
      doubled.add(t);
      if (t < j) bad.push(t);
    }
  }
  for (let t = 0; t < n; t++) {
    const len = triNormal(p, t, nrm);
    if (doubled.has(t) || len / 2 <= MIN_AREA || !hasFreeEdge(t)) continue;
    const ux = nrm[0] / len;
    const uy = nrm[1] / len;
    const uz = nrm[2] / len;
    const cx = (p[t * 9] + p[t * 9 + 3] + p[t * 9 + 6]) / 3;
    const cy = (p[t * 9 + 1] + p[t * 9 + 4] + p[t * 9 + 7]) / 3;
    const cz = (p[t * 9 + 2] + p[t * 9 + 5] + p[t * 9 + 8]) / 3;
    let backed = false;
    for (let j = 0; j < n && !backed; j++) {
      if (j === t) continue;
      const lj = triNormal(p, j, nj);
      if (lj < 1e-12) continue;
      const d = (nj[0] * ux + nj[1] * uy + nj[2] * uz) / lj;
      if (d > -0.5) continue; // não olha de volta para este triângulo
      const o = j * 9;
      const dist = (nj[0] * (cx - p[o]) + nj[1] * (cy - p[o + 1]) + nj[2] * (cz - p[o + 2])) / lj / d; // ao longo de −n
      if (dist <= 0 || dist > BACK_REACH) continue;
      const hx = cx - ux * dist;
      const hy = cy - uy * dist;
      const hz = cz - uz * dist;
      // ponto dentro do triângulo j (coordenadas baricêntricas pelo produto vetorial)
      let inside = true;
      for (let k = 0; k < 3 && inside; k++) {
        const a = o + k * 3;
        const b = o + ((k + 1) % 3) * 3;
        const ex = p[b] - p[a];
        const ey = p[b + 1] - p[a + 1];
        const ez = p[b + 2] - p[a + 2];
        const qx = hx - p[a];
        const qy = hy - p[a + 1];
        const qz = hz - p[a + 2];
        const sx = ey * qz - ez * qy;
        const sy = ez * qx - ex * qz;
        const sz = ex * qy - ey * qx;
        if (sx * nj[0] + sy * nj[1] + sz * nj[2] < -1e-9 * lj) inside = false;
      }
      if (inside) backed = true;
    }
    if (!backed) bad.push(t);
  }
  return bad.sort((a, b) => a - b);
}

/** Geometria feita à mão: triângulos de winding trocado, normais fora de 1 e planos soltos (índices de triângulo / vértice). */
export function auditGeometry(g: THREE.BufferGeometry): { winding: number[]; normals: number[]; zeroThickness: number[] } {
  const hasNormals = !!g.getAttribute("normal");
  return {
    winding: hasNormals ? wrongWindingOf(g) : [],
    normals: hasNormals ? nonUnitNormals(g) : [],
    zeroThickness: zeroThicknessOf(worldTris(g)),
  };
}

/** Triângulos sobrepostos de DUAS malhas, mesma direção, a menos de `tol` de distância: z-fighting (arte §3.4 regra 4). */
export function coplanarPairs(meshes: { id: string; g: THREE.BufferGeometry; m: THREE.Matrix4; doubleSided?: boolean }[], tol = 0.0005): [string, string][] {
  const data = meshes.map((mesh) => {
    const tris = worldTris(mesh.g, mesh.m);
    const n = new Float64Array(tris.n * 3);
    const box = new Float64Array(tris.n * 6);
    const tmp = [0, 0, 0];
    for (let t = 0; t < tris.n; t++) {
      const len = triNormal(tris.p, t, tmp);
      if (len < 1e-12) {
        box.set([1, 1, 1, -1, -1, -1], t * 6); // degenerado: caixa vazia
        continue;
      }
      n[t * 3] = tmp[0] / len;
      n[t * 3 + 1] = tmp[1] / len;
      n[t * 3 + 2] = tmp[2] / len;
      for (let a = 0; a < 3; a++) {
        const v = [tris.p[t * 9 + a], tris.p[t * 9 + 3 + a], tris.p[t * 9 + 6 + a]];
        box[t * 6 + a] = Math.min(...v) - tol;
        box[t * 6 + 3 + a] = Math.max(...v) + tol;
      }
    }
    return { id: mesh.id, ds: mesh.doubleSided === true, ...tris, nrm: n, box };
  });
  const found = new Set<string>();
  const out: [string, string][] = [];
  for (let i = 0; i < data.length; i++) {
    for (let j = i; j < data.length; j++) {
      const A = data[i];
      const B = data[j];
      const key = `${A.id}\u0000${B.id}`;
      if (found.has(key)) continue;
      scan: for (let a = 0; a < A.n; a++) {
        for (let b = i === j ? a + 1 : 0; b < B.n; b++) {
          if (A.box[a * 6] > B.box[b * 6 + 3] || B.box[b * 6] > A.box[a * 6 + 3]) continue;
          if (A.box[a * 6 + 1] > B.box[b * 6 + 4] || B.box[b * 6 + 1] > A.box[a * 6 + 4]) continue;
          if (A.box[a * 6 + 2] > B.box[b * 6 + 5] || B.box[b * 6 + 2] > A.box[a * 6 + 5]) continue;
          const nx = A.nrm[a * 3];
          const ny = A.nrm[a * 3 + 1];
          const nz = A.nrm[a * 3 + 2];
          const dot = nx * B.nrm[b * 3] + ny * B.nrm[b * 3 + 1] + nz * B.nrm[b * 3 + 2];
          // mesma direção sempre briga; direções opostas só se uma das faces é DoubleSide (as duas aparecem dos dois lados)
          if (!(dot >= 0.999 || (dot <= -0.999 && (A.ds || B.ds)))) continue;
          const gap = nx * (B.p[b * 9] - A.p[a * 9]) + ny * (B.p[b * 9 + 1] - A.p[a * 9 + 1]) + nz * (B.p[b * 9 + 2] - A.p[a * 9 + 2]);
          if (Math.abs(gap) >= tol) continue;
          if (overlap2D(A.p, a, B.p, b, [nx, ny, nz])) {
            found.add(key);
            out.push([A.id, B.id]);
            break scan;
          }
        }
      }
    }
  }
  return out;
}

/** Os dois triângulos (já quase no mesmo plano) se sobrepõem em área? Tocar na borda não conta (eixos separadores). */
function overlap2D(pa: Float64Array, a: number, pb: Float64Array, b: number, n: number[]): boolean {
  const eps = 1e-7;
  for (const [p, t, q, s] of [[pa, a, pb, b], [pb, b, pa, a]] as const) {
    for (let k = 0; k < 3; k++) {
      const i0 = t * 9 + k * 3;
      const i1 = t * 9 + ((k + 1) % 3) * 3;
      const ex = p[i1] - p[i0];
      const ey = p[i1 + 1] - p[i0 + 1];
      const ez = p[i1 + 2] - p[i0 + 2];
      // eixo no plano, perpendicular à aresta: n × e
      const ax = n[1] * ez - n[2] * ey;
      const ay = n[2] * ex - n[0] * ez;
      const az = n[0] * ey - n[1] * ex;
      const len = Math.hypot(ax, ay, az);
      if (len < 1e-12) continue;
      const proj = (arr: Float64Array, tri: number, v: number) => ((arr[tri * 9 + v * 3] * ax + arr[tri * 9 + v * 3 + 1] * ay + arr[tri * 9 + v * 3 + 2] * az) / len);
      const [a0, a1, a2] = [proj(p, t, 0), proj(p, t, 1), proj(p, t, 2)];
      const [b0, b1, b2] = [proj(q, s, 0), proj(q, s, 1), proj(q, s, 2)];
      if (Math.max(a0, a1, a2) <= Math.min(b0, b1, b2) + eps || Math.max(b0, b1, b2) <= Math.min(a0, a1, a2) + eps) return false;
    }
  }
  return true;
}

/* ------------------------------------------------------------------ modelo inteiro */

type MeshLike = THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };

/** Malhas que o three desenharia (o próprio objeto ou um ancestral invisível tira a malha). */
function visibleMeshes(root: THREE.Object3D): MeshLike[] {
  const out: MeshLike[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    if ((o as THREE.Mesh).isMesh) out.push(o as MeshLike);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

const materialsOf = (mesh: THREE.Mesh): THREE.Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter(Boolean);
const label = (mesh: THREE.Object3D, i: number) => mesh.name || `malha ${i}`;
const hasEmissive = (m: THREE.Material) => (m as Partial<THREE.MeshPhongMaterial>).emissive?.isColor === true;
const TEXTURE_SLOTS = ["map", "alphaMap", "aoMap", "bumpMap", "emissiveMap", "lightMap", "normalMap", "specularMap", "envMap"] as const;
const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
const first = (names: string[], max = 3) => names.slice(0, max).join(", ") + (names.length > max ? ` +${names.length - max}` : "");
const flagged = (o: THREE.Object3D) => o.userData.dynamic === true || o.userData.interactive === true;

export function auditModel(root: THREE.Object3D, entry: LabEntry): AuditResult {
  root.updateWorldMatrix(true, true);
  const meshes = visibleMeshes(root);
  const names = meshes.map(label);
  const toRoot = root.matrixWorld.clone().invert();
  const matrixOf = (mesh: THREE.Mesh) => toRoot.clone().multiply(mesh.matrixWorld);
  const items: AuditResult["items"] = [];
  const add = (item: AuditItem, ok: boolean, detail: string, count = ok ? 0 : 1) => items.push({ item, ok, detail, count });

  // winding e normais, malha a malha (a ordem dos vértices e a normal são da geometria)
  const badWinding: string[] = [];
  const badNormals: string[] = [];
  let windingCount = 0;
  let normalsCount = 0;
  meshes.forEach((mesh, i) => {
    const g = mesh.geometry;
    if (!g.getAttribute("normal") || !g.getAttribute("position")) return;
    const w = wrongWindingOf(g).length;
    const nn = nonUnitNormals(g).length;
    if (w) {
      badWinding.push(`${names[i]} ${w}`);
      windingCount += w;
    }
    if (nn) {
      badNormals.push(`${names[i]} ${nn}`);
      normalsCount += nn;
    }
  });
  add("winding", windingCount === 0, windingCount === 0 ? "limpo" : `${windingCount} triângulos (${first(badWinding)})`, windingCount);
  add("normais", normalsCount === 0, normalsCount === 0 ? "limpo" : `${normalsCount} vértices (${first(badNormals)})`, normalsCount);

  // z-fighting entre malhas
  const pairs = coplanarPairs(meshes.map((mesh, i) => ({ id: `${names[i]}#${i}`, g: mesh.geometry, m: matrixOf(mesh), doubleSided: materialsOf(mesh).some((m) => m.side === 2) })));
  add("coplanar", pairs.length === 0, pairs.length === 0 ? "nenhum par" : `${pairs.length} pares (${first(pairs.map(([a, b]) => `${a.split("#")[0]}×${b.split("#")[0]}`))})`, pairs.length);

  // espessura zero: todos os triângulos do modelo no mesmo espaço (uma folha pode ter a face de trás em outra malha)
  const parts = meshes.map((mesh) => worldTris(mesh.geometry, matrixOf(mesh)));
  const total = parts.reduce((s, t) => s + t.n, 0);
  const all: Tris = { p: new Float64Array(total * 9), n: total };
  let at = 0;
  const owner: number[] = [];
  parts.forEach((t, i) => {
    all.p.set(t.p, at * 9);
    for (let k = 0; k < t.n; k++) owner.push(i);
    at += t.n;
  });
  const thin = zeroThicknessOf(all);
  const thinNames = [...new Set(thin.map((t) => names[owner[t]]))];
  add("espessura", thin.length === 0, thin.length === 0 ? "nenhum" : `${thin.length} triângulos soltos (${first(thinNames)})`, thin.length);

  // classe: triângulos e chamadas de desenho como o laboratório as conta (`measure`: instância conta o que a GPU desenha)
  const spec = CLASSES[entry.class];
  const stats = measure(root);
  const tris = stats.triangles;
  const calls = stats.calls;
  const mats = new Set<THREE.Material>();
  for (const mesh of meshes) for (const m of materialsOf(mesh)) mats.add(m);
  const glass = [...mats].filter((m) => m.transparent).length;
  const maxCalls = spec.calls ?? mats.size + glass;
  const reasons: string[] = [];
  if (tris > spec.triangles) reasons.push(`${tris} > ${spec.triangles}`);
  if (calls > maxCalls) reasons.push(`chamadas ${calls} > ${maxCalls}${spec.calls === null ? " (materiais + vidros)" : ""}`);
  const excess = Math.max(0, tris - spec.triangles) + Math.max(0, calls - maxCalls);
  add("classe", reasons.length === 0, reasons.length === 0 ? `${tris}/${spec.triangles} tri · ${calls}/${maxCalls} ch.` : reasons.join(" · "), excess);

  // tamanho: caixa do que se desenha, a ±2 % (cm)
  if (!entry.size) add("tamanho", true, "sem tamanho declarado");
  else {
    const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const v = [0, 0, 0];
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const pos = g.getAttribute("position");
      if (!pos) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox!;
      const m = matrixOf(mesh).elements;
      for (let c = 0; c < 8; c++) {
        const x = c & 1 ? bb.max.x : bb.min.x;
        const y = c & 2 ? bb.max.y : bb.min.y;
        const z = c & 4 ? bb.max.z : bb.min.z;
        v[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
        v[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        v[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        for (let a = 0; a < 3; a++) {
          box.min[a] = Math.min(box.min[a], v[a]);
          box.max[a] = Math.max(box.max[a], v[a]);
        }
      }
    }
    const cm = box.max.map((hi, a) => (hi - box.min[a]) * 100);
    const off = cm.flatMap((value, a) => (Math.abs(value - entry.size![a]) > Math.max(entry.size![a] * SIZE_REL, SIZE_ROUND_CM) ? [`${"xyz"[a]} ${round1(value)} ≠ ${entry.size![a]}`] : []));
    add("tamanho", off.length === 0, off.length === 0 ? `${cm.map(round1).join("×")} cm` : `${off.join(" · ")} cm`, off.length);
  }

  // texturas: ≤ 256 px e potência de 2 (a densidade entre vizinhas é a V0.5.2)
  const badTex: string[] = [];
  const seenTex = new Set<THREE.Texture>();
  for (const m of mats) {
    const slots = m as unknown as Record<string, THREE.Texture | null | undefined>;
    for (const slot of TEXTURE_SLOTS) {
      const t = slots[slot];
      if (!t || seenTex.has(t)) continue;
      seenTex.add(t);
      const image = t.image as { width?: number; height?: number } | undefined;
      const w = image?.width ?? 0;
      const h = image?.height ?? 0;
      if (w === 0 && h === 0) continue;
      if (w > MAX_TEXTURE || h > MAX_TEXTURE || !isPow2(w) || !isPow2(h)) badTex.push(`${t.name || slot} ${w}×${h}`);
    }
  }
  add("textura", badTex.length === 0, badTex.length === 0 ? `${seenTex.size} texturas` : first(badTex), badTex.length);

  // brilho: todo nó interativo acende ao menos um material só dele
  const interactive: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.userData.interactive === true) interactive.push(o);
  });
  if (interactive.length === 0) add("brilho", true, "não auditado: o construtor do laboratório não marca nós interativos (contrato na V0.2.1)");
  else {
    const subtree = (node: THREE.Object3D) => {
      const set = new Set<THREE.Material>();
      node.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) for (const m of materialsOf(o as THREE.Mesh)) set.add(m);
      });
      return set;
    };
    const sets = interactive.map(subtree);
    const dark: string[] = [];
    interactive.forEach((node, i) => {
      const own = [...sets[i]].filter((m) => hasEmissive(m) && !sets.some((other, j) => j !== i && !node.getObjectById(interactive[j].id) && !interactive[j].getObjectById(node.id) && other.has(m)));
      if (own.length === 0) dark.push(node.name || `nó ${i}`);
    });
    add("brilho", dark.length === 0, dark.length === 0 ? `${interactive.length} nós` : `sem material próprio com emissivo: ${first(dark)}`, dark.length);
  }

  // lote: a malha que o lote estático recusa só fica solta se declarar dynamic/interactive
  const loose: string[] = [];
  // o jogador (mãos, celular) nunca entra no lote estático: o item não se aplica
  const batchable = entry.class !== "jogador" && entry.class !== "celular";
  meshes.forEach((mesh, i) => {
    if (!batchable) return;
    const g = mesh.geometry;
    const refused = mesh.isInstancedMesh === true || mesh.isSkinnedMesh === true || Object.keys(g.morphAttributes ?? {}).length > 0 || (Array.isArray(mesh.material) && g.groups.length === 0);
    if (!refused) return;
    for (let o: THREE.Object3D | null = mesh; o; o = o.parent) {
      if (flagged(o)) return;
      if (o === root) break;
    }
    loose.push(names[i]);
  });
  add("lote", loose.length === 0, loose.length === 0 ? "tudo entra no lote ou declara dynamic" : `${loose.length} malhas fora do lote sem dynamic/interactive (${first(loose)})`, loose.length);

  return { id: entry.id, ok: items.every((i) => i.ok), items };
}

const round1 = (v: number) => Math.round(v * 10) / 10;
