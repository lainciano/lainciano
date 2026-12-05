import type { KitLit } from "../../../render/materials";
import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { ellipseRing, loftGeometry, type V3 } from "../../../render/loft";
import { createAssembly } from "./assemble";
import { drawSeedlingAtlas, SEEDLING_CELLS } from "./seedling.textures";

/**
 * A muda em vaso no parapeito e o regador ao lado (B13), em código. A muda vem em QUATRO ESTÁGIOS, todos construídos de
 * uma vez e um só visível (`setStage`): a B20 troca a visibilidade, nunca refaz geometria. `stage(relicCount)` é o único lugar
 * onde a contagem de relíquias vira estágio (puro, testado).
 *
 * - Estágio 0: um broto (duas folhinhas) · 1: caule curto com dois pares · 2: planta de uns 17 cm com um broto lateral · 3: planta
 *   cheia, de uns 25 cm, com três hastes.
 * - O vaso (barro, borda de cal, musgo no pé), o pires, a terra e a etiqueta de papel pendurada num fio (a frase da bíblia à mão)
 *   são estáticos (vão para o lote); as plantas são soltas (`dynamic`) e ficam todas na cena, escondidas menos uma.
 * - O regador: corpo de zinco amassado, bico fino com a roseta, alça de arame em arco atrás e a de carregar por cima.
 *
 * Quadro local: origem no centro do fundo do vaso (do regador, no centro do fundo dele), +y para cima. A etiqueta fica na frente (+z).
 * Um material de atlas para tudo (muda e regador dividem a chamada de desenho no lote).
 */

/** Relíquias (da contagem do catálogo) a partir das quais a muda entra em cada estágio. Reajustável pela B20. */
export const STAGE_AT = [0, 1, 3, 6] as const;
export type SeedlingStage = 0 | 1 | 2 | 3;

/** Estágio da muda para uma contagem de relíquias (inteiro ≥ 0; valores ruins valem 0; sem teto acima do último estágio). */
export function stage(relicCount: number): SeedlingStage {
  if (!Number.isFinite(relicCount) || relicCount < 0) return 0;
  const n = Math.floor(relicCount);
  let s = 0;
  for (let i = 0; i < STAGE_AT.length; i++) if (n >= STAGE_AT[i]) s = i;
  return s as SeedlingStage;
}

export const POT = { rimR: 0.05, baseR: 0.033, h: 0.088, soilY: 0.078, sides: 9 } as const;

const materials = new WeakMap<object, KitLit>();
/** O material único do atlas (muda e regador): um por kit, para o lote juntar o vaso e o regador numa chamada só. */
export function seedlingMaterial(m: Maker): KitLit {
  const hit = materials.get(m.kit);
  if (hit) return hit;
  const mat = m.kit.phong({ map: m.tex("muda-atlas", drawSeedlingAtlas, 256), shininess: 18, specular: 0x1c1a16 });
  materials.set(m.kit, mat);
  return mat;
}

/* ------------------------------------------------------------------ a planta */

type Builder = { pos: number[]; uv: number[] };
const emit = (b: Builder, tri: readonly V3[], uvs: readonly (readonly [number, number])[], upHint: V3) => {
  const [a, c, d] = tri;
  const n: V3 = [(c[1] - a[1]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[1] - a[1]), (c[2] - a[2]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[2] - a[2]), (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0])];
  const up = n[0] * upHint[0] + n[1] * upHint[1] + n[2] * upHint[2] >= 0;
  const order = up ? [0, 1, 2] : [0, 2, 1];
  // a face de cima e a de baixo (a folha é de duas faces): cada triângulo sai duas vezes, uma virada para cada lado
  for (const flip of [false, true]) {
    for (const k of flip ? [order[0], order[2], order[1]] : order) {
      b.pos.push(...tri[k]);
      b.uv.push(...uvs[k]);
    }
  }
};

/**
 * Uma folha de 4 triângulos com a nervura central um pouco afundada (a dobra em V), de duas faces: base, ponta, largura e a
 * caída da ponta. `az` é o rumo no plano (0 = +z), `lift` o quanto sobe do plano da base.
 */
