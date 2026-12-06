import { mulberry, type Rng } from "../../render/paint";

/**
 * Materiais da sala cinza em alta fidelidade, pintados em código (portados da prova B2, `prova-b2/textures.js`):
 * cada um sai em três telas do mesmo desenho, cor (sRGB), relevo (vira mapa normal) e ORM (oclusão, rugosidade,
 * metal). Sorteio só por semente: a luz assada continua valendo entre builds.
 */

export type PaintedSet = { color: HTMLCanvasElement; normal: HTMLCanvasElement; orm: HTMLCanvasElement };

const canvas = (w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("textura: sem contexto 2D");
  return [c, g];
};

/** Ruído de valor em oitavas, desenhado como nuvens suaves. */
function clouds(g: CanvasRenderingContext2D, w: number, h: number, r: Rng, o: { cells?: number; alpha?: number; color?: string; octaves?: number } = {}) {
  const { cells = 6, alpha = 0.1, color = "0,0,0", octaves = 4 } = o;
  const [cr, cg, cb] = color.split(",").map(Number);
  for (let k = 0; k < octaves; k++) {
    const n = cells * 2 ** k;
    const [small, sg] = canvas(n);
    const img = sg.createImageData(n, n);
    for (let i = 0; i < n * n; i++) img.data.set([cr, cg, cb, r() * 255], i * 4);
    sg.putImageData(img, 0, 0);
    g.globalAlpha = alpha / (k + 1);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(small, 0, 0, w, h);
  }
  g.globalAlpha = 1;
}

function speck(g: CanvasRenderingContext2D, w: number, h: number, r: Rng, count: number, colors: string[], size: [number, number], alpha = 1) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    g.globalAlpha = alpha * (0.5 + r() * 0.5);
    const x = r() * w;
    const y = r() * h;
    const s = size[0] + r() * (size[1] - size[0]);
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const rr = s * (0.55 + r() * 0.6);
      if (k) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.fill();
  }
  g.globalAlpha = 1;
}

function scratches(g: CanvasRenderingContext2D, w: number, h: number, r: Rng, count: number, style: string, len: [number, number], width = 1) {
  g.strokeStyle = style;
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    const y = r() * h;
    const a = r() * Math.PI * 2;
    const l = len[0] + r() * (len[1] - len[0]);
    g.lineWidth = width * (0.4 + r());
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a + 0.2) * l * 0.5, y + Math.sin(a + 0.2) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
}

/** Mapa normal a partir de uma tela de altura (cinza), com bordas que se repetem. */
function normalFrom(height: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = height.width;
  const h = height.height;
  const src = (height.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, w, h).data;
  const [c, g] = canvas(w, h);
  const out = g.createImageData(w, h);
  const at = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      out.data.set([((dx / l) * 0.5 + 0.5) * 255, ((dy / l) * 0.5 + 0.5) * 255, ((1 / l) * 0.5 + 0.5) * 255, 255], (y * w + x) * 4);
    }
  g.putImageData(out, 0, 0);
  return c;
}

/** ORM a partir da rugosidade em cinza: R oclusão (1), G rugosidade, B metal (0). */
function ormFrom(rough: HTMLCanvasElement): HTMLCanvasElement {
  const w = rough.width;
  const h = rough.height;
  const src = (rough.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, w, h).data;
  const [c, g] = canvas(w, h);
  const out = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) out.data.set([255, src[i * 4], 0, 255], i * 4);
  g.putImageData(out, 0, 0);
  return c;
}

const gray = (v: number) => `rgb(${v},${v},${v})`;
function fill(size: number, fills: string[], h = size) {
  return fills.map((f) => {
    const [c, g] = canvas(size, h);
    g.fillStyle = f;
    g.fillRect(0, 0, size, h);
    return [c, g] as const;
  });
}

/** Granilite de 1 m por placa, com junta de latão na borda (a placa ocupa a textura inteira). */
export function paintGranilite(size = 1024, seed = 7): PaintedSet {
  const r = mulberry(seed);
  const S = size;
  const k = S / 1024;
  const [[c, g], [hc, hg], [rc, rg]] = fill(S, ["#7d776c", gray(128), gray(70)]);
  clouds(g, S, S, r, { alpha: 0.22, color: "40,34,26" });
  speck(g, S, S, r, 2600, ["#a49d8f", "#5f5950", "#8c7e69", "#474239", "#b3ac9d"], [2 * k, 9 * k], 0.85);
  clouds(g, S, S, r, { alpha: 0.2, color: "92,84,70", cells: 9, octaves: 3 });
  speck(g, S, S, r, 9000, ["#a69f91", "#4c463e"], [0.8 * k, 2 * k]);
  g.strokeStyle = "#6f5c34";
  g.lineWidth = 5 * k;
  g.strokeRect(0, 0, S, S);
  hg.strokeStyle = gray(90);
  hg.lineWidth = 6 * k;
  hg.strokeRect(0, 0, S, S);
  clouds(rg, S, S, r, { alpha: 0.5, color: "190,190,190", cells: 3 });
  scratches(rg, S, S, r, 260, "rgba(200,200,200,.35)", [20 * k, 160 * k]);
  scratches(g, S, S, r, 70, "rgba(30,26,20,.25)", [30 * k, 140 * k]);
  return { color: c, normal: normalFrom(hc, 2.2), orm: ormFrom(rc) };
}

