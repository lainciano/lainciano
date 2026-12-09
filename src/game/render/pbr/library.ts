/**
 * Biblioteca de materiais da prova B (auditoria 06/12, M2), portada de `docs/superpowers/specs/assets/cripta/
 * antessala-hd/textures.js`: cor, relevo e aspereza saem do MESMO desenho, em 1024–2048 px. Cada função devolve os
 * três canvases e a força do relevo; `render/pbr/maps.ts` transforma em texturas (normal a partir da altura) e o kit
 * cacheia por chave. Só roda no navegador (canvas), nunca no JS inicial (o jogo é carregado por `import()`).
 */

export type PbrCanvases = { color: HTMLCanvasElement; height: HTMLCanvasElement; rough: HTMLCanvasElement; strength: number };
type G = CanvasRenderingContext2D;
export type Rng = () => number;

export function rng(seed: number): Rng {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const canvas = (w: number, h = w): [HTMLCanvasElement, G] => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d", { willReadFrequently: true }) as G];
};

/** Ruído de valor em oitavas, desenhado como nuvens suaves. */
export function clouds(g: G, w: number, h: number, r: Rng, { cells = 6, alpha = 0.1, color = "0,0,0", octaves = 4 } = {}) {
  const [cr, cg, cb] = color.split(",").map(Number);
  for (let o = 0; o < octaves; o++) {
    const n = cells * 2 ** o;
    const [small, sg] = canvas(n);
    const img = sg.createImageData(n, n);
    for (let i = 0; i < n * n; i++) img.data.set([cr, cg, cb, r() * 255], i * 4);
    sg.putImageData(img, 0, 0);
    g.globalAlpha = alpha / (o + 1);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(small, 0, 0, w, h);
  }
  g.globalAlpha = 1;
}

export function speck(g: G, w: number, h: number, r: Rng, count: number, colors: string[], size: [number, number], alpha = 1) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[(r() * colors.length) | 0];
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