function leaf(b: Builder, base: V3, az: number, len0: number, wid0: number, lift: number, droop: number): void {
  const len = len0 * LEAF_SCALE;
  const wid = wid0 * LEAF_SCALE;
  const dx = Math.sin(az);
  const dz = Math.cos(az);
  const at = (t: number, side: number, dy: number): V3 => [base[0] + dx * len * t + dz * wid * side, base[1] + dy, base[2] + dz * len * t - dx * wid * side];
  const B: V3 = [base[0], base[1], base[2]];
  const L = at(0.42, -1, lift * 0.7);
  const R = at(0.42, 1, lift * 0.7);
  const M = at(0.5, 0, lift * 0.7 - wid * 0.22);
  const T = at(1, 0, lift - droop);
  const up: V3 = [0, 1, 0];
  const uvB: [number, number] = [0.5, 0];
  const uvL: [number, number] = [0, 0.45];
  const uvR: [number, number] = [1, 0.45];
  const uvM: [number, number] = [0.5, 0.5];
  const uvT: [number, number] = [0.5, 1];
  emit(b, [B, L, M], [uvB, uvL, uvM], up);
  emit(b, [L, T, M], [uvL, uvT, uvM], up);
  emit(b, [T, R, M], [uvT, uvR, uvM], up);
  emit(b, [R, B, M], [uvR, uvB, uvM], up);
}

/** Tamanho das folhas em relação ao plano (a planta lê mais cheia sem mais triângulos). */
const LEAF_SCALE = 1.35;

type Stem = { pts: V3[]; r: number };
/** Pontos de uma haste que sobe de (x0, z0) até a altura h, curvando `bend` (m) para o rumo `az`. */
function stemPath(x0: number, y0: number, z0: number, h: number, bend: number, az: number, n = 3): V3[] {
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const off = bend * t * t;
    out.push([x0 + Math.sin(az) * off, y0 + h * t, z0 + Math.cos(az) * off]);
  }
  return out;
}
const along = (pts: readonly V3[], t: number): V3 => {
  const f = Math.min(pts.length - 1 - 1e-9, t * (pts.length - 1));
  const i = Math.floor(f);
  const u = f - i;
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u, pts[i][2] + (pts[i + 1][2] - pts[i][2]) * u];
};

