import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { createAssembly } from "./assemble";
import { SNEAKERS_AT } from "./living";
import { drawSneakerAtlas, SNEAKER_CELLS } from "./sneakers.textures";

/**
 * Par de All Star de cano alto (B12), em código: sola de borracha (lateral com a listra, sola de baixo com o desenho),
 * cabedal de lona preta com a biqueira clara e o cruzado dos cadarços pintado, o cano do tornozelo com o remendo redondo da
 * estrela, a lingueta e o cadarço. Dois pés: o direito de pé, ainda com o laço feito (duas orelhas e as pontas), e o
 * esquerdo tombado de lado com o cadarço DESAMARRADO, solto pelo chão: a frase da bíblia ("o cadarço de um está desamarrado,
 * como se alguém tivesse acabado de tirar"). 28,8 cm de comprimento, 16,5 cm de altura.
 *
 * Quadro local de cada pé: origem no centro da pegada, no chão; +y para cima; a PONTA = +z; o lado de fora do pé direito = −x
 * (o esquerdo é o espelho do direito: a malha é refletida e a ordem dos triângulos invertida).
 */
export const SHOE = {
  soleH: 0.028,
  /** Contorno da sola, do calcanhar (z negativo) à ponta: [z, meia-largura]. */
  plan: [
    [-0.143, 0],
    [-0.138, 0.025],
    [-0.12, 0.04],
    [-0.08, 0.043],
    [-0.03, 0.039],
    [0.02, 0.044],
    [0.07, 0.053],
    [0.11, 0.052],
    [0.135, 0.04],
    [0.145, 0],
  ] as const,
  /** Cabedal: estações [z, altura sobre a sola]. */
  upper: [
    [-0.132, 0.058],
    [-0.11, 0.066],
    [-0.08, 0.077],
    [-0.04, 0.084],
    [0, 0.082],
    [0.04, 0.075],
    [0.075, 0.064],
    [0.105, 0.05],
    [0.13, 0.034],
  ] as const,
  inset: 0.004,
  /** Cano: centro z, raios (rx, rz) por anel e as alturas dos anéis. */
  ankle: { zc: -0.085, rings: [[0.068, 0.036, 0.05], [0.11, 0.039, 0.052], [0.165, 0.041, 0.053]] as const, sides: 10, lining: 0.004 },
  /** Meia-largura da sola em z (interpolada). */
} as const;

export function soleHalfWidth(z: number): number {
  const p = SHOE.plan;
  if (z <= p[0][0]) return 0;
  for (let i = 0; i < p.length - 1; i++) {
    if (z <= p[i + 1][0]) {
      const t = (z - p[i][0]) / (p[i + 1][0] - p[i][0]);
      return p[i][1] + (p[i + 1][1] - p[i][1]) * t;
    }
  }
  return 0;
}

/** Cantos do contorno da sola (anel de 18 pontos): lateral (−x) calcanhar→ponta, depois medial (+x) ponta→calcanhar. */
export function soleRing(): [number, number][] {
  const p = SHOE.plan;
  const ring: [number, number][] = [[0, p[0][0]]];
  for (let i = 1; i < p.length - 1; i++) ring.push([-p[i][1], p[i][0]]);
  ring.push([0, p[p.length - 1][0]]);
  for (let i = p.length - 2; i >= 1; i--) ring.push([p[i][1], p[i][0]]);
  return ring;
}

type V3 = [number, number, number];

/** Construtor mínimo de malha indexada. */
class Mesh {
  pos: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  vertex(p: V3, u: number, v: number): number {
    this.pos.push(p[0], p[1], p[2]);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }
  /** Vira os triângulos para que a normal aponte para fora do ponto `center(p)` (sólidos fechados). */
  outward(center: (p: V3) => V3) {
    for (let t = 0; t < this.idx.length; t += 3) {
      const [a, b, c] = [this.idx[t], this.idx[t + 1], this.idx[t + 2]];
      const P = (i: number): V3 => [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]];
      const [pa, pb, pc] = [P(a), P(b), P(c)];
      const n: V3 = [(pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]), (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]), (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])];
      const m: V3 = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3];
      const c0 = center(m);
      if (n[0] * (m[0] - c0[0]) + n[1] * (m[1] - c0[1]) + n[2] * (m[2] - c0[2]) < 0) {
        this.idx[t + 1] = c;
        this.idx[t + 2] = b;
      }
    }
  }
  build(T: typeof THREE): THREE.BufferGeometry {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.idx);
    geo.computeVertexNormals();
    return geo;
  }
}

