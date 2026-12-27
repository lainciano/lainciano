import { paramOf, type Island } from "./atlas";

/**
 * Do atlas ao assador e de volta (puro): quais texels de uma ilha a malha cobre e onde amostrar cada um
 * (`rasterIsland`), o borrão que tira o ruído só entre texels válidos da mesma ilha (`blurMasked`) e a folga que a
 * filtragem bilinear lê (`dilate`).
 */

export const TEXEL_NONE = 0;
/** O centro do texel está num triângulo da malha. */
export const TEXEL_INSIDE = 1;
/** O centro está fora, mas a menos de `reach` texel de um triângulo: amostra o ponto mais perto dele (beira de vão). */
export const TEXEL_NEAR = 2;

export type IslandRaster = {
  /** Por texel da ilha (linha a linha, `j * w + i`): `TEXEL_*`. */
  state: Uint8Array;
  /** Parâmetros (s, t) do ponto amostrado no plano da ilha. */
  s: Float32Array;
  t: Float32Array;
};

type P2 = [number, number];

/** Ponto do triângulo (a, b, c) mais perto de p, em 2D (Ericson, "Real-Time Collision Detection" 5.1.5). */
function closestOnTriangle(p: P2, a: P2, b: P2, c: P2): P2 {
  const ab: P2 = [b[0] - a[0], b[1] - a[1]];
  const ac: P2 = [c[0] - a[0], c[1] - a[1]];
  const ap: P2 = [p[0] - a[0], p[1] - a[1]];
  const d1 = ab[0] * ap[0] + ab[1] * ap[1];
  const d2 = ac[0] * ap[0] + ac[1] * ap[1];
  if (d1 <= 0 && d2 <= 0) return a;
  const bp: P2 = [p[0] - b[0], p[1] - b[1]];
  const d3 = ab[0] * bp[0] + ab[1] * bp[1];
  const d4 = ac[0] * bp[0] + ac[1] * bp[1];
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [a[0] + ab[0] * v, a[1] + ab[1] * v];
  }
  const cp: P2 = [p[0] - c[0], p[1] - c[1]];
  const d5 = ab[0] * cp[0] + ab[1] * cp[1];
  const d6 = ac[0] * cp[0] + ac[1] * cp[1];
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [a[0] + ac[0] * w, a[1] + ac[1] * w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w];
  }
  return p;
}

/**
 * Marca os texels da ilha cobertos pelos triângulos (`tris`: posições em mundo, 9 números por triângulo, todos no
 * plano da ilha). Texel de dentro amostra o próprio centro; o de perto (beira de vão) amostra o ponto mais próximo do
 * triângulo, empurrado `nudgeMeters` para dentro dele (nunca o vão). Depois, todo ponto fica a `insetMeters` da
 * borda da ilha: a quina com a parede vizinha não fica em cima do plano dela (vazamento de luz pela junta).
 */
export function rasterIsland(island: Island, tris: ArrayLike<number>, o: { reach?: number; nudgeMeters?: number; insetMeters?: number }): IslandRaster {
  const { w, h, frame } = island;
  const n = w * h;
  const state = new Uint8Array(n);
  const s = new Float32Array(n);
  const t = new Float32Array(n);
  const best = new Float32Array(n).fill(Infinity);
  const reach = o.reach ?? 0.75;
  const lenU = Math.hypot(...frame.u);
  const lenV = Math.hypot(...frame.v);
  // texels por metro em cada eixo (a ilha pode não ser quadrada por texel)
  const kx = (w - 1) / lenU;
  const ky = (h - 1) / lenV;
  const toTexel = (k: number): P2 => {
    const [ps, pt] = paramOf(frame, [tris[k], tris[k + 1], tris[k + 2]]);
    return [ps * (w - 1), pt * (h - 1)];
  };
  for (let k = 0; k + 8 < tris.length; k += 9) {
    const a = toTexel(k);
    const b = toTexel(k + 3);
    const c = toTexel(k + 6);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const i0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - reach));
    const i1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0]) + reach));
    const j0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - reach));
    const j1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1]) + reach));
    const eps = 1e-6 * Math.abs(area);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const at = j * w + i;
        if (state[at] === TEXEL_INSIDE) continue;
        // coordenadas baricêntricas com o sinal da área (qualquer enrolamento)
        const w0 = ((b[0] - i) * (c[1] - j) - (c[0] - i) * (b[1] - j)) / area;
        const w1 = ((c[0] - i) * (a[1] - j) - (a[0] - i) * (c[1] - j)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 >= -eps && w1 >= -eps && w2 >= -eps) {
          state[at] = TEXEL_INSIDE;
          s[at] = i / (w - 1);
          t[at] = j / (h - 1);
          continue;
        }
        const q = closestOnTriangle([i, j], a, b, c);
        const d = Math.hypot(q[0] - i, q[1] - j);
        if (d > reach || d >= best[at]) continue;
        best[at] = d;
        state[at] = TEXEL_NEAR;
        // para dentro do triângulo, em metros (cada eixo com a própria escala)
        const mx = (cx - q[0]) / kx;
        const my = (cy - q[1]) / ky;
        const ml = Math.hypot(mx, my);
        const step = ml > 0 ? Math.min(1, (o.nudgeMeters ?? 0.003) / ml) : 0;
        s[at] = (q[0] + (cx - q[0]) * step) / (w - 1);
        t[at] = (q[1] + (cy - q[1]) * step) / (h - 1);
      }
  }
  const insetS = Math.min(0.5, (o.insetMeters ?? 0) / lenU);
  const insetT = Math.min(0.5, (o.insetMeters ?? 0) / lenV);
  for (let at = 0; at < n; at++) {
    if (!state[at]) continue;
    s[at] = Math.min(1 - insetS, Math.max(insetS, s[at]));
    t[at] = Math.min(1 - insetT, Math.max(insetT, t[at]));
  }
  return { state, s, t };
}