/** Descrição de cada estágio: as hastes e as folhas (nó ao longo da haste, rumo, comprimento, largura, subida, caída). */
export function plantPlan(s: SeedlingStage) {
  const y0 = POT.soilY;
  const stems: { stem: Stem; leaves: { t: number; az: number; len: number; wid: number; lift: number; droop: number }[] }[] = [];
  const mk = (x: number, z: number, h: number, bend: number, az: number, r: number, leaves: { t: number; az: number; len: number; wid: number; lift: number; droop: number }[]) =>
    stems.push({ stem: { pts: stemPath(x, y0, z, h, bend, az), r }, leaves });
  if (s === 0) {
    mk(0, 0, 0.05, 0.006, 0.8, 0.0022, [
      { t: 1, az: 0.4, len: 0.03, wid: 0.011, lift: 0.004, droop: 0.002 },
      { t: 1, az: 0.4 + Math.PI, len: 0.03, wid: 0.011, lift: 0.004, droop: 0.002 },
    ]);
  } else if (s === 1) {
    mk(0, 0, 0.11, 0.014, 0.8, 0.0028, [
      { t: 0.45, az: 0.2, len: 0.045, wid: 0.017, lift: 0.01, droop: 0.008 },
      { t: 0.45, az: 0.2 + Math.PI, len: 0.045, wid: 0.017, lift: 0.01, droop: 0.008 },
      { t: 0.78, az: 1.7, len: 0.05, wid: 0.019, lift: 0.014, droop: 0.01 },
      { t: 0.78, az: 1.7 + Math.PI, len: 0.05, wid: 0.019, lift: 0.014, droop: 0.01 },
      { t: 1, az: 0.9, len: 0.035, wid: 0.013, lift: 0.01, droop: 0.004 },
    ]);
  } else if (s === 2) {
    const leaves = [0.3, 0.5, 0.7, 0.9].flatMap((t, i) => [
      { t, az: i * 0.8, len: 0.055 + i * 0.004, wid: 0.02, lift: 0.012, droop: 0.012 },
      { t, az: i * 0.8 + Math.PI * 0.95, len: 0.055 + i * 0.004, wid: 0.02, lift: 0.012, droop: 0.012 },
    ]);
    mk(0, 0, 0.17, 0.02, 0.8, 0.003, [...leaves, { t: 1, az: 2.4, len: 0.04, wid: 0.015, lift: 0.01, droop: 0.004 }]);
    mk(0.008, 0.004, 0.075, 0.03, 3.6, 0.0022, [
      { t: 0.7, az: 3.0, len: 0.04, wid: 0.015, lift: 0.01, droop: 0.008 },
      { t: 1, az: 4.2, len: 0.035, wid: 0.013, lift: 0.01, droop: 0.004 },
    ]);
  } else {
    const main = [0.2, 0.36, 0.52, 0.68, 0.82, 0.94].flatMap((t, i) => [
      { t, az: i * 0.85, len: 0.06 + (i % 3) * 0.006, wid: 0.022, lift: 0.014, droop: 0.014 },
      { t, az: i * 0.85 + Math.PI * 0.95, len: 0.06 + (i % 3) * 0.006, wid: 0.022, lift: 0.014, droop: 0.014 },
    ]);
    mk(0, 0, 0.25, 0.024, 0.8, 0.0034, [...main, { t: 1, az: 2.6, len: 0.045, wid: 0.017, lift: 0.01, droop: 0.004 }]);
    mk(-0.012, 0.01, 0.15, -0.05, 2.2, 0.0028, [0.5, 0.75, 1].flatMap((t, i) => [{ t, az: 2.2 + i * 1.1, len: 0.048, wid: 0.018, lift: 0.012, droop: 0.01 }]));
    mk(0.014, -0.008, 0.12, 0.06, 4.4, 0.0026, [0.55, 0.85, 1].flatMap((t, i) => [{ t, az: 4.4 + i * 1.3, len: 0.044, wid: 0.016, lift: 0.01, droop: 0.01 }]));
  }
  return stems;
}

/** Geometria de um estágio: as hastes (tubos de 4 lados) e as folhas (duas faces, sem índice), numa malha só. */
export function plantGeometry(T: typeof THREE, s: SeedlingStage): THREE.BufferGeometry {
  const A = createAssembly(T);
  const plan = plantPlan(s);
  const b: Builder = { pos: [], uv: [] };
  for (const { stem, leaves } of plan) {
    const R = stem.pts.length;
    const rings = stem.pts.map((p, i) => ellipseRing(4, p[0], p[1], p[2], stem.r * (1 - 0.35 * (i / (R - 1))), stem.r * (1 - 0.35 * (i / (R - 1))), { phase: Math.PI / 4 }));
    A.add(loftGeometry(T, rings, { capEnd: true, uv: (i, k, rr, n) => [k / n, i / (rr - 1)] }), SEEDLING_CELLS.stem);
    for (const lf of leaves) leaf(b, along(stem.pts, lf.t), lf.az, lf.len, lf.wid, lf.lift, lf.droop);
  }
  const stems = A.build();
  const leavesGeo = new T.BufferGeometry();
  leavesGeo.setAttribute("position", new T.Float32BufferAttribute(b.pos, 3));
  // a UV das folhas cai na célula da folha
  const c = SEEDLING_CELLS.leaf;
  const uv: number[] = [];
  for (let i = 0; i < b.uv.length; i += 2) uv.push(c.u0 + b.uv[i] * (c.u1 - c.u0), c.v0 + b.uv[i + 1] * (c.v1 - c.v0));
  leavesGeo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  leavesGeo.computeVertexNormals();
  // junta as duas (hastes indexadas, folhas sem índice) numa geometria sem índice
  const merge = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
  const a = merge(stems);
  const out = new T.BufferGeometry();
  const cat = (name: string, size: number) => {
    const pa = a.getAttribute(name);
    const pb = leavesGeo.getAttribute(name);
    const arr = new Float32Array((pa.count + pb.count) * size);
    arr.set(pa.array as Float32Array, 0);
    arr.set(pb.array as Float32Array, pa.count * size);
    out.setAttribute(name, new T.BufferAttribute(arr, size));
  };
  cat("position", 3);
  cat("normal", 3);
  cat("uv", 2);
  a.dispose();
  stems.dispose();
  leavesGeo.dispose();
  return out;
}