export type ShoePieces = {
  /** Sólidos fechados (têm "dentro"): a prova de que as faces olham para fora. */
  solids: { name: string; geo: THREE.BufferGeometry; inside: (p: V3) => V3 }[];
  /** Folhas finas, de duas faces (lingueta, laço, cadarço). */
  sheets: { name: string; geo: THREE.BufferGeometry }[];
};

/** Sola: parede lateral (u = volta, v = altura), tampa de cima e sola de baixo (UV de planta). */
function sole(T: typeof THREE) {
  const ring = soleRing();
  const m = new Mesh();
  const n = ring.length;
  const per = ring.reduce((s, p, i) => s + Math.hypot(p[0] - ring[(i + 1) % n][0], p[1] - ring[(i + 1) % n][1]), 0);
  let acc = 0;
  const base: number[] = [];
  const top: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = ring[i % n];
    if (i > 0) acc += Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]);
    const u = acc / per;
    base.push(m.vertex([p[0], 0, p[1]], u, 0));
    top.push(m.vertex([p[0], SHOE.soleH, p[1]], u, 1));
  }
  for (let i = 0; i < n; i++) m.quad(base[i], base[i + 1], top[i + 1], top[i]);
  // tampas: leque a partir do centro, UV de planta
  const zc = (SHOE.plan[0][0] + SHOE.plan[SHOE.plan.length - 1][0]) / 2;
  const planUv = (x: number, z: number): [number, number] => [(x + 0.06) / 0.12, (z + 0.15) / 0.3];
  for (const y of [SHOE.soleH, 0]) {
    const c = m.vertex([0, y, zc], ...planUv(0, zc));
    const pts = ring.map((p) => m.vertex([p[0], y, p[1]], ...planUv(p[0], p[1])));
    for (let i = 0; i < n; i++) m.tri(c, pts[i], pts[(i + 1) % n]);
  }
  m.outward(() => [0, SHOE.soleH / 2, zc]);
  return { geo: m.build(T), center: [0, SHOE.soleH / 2, zc] as V3 };
}

/** O cabedal: meio túnel de seção semi-elíptica do calcanhar à ponta, com as duas tampas. */
function upperLoft(T: typeof THREE) {
  const st = SHOE.upper;
  const K = 8;
  const m = new Mesh();
  const z0 = st[0][0];
  const z1 = st[st.length - 1][0];
  const rings: number[][] = [];
  for (const [z, h] of st) {
    const hw = Math.max(0.01, soleHalfWidth(z) - SHOE.inset);
    const ids: number[] = [];
    for (let k = 0; k <= K; k++) {
      const phi = Math.PI - (k * Math.PI) / K;
      const y = SHOE.soleH + h * Math.sin(phi) ** 0.75;
      ids.push(m.vertex([hw * Math.cos(phi), y, z], (z - z0) / (z1 - z0), k / K));
    }
    rings.push(ids);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < K; k++) m.quad(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]);
  // tampas do calcanhar e da ponta (leque a partir do meio da base da seção)
  for (const i of [0, rings.length - 1]) {
    const z = st[i][0];
    const c = m.vertex([0, SHOE.soleH + 0.004, z], i === 0 ? 0 : 1, 0.5);
    for (let k = 0; k < K; k++) m.tri(c, rings[i][k], rings[i][k + 1]);
  }
  // centro FIXO do volume (z no meio do túnel): com o z de cada triângulo, a tampa (um plano de z constante) daria produto
  // escalar 0 com a própria normal e sairia com a face para dentro
  const mid = (): V3 => [0, SHOE.soleH, (z0 + z1) / 2];
  m.outward(mid);
  return { geo: m.build(T), inside: mid };
}

