import type * as THREE from "three";

/**
 * Caixa de cantos redondos (B12): cantos de verdade, não chanfro, para o que é macio (almofada, braço de sofá, sola de
 * tênis). Cada eixo ganha linhas na faixa do arredondamento (`h − r` e `h`) e os vértices da superfície da caixa são
 * projetados na caixa arredondada (o ponto mais próximo do núcleo `h − r` mais `r` de afastamento), então a normal sai
 * suave e exata e o canto leva só 2 faixas por quarto de círculo (3 com `soft`, que põe uma linha a mais no ombro). `puff` incha a face de cima (a almofada
 * cheia), `open` tira faces que ninguém vê, e `maxCell` subdivide o miolo reto para a textura afim não nadar.
 *
 * Sem three em tempo de execução (o módulo chega por parâmetro). Origem no centro da caixa.
 */
export type RoundedBoxOptions = {
  w: number;
  h: number;
  d: number;
  /** Raio do canto (limitado a 45% do menor lado). */
  r: number;
  /** Quanto a face de cima incha no meio (m), zero nas bordas. */
  puff?: number;
  /** Faces que não entram: `bottom` (a de baixo), `back` (−z), `front` (+z). */
  open?: { bottom?: boolean; back?: boolean; front?: boolean };
  /** Maior aresta de célula no miolo reto (m); padrão: sem subdivisão extra. */
  maxCell?: number;
  /** Uma linha a mais no ombro de cada canto (3 faixas por quarto de círculo em vez de 2). */
  soft?: boolean;
  /** UV: por metro de mundo (`tile`, com `offset`) ou a face inteira de 0 a 1. */
  uv?: { mode: "world"; tile: number; offset?: readonly [number, number] } | { mode: "face" };
};

/** Linhas de um eixo de meia-medida `hh` com raio `r`: borda, ombro, miolo (a cada `maxCell`) e o lado oposto. */
export function axisLines(hh: number, r: number, maxCell = Infinity, soft = false): number[] {
  const shoulder = soft ? [-hh, -hh + 0.35 * r, -hh + r] : [-hh, -hh + r];
  const core0 = -hh + r;
  const core1 = hh - r;
  const n = core1 - core0 > 1e-9 ? Math.max(1, Math.ceil((core1 - core0) / maxCell - 1e-9)) : 0;
  const mid: number[] = [];
  for (let i = 1; i < n; i++) mid.push(core0 + ((core1 - core0) * i) / n);
  return soft ? [...shoulder, ...mid, hh - r, hh - 0.35 * r, hh] : [...shoulder, ...mid, hh - r, hh];
}

export function roundedBox(three: typeof THREE, o: RoundedBoxOptions): THREE.BufferGeometry {
  const hx = o.w / 2;
  const hy = o.h / 2;
  const hz = o.d / 2;
  const r = Math.min(o.r, Math.min(o.w, o.h, o.d) * 0.45);
  const half = [hx, hy, hz] as const;
  const lines = half.map((hh) => axisLines(hh, r, o.maxCell, o.soft));
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const puff = o.puff ?? 0;
  const uvMode = o.uv ?? { mode: "face" as const };

  // faces: (eixo normal, sinal, eixos a e b com a × b = normal)
  const faces: { n: number; s: 1 | -1; a: number; b: number }[] = [
    { n: 0, s: 1, a: 1, b: 2 },
    { n: 0, s: -1, a: 2, b: 1 },
    { n: 1, s: 1, a: 2, b: 0 },
    { n: 1, s: -1, a: 0, b: 2 },
    { n: 2, s: 1, a: 0, b: 1 },
    { n: 2, s: -1, a: 1, b: 0 },
  ];
  const skip = (f: (typeof faces)[number]) => (f.n === 1 && f.s === -1 && o.open?.bottom) || (f.n === 2 && f.s === -1 && o.open?.back) || (f.n === 2 && f.s === 1 && o.open?.front);

  const project = (p: [number, number, number]) => {
    const inner = p.map((v, k) => Math.max(-(half[k] - r), Math.min(half[k] - r, v)));
    const d = p.map((v, k) => v - inner[k]);
    const len = Math.hypot(d[0], d[1], d[2]);
    if (len < 1e-9) return { p, n: p.map((v) => Math.sign(v)) as [number, number, number] };
    const n = d.map((v) => v / len) as [number, number, number];
    return { p: inner.map((v, k) => v + n[k] * r) as [number, number, number], n };
  };

  for (const f of faces) {
    if (skip(f)) continue;
    const A = lines[f.a];
    const B = lines[f.b];
    const base = pos.length / 3;
    for (let j = 0; j < B.length; j++) {
      for (let i = 0; i < A.length; i++) {
        const raw: [number, number, number] = [0, 0, 0];
        raw[f.n] = f.s * half[f.n];
        raw[f.a] = A[i];
        raw[f.b] = B[j];
        const q = project(raw);
        const p = q.p;
        const n = [...q.n] as [number, number, number];
        if (puff > 0 && p[1] > 0) {
          // incha a face de cima: bossa suave que some nas bordas; a normal inclina com a inclinação da bossa
          const fx = 1 - (p[0] / hx) ** 2;
          const fz = 1 - (p[2] / hz) ** 2;
          p[1] += puff * fx * fz;
          const dx = puff * fz * (-2 * p[0]) / (hx * hx);
          const dz = puff * fx * (-2 * p[2]) / (hz * hz);
          const k = Math.max(0, n[1]);
          n[0] -= dx * k;
          n[2] -= dz * k;
          const l = Math.hypot(n[0], n[1], n[2]);
          n[0] /= l;
          n[1] /= l;
          n[2] /= l;
        }
        pos.push(p[0], p[1], p[2]);
        nor.push(n[0], n[1], n[2]);
        // UV
        const wx = p[0];
        const wy = p[1];
        const wz = p[2];
        let u: number;
        let v: number;
        if (uvMode.mode === "world") {
          const [ou, ov] = uvMode.offset ?? [0, 0];
          const pick = f.n === 0 ? [wz, wy] : f.n === 1 ? [wx, wz] : [wx, wy];
          u = (pick[0] + ou) / uvMode.tile;
          v = (pick[1] + ov) / uvMode.tile;
        } else {
          u = (A[i] + half[f.a]) / (2 * half[f.a]);
          v = (B[j] + half[f.b]) / (2 * half[f.b]);
        }
        uvs.push(u, v);
      }
    }
    const cols = A.length;
    for (let j = 0; j < B.length - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const v00 = base + j * cols + i;
        const v10 = v00 + 1;
        const v01 = v00 + cols;
        const v11 = v01 + 1;
        idx.push(v00, v10, v11, v00, v11, v01);
      }
    }
  }
  const geo = new three.BufferGeometry();
  geo.setAttribute("position", new three.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new three.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new three.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