/* ------------------------------------------------------------------ vaso, pires, terra e etiqueta */

export type SeedlingParts = {
  root: THREE.Group;
  /** O vaso, a terra, o pires e a etiqueta (estáticos). */
  pot: THREE.Mesh;
  /** Grupo `dynamic` com as 4 plantas, uma visível. */
  plant: THREE.Group;
  plants: THREE.Mesh[];
  /** O estágio visível agora. */
  readonly stage: SeedlingStage;
  /** Mostra um estágio e esconde os outros (sem refazer geometria). */
  setStage(s: SeedlingStage): void;
};

export function buildSeedling(m: Maker, initial: SeedlingStage = 3): SeedlingParts {
  const { T } = m;
  const root = new T.Group();
  root.name = "muda";
  const mat = seedlingMaterial(m);
  const A = createAssembly(T);
  const C = SEEDLING_CELLS;
  const { rimR, baseR, h, soilY, sides } = POT;
  // vaso de barro: parede de fora, a borda grossa e a parede de dentro até a terra
  A.add(
    new T.LatheGeometry(
      [new T.Vector2(0.001, 0), new T.Vector2(baseR, 0), new T.Vector2(baseR + 0.003, 0.004), new T.Vector2(rimR - 0.004, h - 0.018), new T.Vector2(rimR, h - 0.016), new T.Vector2(rimR, h), new T.Vector2(rimR - 0.007, h), new T.Vector2(rimR - 0.008, h - 0.012)],
      sides,
    ),
    C.clay,
  );
  // pires: aba baixa sob o vaso
  A.add(
    new T.LatheGeometry([new T.Vector2(0.001, 0), new T.Vector2(0.052, 0), new T.Vector2(0.064, 0.011), new T.Vector2(0.06, 0.012), new T.Vector2(0.046, 0.004)], sides),
    C.clay,
  );
  // terra: um disco um pouco abaixo da borda
  A.add(new T.CircleGeometry(rimR - 0.008, sides).rotateX(-Math.PI / 2), C.soil, { y: soilY });
  // etiqueta pendurada num fio na frente do vaso: papel de 6 × 3,4 cm (duas faces), a frase à mão na frente
  // (a parede inclinada: o raio do vaso na altura `y`, para a etiqueta pousar rente, 3 mm à frente)
  const potR = (y: number) => baseR + 0.003 + ((y - 0.004) / (h - 0.022)) * (rimR - 0.004 - baseR - 0.003);
  const tagY = h * 0.42;
  const tagZ = potR(tagY) * Math.cos(Math.PI / sides) + 0.004;
  const tilt = -Math.atan2(rimR - 0.004 - baseR - 0.003, h - 0.022); // acompanha a parede (o alto do vaso é mais largo)
  A.add(new T.PlaneGeometry(0.06, 0.034), C.tag, { x: 0, y: tagY, z: tagZ, rx: tilt });
  const back = new T.PlaneGeometry(0.06, 0.034);
  back.rotateY(Math.PI);
  A.add(back, C.paper, { x: 0, y: tagY, z: tagZ - 0.0008, rx: tilt });
  // fio: duas tiras finas do furo da etiqueta até a borda do vaso
  for (const s of [-1, 1]) A.add(new T.PlaneGeometry(0.0012, 0.03), C.stem, { x: s * 0.014, y: tagY + 0.03, z: tagZ - 0.0004, rx: tilt });
  const pot = m.mesh(m.own(A.build()), mat, root, 0, 0, 0, { name: "muda-vaso" });

  const plant = new T.Group();
  plant.name = "muda-planta";
  plant.userData.dynamic = true;
  root.add(plant);
  const plants: THREE.Mesh[] = ([0, 1, 2, 3] as const).map((s) => {
    const mesh = m.mesh(plantGeometry(T, s), mat, plant, 0, 0, 0, { name: `muda-estagio-${s}`, cast: false });
    mesh.visible = s === initial;
    return mesh;
  });
  let current: SeedlingStage = initial;
  return {
    root,
    pot,
    plant,
    plants,
    get stage() {
      return current;
    },
    setStage(s) {
      current = s;
      plants.forEach((p, i) => (p.visible = i === s));
    },
  };
}