/** O cano do tornozelo: tubo elíptico vertical de três anéis, aberto na frente (a lingueta), com o forro e a borda. */
function ankleTube(T: typeof THREE) {
  const { zc, rings, sides, lining } = SHOE.ankle;
  const m = new Mesh();
  // o setor 0 e o último ladeiam a frente (+z); a numeração anda para +x (medial do pé direito)
  const front = (s: number) => s === 0 || s === sides - 1; // os dois setores da frente ficam abertos acima do peito do pé
  const ringIds = rings.map(([y, rx, rz], r) => {
    const ids: number[] = [];
    for (let s = 0; s <= sides; s++) {
      const aa = (s / sides) * Math.PI * 2 - Math.PI / sides; // o setor 0 fica centrado na frente (+z)
      ids.push(m.vertex([rx * Math.sin(aa), y, zc + rz * Math.cos(aa)], s / sides, r / (rings.length - 1)));
    }
    return ids;
  });
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < sides; s++) {
      if (r === rings.length - 2 && front(s)) continue;
      m.quad(ringIds[r][s], ringIds[r][s + 1], ringIds[r + 1][s + 1], ringIds[r + 1][s]);
    }
  }
  const mid = (p: V3): V3 => [0, p[1], zc];
  m.outward(mid);
  // borda e forro (folhas de duas faces): a boca do cano e a parede de dentro, 4,5 cm para baixo
  const topY = rings[rings.length - 1][0];
  const [, rx, rz] = rings[rings.length - 1];
  const lin = new Mesh();
  const outerTop: number[] = [];
  const innerTop: number[] = [];
  const innerLow: number[] = [];
  for (let s = 0; s <= sides; s++) {
    const aa = (s / sides) * Math.PI * 2 - Math.PI / sides;
    outerTop.push(lin.vertex([rx * Math.sin(aa), topY, zc + rz * Math.cos(aa)], s / sides, 1));
    innerTop.push(lin.vertex([(rx - lining) * Math.sin(aa), topY - 0.002, zc + (rz - lining) * Math.cos(aa)], s / sides, 1));
    innerLow.push(lin.vertex([(rx - lining) * Math.sin(aa), topY - 0.045, zc + (rz - lining) * Math.cos(aa)], s / sides, 0.4));
  }
  for (let s = 0; s < sides; s++) {
    if (front(s)) continue;
    lin.quad(innerLow[s], innerLow[s + 1], innerTop[s + 1], innerTop[s]);
    lin.quad(outerTop[s], outerTop[s + 1], innerTop[s + 1], innerTop[s]);
  }
  return { geo: m.build(T), lining: lin.build(T), inside: mid };
}

/** Lingueta: faixa curva do peito do pé até acima da boca do cano. */
function tongue(T: typeof THREE) {
  const m = new Mesh();
  const rows: [number, number, number][] = [
    [-0.012, 0.108, 0.026],
    [-0.028, 0.15, 0.029],
    [-0.04, 0.19, 0.03],
  ];
  const ids = rows.map(([z, y, hw], r) => [-1, 0, 1].map((c) => m.vertex([c * hw, y, z], (c + 1) / 2, r / (rows.length - 1))));
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < 2; c++) m.quad(ids[r][c], ids[r][c + 1], ids[r + 1][c + 1], ids[r + 1][c]);
  return m.build(T);
}

/** Fita de largura `width` ao longo de uma curva; `up` é a direção da face (ela vira para onde o cadarço deita). */
function ribbon(T: typeof THREE, path: V3[], width: number, side: V3): THREE.BufferGeometry {
  const m = new Mesh();
  const n = path.length;
  const ids: [number, number][] = path.map((p, i) => {
    const prev = path[Math.max(0, i - 1)];
    const next = path[Math.min(n - 1, i + 1)];
    const t: V3 = [next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]];
    // lado da fita = t × side, normalizado; quando degenera usa o próprio `side`
    const s: V3 = [t[1] * side[2] - t[2] * side[1], t[2] * side[0] - t[0] * side[2], t[0] * side[1] - t[1] * side[0]];
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    const h = width / 2 / l;
    return [m.vertex([p[0] - s[0] * h, p[1] - s[1] * h, p[2] - s[2] * h], i / (n - 1), 0), m.vertex([p[0] + s[0] * h, p[1] + s[1] * h, p[2] + s[2] * h], i / (n - 1), 1)];
  });
  for (let i = 0; i < n - 1; i++) m.quad(ids[i][0], ids[i + 1][0], ids[i + 1][1], ids[i][1]);
  return m.build(T);
}

