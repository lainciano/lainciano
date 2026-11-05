import { blotches, grain, mulberry, type Draw } from "../paint";

/**
 * Desenhos do tapete do kit (B12): a mesma peça da sala cinza, agora com VARIANTES (paleta e desgaste por `variant`),
 * porque os itens mudam e o tapete de uma camada não é o de outra. A variante `vinho` é a da sala cinza, traço por
 * traço (a ordem das chamadas do gerador de números é a mesma, então o resultado é idêntico ao de antes).
 *
 * Desenha em METROS do tapete (o canvas é quadrado, o tapete não): com a transformação, um círculo sai redondo
 * depois de esticado.
 */

/** Paleta e desgaste de uma variante do tapete. Cores na convenção do protótipo 7 (hex/CSS lidos como lineares). */
export type RugVariant = {
  id: string;
  seed: number;
  /** Campo (o fundo) do tapete. */
  field: string;
  /** As quatro faixas de borda, de fora para dentro (larguras fixas: ver `drawRugTop`). */
  bands: readonly [string, string, string, string];
  /** Os losangos da grega, o anel de pontas (dois tons alternados) e os cantos (grande/pequeno). */
  diamond: string;
  ring: readonly [string, string];
  corner: readonly [string, string];
  /** Os seis losangos concêntricos do medalhão, de fora para dentro. */
  medal: readonly [string, string, string, string, string, string];
  /** Cor do caminho gasto (RGB 0..255) e o traçado dele (metros do tapete; `r` é o gerador, para o tremor). */
  worn: readonly [number, number, number];
  path(W: number, H: number, r: () => number): { from: [number, number]; ctrl: [number, number]; to: [number, number] };
  /** A franja: cor do fio claro e do escuro. */
  fringe: readonly [string, string];
};

/** A variante da sala cinza (vinho, azul-noite e mostarda): o caminho entra pelo canto sudeste... pelo nordeste do canvas. */
export const RUG_VINHO: RugVariant = {
  id: "vinho",
  seed: 800,
  field: "#5e2a1d",
  bands: ["#1f2534", "#9a7638", "#2a2f3e", "#9a7638"],
  diamond: "#b08c46",
  ring: ["#cfbf98", "#2a3242"],
  corner: ["#20283a", "#9a7638"],
  medal: ["#20283a", "#9a7638", "#6e3222", "#cfbf98", "#20283a", "#9a7638"],
  worn: [196, 176, 150],
  path: (W, H, r) => ({ from: [W + 0.05, 0.05], ctrl: [W * 0.62, H * 0.42], to: [W * 0.5 + (r() - 0.5) * 0.1, H * 0.95] }),
  fringe: ["#d8ccb0", "#a89878"],
};

/** Tapete da Antessala: terracota queimada, osso e mostarda, com um pouco de verde-musgo (a lã do lainciano, quente). */
export const RUG_BRASA: RugVariant = {
  id: "brasa",
  seed: 4800,
  field: "#7c3a1c",
  bands: ["#2b2118", "#b28a3c", "#46301c", "#d3c196"],
  diamond: "#cfae62",
  ring: ["#e1d3aa", "#3a2a1a"],
  corner: ["#2f2a1c", "#b28a3c"],
  medal: ["#2b2118", "#b28a3c", "#8e4a24", "#e1d3aa", "#4a5a30", "#cfae62"],
  worn: [214, 190, 150],
  // o caminho vem do canto de baixo à direita (a entrada, ao sul e a leste) e corta o tapete rumo à mesinha
  path: (W, H, r) => ({ from: [W + 0.05, H * 0.96], ctrl: [W * 0.62, H * 0.5], to: [W * 0.42 + (r() - 0.5) * 0.1, H * 0.12] }),
  fringe: ["#e0d4b6", "#b0a07c"],
};