/* ------------------------------------------------------------------ regador */

export const CAN = { bodyR: 0.052, topR: 0.045, bodyH: 0.125, spoutLen: 0.16, sides: 10 } as const;
export type CanParts = { root: THREE.Group; body: THREE.Mesh };

/** Regador de zinco: o bico (para +z) sai de baixo e sobe, termina na roseta; a alça de arame fica atrás (−z). */
export function buildWateringCan(m: Maker): CanParts {
  const { T } = m;
  const root = new T.Group();
  root.name = "regador";
  const A = createAssembly(T);
  const z = SEEDLING_CELLS.zinc;
  const { bodyR, topR, bodyH, spoutLen, sides } = CAN;
  // corpo: fundo, parede (afina para cima), borda dobrada e a parede de dentro
  A.add(new T.LatheGeometry([new T.Vector2(0.001, 0), new T.Vector2(bodyR - 0.003, 0), new T.Vector2(bodyR, 0.004), new T.Vector2(topR, bodyH), new T.Vector2(topR + 0.003, bodyH + 0.002), new T.Vector2(topR - 0.002, bodyH + 0.003), new T.Vector2(topR - 0.003, bodyH - 0.012)], sides), z);
  // bico: tubo cônico do flanco da frente (a 3 cm do fundo) até 11,5 cm de altura, inclinado
  const sx = 0;
  const sz0 = bodyR - 0.004;
  const y0 = 0.03;
  const y1 = 0.115;
  const dz = spoutLen;
  const len = Math.hypot(dz, y1 - y0);
  const ang = Math.atan2(dz, y1 - y0);
  A.add(new T.CylinderGeometry(0.007, 0.014, len, 6, 1, true), z, { x: sx, y: (y0 + y1) / 2, z: sz0 + dz / 2, rx: ang });
  // roseta: um cone achatado na ponta, virado para cima e para a frente
  A.add(new T.CylinderGeometry(0.027, 0.011, 0.022, 8, 1, false), z, { x: sx, y: y1 + 0.006, z: sz0 + dz + 0.004, rx: ang });
  // alça de arame de trás: um arco que sai do alto da borda e volta ao flanco, perto do fundo
  const arc = (r: number, a0: number, a1: number, n: number, cx: number, cy: number, cz: number, tilt: number) => {
    for (let i = 0; i < n; i++) {
      const t0 = a0 + ((a1 - a0) * i) / n;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
      const p0 = [cz + Math.cos(t0) * r, cy + Math.sin(t0) * r];
      const p1 = [cz + Math.cos(t1) * r, cy + Math.sin(t1) * r];
      const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const a = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      A.add(new T.CylinderGeometry(0.0035, 0.0035, l, 4, 1, true), z, { x: cx, y: (p0[1] + p1[1]) / 2, z: (p0[0] + p1[0]) / 2, rx: a + tilt });
    }
  };
  arc(0.055, Math.PI * 0.55, Math.PI * 1.45, 5, 0, bodyH * 0.55, -bodyR - 0.004, 0);
  // alça de cima: um arco de lado a lado (sobre a boca), em x
  for (let i = 0; i < 4; i++) {
    const a0 = Math.PI * (i / 4);
    const a1 = Math.PI * ((i + 1) / 4);
    const r = topR;
    const p0: [number, number] = [Math.cos(a0) * r, bodyH + 0.004 + Math.sin(a0) * 0.045];
    const p1: [number, number] = [Math.cos(a1) * r, bodyH + 0.004 + Math.sin(a1) * 0.045];
    const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const a = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
    A.add(new T.CylinderGeometry(0.0035, 0.0035, l, 4, 1, true), z, { x: (p0[0] + p1[0]) / 2, y: (p0[1] + p1[1]) / 2, z: 0, rz: -a });
  }
  const body = m.mesh(m.own(A.build()), seedlingMaterial(m), root, 0, 0, 0, { name: "regador-corpo" });
  return { root, body };
}