/**
 * Borrão gaussiano separável só entre texels válidos (`mask`) dentro do retângulo `rect` (a ilha): convolução
 * normalizada, então a beira de um vão não puxa o escuro de fora e duas ilhas vizinhas não se misturam. Devolve uma
 * cópia; fora da máscara e do retângulo, os valores originais.
 */
export function blurMasked(data: Float32Array, channels: number, width: number, height: number, mask: Uint8Array, rect: { x: number; y: number; w: number; h: number }, sigma: number): Float32Array {
  const out = Float32Array.from(data);
  if (!(sigma > 0)) return out;
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const { x: rx, y: ry, w, h } = rect;
  if (rx < 0 || ry < 0 || rx + w > width || ry + h > height) throw new Error("lightmap: retângulo fora do atlas");
  const c1 = channels + 1;
  // passo 1 (linhas): soma ponderada de valor·máscara e da máscara
  const tmp = new Float32Array(w * h * c1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * c1;
      for (let d = -r; d <= r; d++) {
        const xx = x + d;
        if (xx < 0 || xx >= w) continue;
        const src = (ry + y) * width + rx + xx;
        if (!mask[src]) continue;
        const kk = k[d + r];
        for (let c = 0; c < channels; c++) tmp[o + c] += data[src * channels + c] * kk;
        tmp[o + channels] += kk;
      }
    }
  // passo 2 (colunas) e a divisão
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dst = (ry + y) * width + rx + x;
      if (!mask[dst]) continue;
      let den = 0;
      const num = new Float64Array(channels);
      for (let d = -r; d <= r; d++) {
        const yy = y + d;
        if (yy < 0 || yy >= h) continue;
        const o = (yy * w + x) * c1;
        const kk = k[d + r];
        for (let c = 0; c < channels; c++) num[c] += tmp[o + c] * kk;
        den += tmp[o + channels] * kk;
      }
      if (den > 0) for (let c = 0; c < channels; c++) out[dst * channels + c] = num[c] / den;
    }
  return out;
}

/**
 * Folga: cada passada dá a todo texel inválido vizinho (8) de um válido a média dos válidos em volta, e o marca
 * válido. Muda `data` e `mask` no lugar.
 */
export function dilate(data: Float32Array, channels: number, width: number, height: number, mask: Uint8Array, passes: number): void {
  for (let p = 0; p < passes; p++) {
    const add: number[] = [];
    const vals: number[][] = [];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = y * width + x;
        if (mask[at]) continue;
        let n = 0;
        const sum = new Array<number>(channels).fill(0);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
            const nb = yy * width + xx;
            if (!mask[nb]) continue;
            for (let c = 0; c < channels; c++) sum[c] += data[nb * channels + c];
            n += 1;
          }
        if (n === 0) continue;
        add.push(at);
        vals.push(sum.map((v) => v / n));
      }
    if (add.length === 0) return;
    add.forEach((at, i) => {
      for (let c = 0; c < channels; c++) data[at * channels + c] = vals[i][c];
      mask[at] = 1;
    });
  }
}