/** Pontos de uma orelha do laço (elipse deitada na lona) a partir de `o`, indo para `dir` (±x). */
function bowLoop(o: V3, dir: 1 | -1, n = 10): V3[] {
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([o[0] + dir * (0.0135 - 0.0135 * Math.cos(a)), o[1] + 0.012 * Math.sin(a) - 0.004 * (1 - Math.cos(a)), o[2] + 0.003 * Math.sin(a * 2)]);
  }
  return pts;
}

/** O laço do pé direito: duas orelhas e as duas pontas que pendem. */
function bow(T: typeof THREE): THREE.BufferGeometry[] {
  const o: V3 = [0, 0.166, -0.028];
  const tail = (dir: 1 | -1): V3[] => [0, 1, 2, 3, 4, 5].map((i) => [o[0] + dir * (0.004 + 0.0045 * i), o[1] - 0.008 * i - 0.0018 * i * i, o[2] + 0.004 + 0.002 * i] as V3);
  return [ribbon(T, bowLoop(o, 1), 0.009, [0, 0, 1]), ribbon(T, bowLoop(o, -1), 0.009, [0, 0, 1]), ribbon(T, tail(1), 0.009, [0, 1, 0]), ribbon(T, tail(-1), 0.009, [0, 1, 0])];
}

/** O cadarço solto do pé esquerdo: sai da boca da lingueta, desce para o lado que fica no chão e serpenteia. */
export function looseLacePath(): V3[] {
  const pts: V3[] = [];
  const n = 13;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([-0.05 * Math.min(1, t * 2.2) ** 1.4, 0.17 + 0.34 * t, -0.03 + 0.06 * Math.sin(t * 5.2) + 0.03 * t]);
  }
  return pts;
}

/** Peças do pé direito (a malha é a mesma do esquerdo, que só a espelha e troca o laço pelo cadarço solto). */
export function shoePieces(T: typeof THREE, kind: "direito" | "esquerdo"): ShoePieces {
  const so = sole(T);
  const up = upperLoft(T);
  const an = ankleTube(T);
  const sheets: ShoePieces["sheets"] = [{ name: "lingueta", geo: tongue(T) }, { name: "boca", geo: an.lining }];
  if (kind === "direito") bow(T).forEach((geo, i) => sheets.push({ name: i < 2 ? "orelha" : "ponta", geo }));
  else sheets.push({ name: "cadarco-solto", geo: ribbon(T, looseLacePath(), 0.0095, [1, 0, 0]) });
  return {
    solids: [
      { name: "sola", geo: so.geo, inside: () => so.center },
      { name: "cabedal", geo: up.geo, inside: up.inside },
      { name: "cano", geo: an.geo, inside: an.inside },
    ],
    sheets,
  };
}

export type SneakerParts = { root: THREE.Group; shoes: Record<"direito" | "esquerdo", THREE.Mesh> };