export function scratches(g: G, w: number, h: number, r: Rng, count: number, style: string, len: [number, number], width = 1) {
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

export const gray = (v: number) => `rgb(${v},${v},${v})`;
/** Os três canvases (cor, altura, aspereza) já preenchidos. */
export function base(size: number, fills: [string, string, string], h = size): [[HTMLCanvasElement, G], [HTMLCanvasElement, G], [HTMLCanvasElement, G]] {
  return fills.map((f) => {
    const [c, g] = canvas(size, h);
    g.fillStyle = f;
    g.fillRect(0, 0, size, h);
    return [c, g] as [HTMLCanvasElement, G];
  }) as [[HTMLCanvasElement, G], [HTMLCanvasElement, G], [HTMLCanvasElement, G]];
}
const set = (color: HTMLCanvasElement, height: HTMLCanvasElement, rough: HTMLCanvasElement, strength: number): PbrCanvases => ({ color, height, rough, strength });

/** Granilite em placas de 1 m com junta de latão. */
export function granilite(): PbrCanvases {
  const r = rng(7);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#7d776c", gray(128), gray(70)]);
  clouds(g, S, S, r, { alpha: 0.22, color: "40,34,26" });
  speck(g, S, S, r, 2600, ["#a49d8f", "#5f5950", "#8c7e69", "#474239", "#b3ac9d"], [2, 9], 0.85);
  clouds(g, S, S, r, { alpha: 0.2, color: "92,84,70", cells: 9, octaves: 3 });
  speck(g, S, S, r, 9000, ["#a69f91", "#4c463e"], [0.8, 2]);
  g.strokeStyle = "#6f5c34";
  g.lineWidth = 5;
  g.strokeRect(0, 0, S, S);
  hg.strokeStyle = gray(90);
  hg.lineWidth = 6;
  hg.strokeRect(0, 0, S, S);
  clouds(rg, S, S, r, { alpha: 0.5, color: "190,190,190", cells: 3 });
  scratches(rg, S, S, r, 260, "rgba(200,200,200,.35)", [20, 160]);
  scratches(g, S, S, r, 70, "rgba(30,26,20,.25)", [30, 140]);
  return set(c, hc, rc, 2.2);
}

/**
 * Teto (`antessala-hd/textures2.js` `ceiling` + o escorrido da `textures.js`): forro manchado de umidade, a infiltração
 * sobre a janela oeste (u ≈ 0,05, v ≈ 0,33 na grade do teto) e uma rachadura; cor, relevo e aspereza do mesmo desenho.
 */
export function ceiling(): PbrCanvases {
  const r = rng(61);
  const W = 2048;
  const H = 2048;
  const [[c, g], [hc, hg], [rc, rg]] = base(W, ["#8f8874", gray(128), gray(235)], H);
  clouds(g, W, H, r, { alpha: 0.24, color: "52,44,30", cells: 4, octaves: 5 });
  clouds(hg, W, H, r, { alpha: 0.3, color: "255,255,255", cells: 30, octaves: 3 });
  speck(g, W, H, r, 5200, ["#6b6350", "#bdb496"], [0.6, 2.2], 0.5);
  for (let i = 0; i < 1600; i++) {
    const x = r() * W;
    const y = r() * H;
    const rx = 6 + r() * 52;
    const ry = 6 + r() * 40;
    g.fillStyle = `rgba(${r() < 0.5 ? "60,52,38" : "190,182,160"},0.09)`;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }
  for (const k of [1, 0.74, 0.5]) {
    g.strokeStyle = `rgba(92,60,24,${0.34 * k + 0.1})`;
    g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const rr = 300 * k * (0.8 + r() * 0.35);
      g[i ? "lineTo" : "moveTo"](140 + Math.cos(a) * rr * 1.25, 680 + Math.sin(a) * rr);
    }
    g.stroke();
    g.fillStyle = "rgba(104,70,30,.12)";
    g.fill();
  }
  // escorridos de umidade
  for (let i = 0; i < 12; i++) {
    const x = r() * W;
    const len = 160 + r() * 520;
    const grd = g.createLinearGradient(0, 0, 0, len);
    grd.addColorStop(0, `rgba(86,62,30,${0.14 + r() * 0.16})`);
    grd.addColorStop(1, "rgba(86,62,30,0)");
    g.fillStyle = grd;
    g.fillRect(x, 0, 4 + r() * 30, len);
  }
  // rachadura em zigue-zague: escura na cor, funda no relevo
  for (const [ctx, style, w] of [[g, "rgba(30,24,16,.7)", 3], [hg, gray(40), 5]] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = w;
    const rr = rng(7);
    let x = 900;
    let y = 600;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 26; i++) {
      x += 28 + rr() * 40;
      y += (rr() - 0.35) * 60;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return set(c, hc, rc, 1.6);
}

/** Parede inteira (largura × 2,8 m): tinta a óleo verde até 1,25 m, filete à mão, cal em cima, umidade e descasque. */
export function wall(seed: number, widthM: number): PbrCanvases {
  const r = rng(seed);
  const W = 2048;
  const H = Math.round((W * 2.8) / widthM);
  const [[c, g], [hc, hg], [rc, rg]] = base(W, ["#b8ad93", gray(128), gray(225)], H);
  const dado = H * (1 - 1.25 / 2.8);
  g.fillStyle = "#566b5c";
  g.fillRect(0, dado, W, H - dado);
  rg.fillStyle = gray(105);
  rg.fillRect(0, dado, W, H - dado);
  clouds(g, W, H, r, { alpha: 0.2, color: "60,48,30", cells: 5, octaves: 5 });
  clouds(hg, W, H, r, { alpha: 0.35, color: "255,255,255", cells: 40, octaves: 3 });
  speck(g, W, H, r, 5000, ["#8d836c", "#d5cbb1"], [0.6, 1.8], 0.5);
  const leaks = [0.07, 0.11, 0.58, 0.91].map((k) => k + (r() - 0.5) * 0.1);
  for (let i = 0; i < 17; i++) {
    const x = (leaks[(r() * r() * 4) | 0] + (r() - 0.5) * 0.07) * W;
    const len = H * (0.1 + r() * 0.5);
    const grd = g.createLinearGradient(0, 0, 0, len);
    grd.addColorStop(0, `rgba(86,62,30,${0.16 + r() * 0.2})`);
    grd.addColorStop(1, "rgba(86,62,30,0)");
    g.fillStyle = grd;
    g.fillRect(x, 0, 3 + r() * 36, len);
  }
  const peel = (x: number, y: number, s: number) => {
    const pts = Array.from({ length: 26 }, (_, k) => {
      const a = (k / 26) * Math.PI * 2;
      const rr = s * (0.45 + r() * 0.75);
      return [x + Math.cos(a) * rr * 1.5, y + Math.sin(a) * rr] as const;
    });
    for (const [ctx, fill, edge] of [
      [g, "#7f8370", "rgba(24,28,20,.5)"],
      [hg, gray(95), gray(175)],
      [rg, gray(240), gray(240)],
    ] as const) {
      ctx.beginPath();
      pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  };
  for (let i = 0; i < 9; i++) peel(r() * W, H - 40 - r() * r() * (H - dado) * 0.6, 5 + r() * 20);
  g.strokeStyle = "#2c352e";
  g.lineWidth = 9;
  g.beginPath();
  for (let x = 0; x <= W; x += 40) (x ? g.lineTo(x, dado + (r() - 0.5) * 3) : g.moveTo(x, dado + (r() - 0.5) * 3));
  g.stroke();
  hg.fillStyle = gray(175);
  hg.fillRect(0, dado - 5, W, 10);
  const rail = H * (1 - 0.8 / 2.8);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(${r() < 0.5 ? "25,28,22" : "190,200,180"},${0.15 + r() * 0.3})`;
    g.lineWidth = 0.6 + r() * 2;
    const x = r() * W;
    const y = rail + (r() - 0.5) * 50;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 30 + r() * 200, y + (r() - 0.5) * 8);
    g.stroke();
  }
  const dirt = g.createLinearGradient(0, H - 150, 0, H);
  dirt.addColorStop(0, "rgba(30,24,16,0)");
  dirt.addColorStop(1, "rgba(30,24,16,.6)");
  g.fillStyle = dirt;
  g.fillRect(0, H - 150, W, 150);
  return set(c, hc, rc, 3);
}

export function wood(seed: number, tone = "#4a2e1b"): PbrCanvases {
  const r = rng(seed);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, [tone, gray(128), gray(110)]);
  for (let i = 0; i < 520; i++) {
    const x = r() * S;
    const amp = 4 + r() * 22;
    const phase = r() * 9;
    const dark = r() < 0.62;
    const width = 0.5 + r() * 3.4;
    for (const [ctx, style] of [
      [g, dark ? `rgba(18,9,3,${0.12 + r() * 0.35})` : `rgba(190,130,76,${0.06 + r() * 0.16})`],
      [hg, dark ? "rgba(60,60,60,.4)" : "rgba(200,200,200,.2)"],
    ] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let y = 0; y <= S; y += 32) (y ? ctx.lineTo(x + Math.sin(y / 170 + phase) * amp, y) : ctx.moveTo(x + Math.sin(phase) * amp, y));
      ctx.stroke();
    }
  }
  clouds(g, S, S, r, { alpha: 0.3, color: "10,5,2", cells: 4 });
  clouds(rg, S, S, r, { alpha: 0.55, color: "210,210,210", cells: 5 });
  scratches(g, S, S, r, 110, "rgba(215,170,120,.28)", [6, 70]);
  scratches(hg, S, S, r, 110, "rgba(40,40,40,.7)", [6, 70]);
  return set(c, hc, rc, 1.6);
}

export function formica(): PbrCanvases {
  const r = rng(31);
  const S = 2048;
  const H = 700;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#9c8c6c", gray(128), gray(62)], H);
  speck(g, S, H, r, 16000, ["#7d6e50", "#c4b696", "#5d5038"], [0.7, 2], 0.7);
  clouds(g, S, H, r, { alpha: 0.18, color: "50,36,16" });
  clouds(rg, S, H, r, { alpha: 0.4, color: "160,160,160", cells: 5 });
  scratches(rg, S, H, r, 900, "rgba(185,185,185,.45)", [8, 90]);
  scratches(g, S, H, r, 130, "rgba(240,228,200,.35)", [10, 80]);
  scratches(hg, S, H, r, 130, "rgba(70,70,70,.7)", [10, 80]);
  for (const [x, y, rad] of [
    [640, 380, 62],
    [700, 340, 61],
    [1580, 250, 58],
  ]) {
    g.strokeStyle = "rgba(84,50,20,.34)";
    g.lineWidth = 7;
    g.beginPath();
    g.arc(x, y, rad, 0.3, 5.6);
    g.stroke();
    rg.strokeStyle = gray(150);
    rg.lineWidth = 8;
    rg.beginPath();
    rg.arc(x, y, rad, 0.3, 5.6);
    rg.stroke();
  }
  const burn = g.createRadialGradient(1180, 560, 3, 1180, 560, 40);
  burn.addColorStop(0, "#120a05");
  burn.addColorStop(0.5, "rgba(70,38,14,.8)");
  burn.addColorStop(1, "rgba(70,38,14,0)");
  g.fillStyle = burn;
  g.fillRect(1130, 510, 100, 100);
  const edge = g.createLinearGradient(0, H - 70, 0, H);
  edge.addColorStop(0, "rgba(226,212,180,0)");
  edge.addColorStop(1, "rgba(226,212,180,.5)");
  g.fillStyle = edge;
  g.fillRect(500, H - 70, 900, 70);
  return set(c, hc, rc, 1.2);
}

export function enamel(): PbrCanvases {
  const r = rng(91);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#d9d5c8", gray(128), gray(38)]);
  clouds(g, S, S, r, { alpha: 0.12, color: "110,90,50" });
  g.fillStyle = "#16305c";
  g.fillRect(0, 0, S, 70);
  const chip = (x: number, y: number, s: number) => {
    for (const [ctx, outer, inner] of [
      [g, "#6b3d1f", "#17110d"],
      [hg, gray(70), gray(45)],
      [rg, gray(180), gray(120)],
    ] as const) {
      for (const [fill, k] of [
        [outer, 1],
        [inner, 0.62],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const rr = s * k * (0.5 + r() * 0.8);
          if (i) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.fill();
      }
    }
  };
  chip(180, 44, 30);
  chip(232, 66, 13);
  chip(690, 30, 17);
  chip(420, 790, 22);
  for (let i = 0; i < 30; i++) chip(r() * S, r() < 0.5 ? r() * 90 : 780 + r() * 240, 1.5 + r() * 4);
  speck(g, S, S, r, 500, ["#4a3a24"], [0.6, 1.8], 0.55);
  scratches(rg, S, S, r, 160, "rgba(150,150,150,.4)", [6, 60]);
  return set(c, hc, rc, 2.4);
}

export function brass(): PbrCanvases {
  const r = rng(53);
  const S = 512;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#b08a46", gray(128), gray(80)]);
  clouds(g, S, S, r, { alpha: 0.55, color: "46,34,16", cells: 4, octaves: 5 });
  clouds(rg, S, S, r, { alpha: 0.65, color: "215,215,215", cells: 6 });
  speck(g, S, S, r, 180, ["#2f4a3a", "#231a0c"], [0.8, 3.5], 0.7);
  scratches(g, S, S, r, 220, "rgba(255,226,160,.4)", [4, 50], 0.7);
  scratches(hg, S, S, r, 160, "rgba(60,60,60,.7)", [4, 50], 0.7);
  return set(c, hc, rc, 1.4);
}

/** Alumínio escovado (aro e cantoneiras do balcão): risco fino numa direção, aspereza média, sem ponto branco. */
export function aluminium(): PbrCanvases {
  const r = rng(29);
  const S = 512;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#8c8f91", gray(128), gray(90)]);
  clouds(g, S, S, r, { alpha: 0.18, color: "40,40,40", cells: 3, octaves: 3 });
  scratches(g, S, S, r, 420, "rgba(210,212,214,.22)", [60, 300], 0.8);
  scratches(g, S, S, r, 220, "rgba(40,42,44,.22)", [60, 260], 0.8);
  scratches(hg, S, S, r, 420, "rgba(180,180,180,.5)", [60, 300], 0.8);
  clouds(rg, S, S, r, { alpha: 0.3, color: "200,200,200", cells: 4 });
  return set(c, hc, rc, 0.9);
}

/** Mapa normal a partir de um canvas de altura (cinza), costurado nas bordas. */
export function normalFrom(height: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = height.width;
  const h = height.height;
  const src = (height.getContext("2d") as G).getImageData(0, 0, w, h).data;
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