/** Uma segunda cara para o mesmo tapete (troca por item): azul-petróleo no lugar do terracota. */
export const RUG_MAR: RugVariant = {
  id: "mar",
  seed: 4900,
  field: "#27455a",
  bands: ["#1a1f26", "#c0a050", "#2f3a46", "#d8caa2"],
  diamond: "#d0b468",
  ring: ["#e4d8b4", "#243240"],
  corner: ["#1c2630", "#c0a050"],
  medal: ["#1a1f26", "#c0a050", "#365a72", "#e4d8b4", "#7a3a22", "#d0b468"],
  worn: [200, 196, 176],
  path: (W, H, r) => ({ from: [W + 0.05, H * 0.96], ctrl: [W * 0.62, H * 0.5], to: [W * 0.42 + (r() - 0.5) * 0.1, H * 0.12] }),
  fringe: ["#dcd2b8", "#aa9e80"],
};

export const RUG_VARIANTS = { vinho: RUG_VINHO, brasa: RUG_BRASA, mar: RUG_MAR } as const;
export type RugVariantId = keyof typeof RUG_VARIANTS;

/** Escala do medalhão e do anel com o menor lado (1 na sala cinza, de 1,1 m; cresce pela metade do que o tapete cresce). */
export const rugScale = (W: number, H: number): number => 1 + (Math.min(W, H) - 1.1) * 0.5;

/**
 * Tapete de lã de `W × H` metros: campo, quatro faixas de borda, gregas em losango, medalhão central, a trama visível, o
 * caminho mais gasto, uma mancha de café e a borda puída num canto. O canvas tem o canto noroeste no topo à esquerda.
 */
export function drawRugTop(variant: RugVariant, W: number, H: number): Draw {
  return (g, w, h) => {
    const r = mulberry(variant.seed);
    g.setTransform(w / W, 0, 0, -h / H, 0, h);
    g.fillStyle = variant.field;
    g.fillRect(0, 0, W, H);
    const band = (ins: number, col: string, lw: number) => {
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.strokeRect(ins, ins, W - ins * 2, H - ins * 2);
    };
    band(0.035, variant.bands[0], 0.06);
    band(0.08, variant.bands[1], 0.018);
    band(0.125, variant.bands[2], 0.045);
    band(0.165, variant.bands[3], 0.008);
    // gregas na faixa escura: losangos
    const step = 0.06;
    g.fillStyle = variant.diamond;
    const diamond = (x: number, y: number, s: number) => {
      g.beginPath();
      g.moveTo(x, y - s);
      g.lineTo(x + s, y);
      g.lineTo(x, y + s);
      g.lineTo(x - s, y);
      g.closePath();
      g.fill();
    };
    for (let x = 0.07; x < W - 0.05; x += step) {
      diamond(x, 0.035, 0.012);
      diamond(x, H - 0.035, 0.012);
    }
    for (let y = 0.07; y < H - 0.05; y += step) {
      diamond(0.035, y, 0.012);
      diamond(W - 0.035, y, 0.012);
    }
    // medalhão: losangos concêntricos e um anel de pontas
    const k = rugScale(W, H);
    const cx = W / 2;
    const cy = H / 2;
    const sizes = [0.38, 0.32, 0.27, 0.17, 0.1, 0.045];
    sizes.forEach((s0, i) => {
      const s = s0 * k;
      g.fillStyle = variant.medal[i];
      g.beginPath();
      g.moveTo(cx, cy - s * 0.72);
      g.lineTo(cx + s, cy);
      g.lineTo(cx, cy + s * 0.72);
      g.lineTo(cx - s, cy);
      g.closePath();
      g.fill();
    });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.fillStyle = i % 2 ? variant.ring[0] : variant.ring[1];
      diamond(cx + Math.cos(a) * 0.46 * k, cy + Math.sin(a) * 0.3 * k, 0.014);
    }
    // cantos: quartos de medalhão
    for (const [x, y] of [[0.17, 0.17], [W - 0.17, 0.17], [0.17, H - 0.17], [W - 0.17, H - 0.17]] as const) {
      g.fillStyle = variant.corner[0];
      g.beginPath();
      g.arc(x, y, 0.09, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = variant.corner[1];
      g.beginPath();
      g.arc(x, y, 0.045, 0, Math.PI * 2);
      g.fill();
    }
    // caminho gasto e desbotado
    g.lineCap = "round";
    const [wr, wg, wb] = variant.worn;
    for (let kk = 0; kk < 8; kk++) {
      g.strokeStyle = `rgba(${wr},${wg},${wb},${0.04 + r() * 0.04})`;
      g.lineWidth = 0.22 + r() * 0.18;
      const p = variant.path(W, H, r);
      g.beginPath();
      g.moveTo(p.from[0], p.from[1]);
      g.quadraticCurveTo(p.ctrl[0], p.ctrl[1], p.to[0], p.to[1]);
      g.stroke();
    }
    // mancha de café
    g.fillStyle = "rgba(40,22,10,.38)";
    g.beginPath();
    g.ellipse(W * 0.3, H * 0.68, 0.07, 0.05, 0.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(30,16,6,.35)";
    g.lineWidth = 0.006;
    g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
    // trama: linhas finas nas duas direções (lã), mais o felpo
    for (let y = 0; y < h; y += 2) {
      g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.06})`;
      g.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 3) {
      g.fillStyle = `rgba(255,240,220,${0.015 + r() * 0.02})`;
      g.fillRect(x, 0, 1, h);
    }
    blotches(g, w, h, r, 10, [24, 16, 10], 1.8, 0.28);
    // borda puída no canto noroeste do tapete (topo esquerdo do canvas)
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(150,120,90,${0.2 + r() * 0.3})`;
      g.fillRect(r() * 26, r() * 8, 1, 2 + r() * 4);
    }
    grain(g, w, h, r, 18);
  };
}