/** Cada pé numa malha só (um atlas, duas faces): o esquerdo é o direito espelhado em x. */
export function buildSneakers(m: Maker): SneakerParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "all-star";
  const mat = kit.phong({ map: m.tex("allstar-atlas", drawSneakerAtlas, 256), side: T.DoubleSide, shininess: 6, specular: 0x0a0908 });
  const shoes = {} as Record<"direito" | "esquerdo", THREE.Mesh>;
  const cells = SNEAKER_CELLS;
  for (const at of SNEAKERS_AT) {
    const pieces = shoePieces(T, at.id);
    const A = createAssembly(T);
    // as folhas finas (duas faces) levam a luz assada pela normal do vértice, que o winding escolheu ao acaso: vira a normal para
    // o lado de cima/da frente NO MUNDO (o pé tombado deita o cadarço no chão: a normal certa é a que olha para o teto)
    const pref = at.rz ? new T.Vector3(0, 1, 0.1) : new T.Vector3(0, 0.4, 1).applyEuler(new T.Euler(0, at.ry, 0, "XYZ"));
    const R = new T.Matrix4().makeRotationFromEuler(new T.Euler(at.rx ?? 0, at.ry, at.rz ?? 0, "XYZ"));
    for (const sheet of pieces.sheets) faceToward(sheet.geo, R, at.id === "esquerdo", pref);
    const cellFor = (name: string) => (name === "sola" ? cells.side : name === "cabedal" ? cells.upper : name === "cano" ? cells.ankle : name === "boca" ? cells.ankle : name === "lingueta" ? cells.tongue : cells.lace);
    // a sola precisa de duas células (parede e desenho de baixo): as UVs de planta caem no desenho, as da parede na lateral
    for (const s of pieces.solids) {
      if (s.name === "sola") splitSole(s.geo, A);
      else A.add(s.geo, cellFor(s.name));
    }
    for (const s of pieces.sheets) A.add(s.geo, cellFor(s.name));
    let geo = A.build();
    if (at.id === "esquerdo") geo = mirrorX(geo);
    const mesh = m.mesh(m.own(geo), mat, root, at.x, at.y, at.z, { name: `all-star-${at.id}`, cast: false, ry: at.ry, rz: at.rz ?? 0 });
    shoes[at.id] = mesh;
  }
  return { root, shoes };
}

/** Separa a sola em parede (UV por volta/altura → célula da lateral) e tampas (UV de planta → célula do desenho de baixo). */
function splitSole(geo: THREE.BufferGeometry, A: ReturnType<typeof createAssembly>) {
  const idx = geo.getIndex()!;
  const pos = geo.getAttribute("position");
  const wall: number[] = [];
  const cap: number[] = [];
  const isCap = (i: number) => Math.abs(geo.getAttribute("normal").getY(i)) > 0.5;
  for (let t = 0; t < idx.count; t += 3) {
    const tri = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    (tri.every(isCap) ? cap : wall).push(...tri);
  }
  const make = (list: number[]) => {
    const g = geo.clone();
    g.setIndex(list);
    return g;
  };
  A.add(make(wall), SNEAKER_CELLS.side);
  const bottom: number[] = [];
  const top: number[] = [];
  for (let t = 0; t < cap.length; t += 3) (pos.getY(cap[t]) < SHOE.soleH / 2 ? bottom : top).push(cap[t], cap[t + 1], cap[t + 2]);
  A.add(make(bottom), SNEAKER_CELLS.tread);
  A.add(make(top), SNEAKER_CELLS.side);
  geo.dispose();
}

/** Espelha em x: o x dos vértices e das normais troca de sinal e a ordem dos triângulos inverte. */
export function mirrorX(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
    nor.setX(i, -nor.getX(i));
  }
  const idx = geo.getIndex();
  if (idx) for (let t = 0; t < idx.count; t += 3) {
    const b = idx.getX(t + 1);
    idx.setX(t + 1, idx.getX(t + 2));
    idx.setX(t + 2, b);
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  return geo;
}

/** Vira (±) as normais de uma folha fina para que, no mundo (`R`, com o espelho do pé esquerdo), olhem para o lado de `pref`. */
export function faceToward(geo: THREE.BufferGeometry, R: THREE.Matrix4, mirrored: boolean, pref: THREE.Vector3): void {
  const nor = geo.getAttribute("normal");
  const v = new (pref.constructor as typeof THREE.Vector3)();
  for (let i = 0; i < nor.count; i++) {
    v.set(mirrored ? -nor.getX(i) : nor.getX(i), nor.getY(i), nor.getZ(i)).transformDirection(R);
    if (v.dot(pref) < 0) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  }
  nor.needsUpdate = true;
}