/** Reboco pintado de cinza da sala de engenharia: tinta fosca, rolo, manchas de umidade e sujeira junto ao piso. */
export function paintPlaster(size = 1024, seed = 31): PaintedSet {
  const r = mulberry(seed);
  const S = size;
  const k = S / 1024;
  const [[c, g], [hc, hg], [rc, rg]] = fill(S, ["#9c9a95", gray(128), gray(215)]);
  clouds(g, S, S, r, { alpha: 0.16, color: "50,46,40", cells: 5, octaves: 5 });
  clouds(hg, S, S, r, { alpha: 0.35, color: "255,255,255", cells: 40, octaves: 3 });
  speck(g, S, S, r, 4000, ["#85827b", "#b9b6ae"], [0.6 * k, 1.8 * k], 0.45);
  // passadas de rolo: faixas verticais quase invisíveis
  for (let x = 0; x < S; x += 90 * k) {
    g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.015 + r() * 0.02})`;
    g.fillRect(x + r() * 20 * k, 0, 70 * k, S);
  }
  // escorridos de umidade do teto
  for (let i = 0; i < 9; i++) {
    const x = r() * S;
    const len = S * (0.1 + r() * 0.35);
    const grd = g.createLinearGradient(0, 0, 0, len);
    grd.addColorStop(0, `rgba(80,70,52,${0.1 + r() * 0.14})`);
    grd.addColorStop(1, "rgba(80,70,52,0)");
    g.fillStyle = grd;
    g.fillRect(x, 0, (3 + r() * 30) * k, len);
  }
  const dirt = g.createLinearGradient(0, S - 120 * k, 0, S);
  dirt.addColorStop(0, "rgba(30,26,20,0)");
  dirt.addColorStop(1, "rgba(30,26,20,.45)");
  g.fillStyle = dirt;
  g.fillRect(0, S - 120 * k, S, 120 * k);
  scratches(g, S, S, r, 40, "rgba(40,38,34,.18)", [20 * k, 120 * k]);
  rg.globalAlpha = 1;
  return { color: c, normal: normalFrom(hc, 3), orm: ormFrom(rc) };
}

/** Esmalte da caneca: branco gasto, com o anel da borda azul e pintas de ferrugem onde lascou. */
export function paintEnamel(size = 512, seed = 5): PaintedSet {
  const r = mulberry(seed);
  const S = size;
  const k = S / 512;
  const [[c, g], [hc, hg], [rc, rg]] = fill(S, ["#e6e1d4", gray(128), gray(70)]);
  clouds(g, S, S, r, { alpha: 0.08, color: "120,100,70", cells: 4, octaves: 3 });
  // borda azul em cima (v perto de 1 = topo da caneca)
  g.fillStyle = "#24364f";
  g.fillRect(0, 0, S, 18 * k);
  // lascas: esmalte saiu, ferro escuro e ferrugem em volta, relevo para dentro
  for (let i = 0; i < 6; i++) {
    const x = r() * S;
    const y = (r() < 0.6 ? r() * 40 : r() * S) * k;
    const s = (3 + r() * 7) * k;
    g.fillStyle = "rgba(120,70,30,.55)";
    g.beginPath();
    g.arc(x, y, s * 1.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#23201c";
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
    hg.fillStyle = gray(70);
    hg.beginPath();
    hg.arc(x, y, s, 0, Math.PI * 2);
    hg.fill();
    rg.fillStyle = gray(200);
    rg.beginPath();
    rg.arc(x, y, s * 1.2, 0, Math.PI * 2);
    rg.fill();
  }
  // escorrido de café seco de um lado
  const grd = g.createLinearGradient(0, 18 * k, 0, 120 * k);
  grd.addColorStop(0, "rgba(70,40,18,.5)");
  grd.addColorStop(1, "rgba(70,40,18,0)");
  g.fillStyle = grd;
  g.fillRect(S * 0.62, 18 * k, 7 * k, 102 * k);
  return { color: c, normal: normalFrom(hc, 1.5), orm: ormFrom(rc) };
}