/** Lateral do tapete (a espessura), só quando a peça pede uma textura própria (a sala cinza): trama crua com o ponto da costura. */
export const drawRugSide: Draw = (g, w, h) => {
  const r = mulberry(810);
  g.fillStyle = "#3a2018";
  g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 4) {
    g.fillStyle = `rgba(200,170,130,${0.15 + r() * 0.15})`;
    g.fillRect(x, 0, 2, h);
  }
  grain(g, w, h, r, 14);
};

/**
 * Franja (com alfa): fios de algodão cru amarrados em tufos, uns retos, uns tortos, alguns arrancados. A textura cobre a
 * franja de uma ponta (largura do tapete × 7 cm); `alphaTest` recorta os fios. `tufts` cresce com a largura (34 em 1,1 m).
 */
export function drawFringe(variant: RugVariant, tufts = 34): Draw {
  return (g, w, h) => {
    const r = mulberry(variant.seed + 20);
    g.clearRect(0, 0, w, h);
    for (let t = 0; t < tufts; t++) {
      if (r() < 0.06) continue;
      const x0 = ((t + 0.5) / tufts) * w;
      // nó
      g.fillStyle = "#cfc3a6";
      g.fillRect(x0 - 2, 0, 4, h * 0.16);
      const strands = 4 + Math.floor(r() * 3);
      for (let s = 0; s < strands; s++) {
        g.strokeStyle = r() < 0.3 ? variant.fringe[1] : variant.fringe[0];
        g.lineWidth = 1.1;
        const len = h * (0.6 + r() * 0.38);
        const bend = (r() - 0.5) * 10;
        g.beginPath();
        g.moveTo(x0 + (s - strands / 2) * 0.9, h * 0.15);
        g.quadraticCurveTo(x0 + bend * 0.5, h * 0.15 + len * 0.5, x0 + bend + (s - strands / 2) * 1.6, h * 0.15 + len * 0.84);
        g.stroke();
      }
    }
  };
}
