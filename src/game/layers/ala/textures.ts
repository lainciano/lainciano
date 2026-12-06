import { blotches, edgeWear, grain, mulberry, type Draw } from "../../render/paint";

/**
 * Texturas da ala dos quartos (Episódio 2, spec §9), pintadas em código como as do hotel: o carpete vinho do corredor
 * com o caminho gasto no meio (decalque da sala inteira), o papel de parede listrado descolando nas emendas, o assoalho
 * de tábuas dos quartos e da sala de leitura, o reboco do saguão. Tudo `Draw` (canvas), sem asset externo.
 */

/** Carpete vinho (um painel de 1 m): trama miúda, manchas escuras, fio solto. */
export function drawCarpet(variant: number): Draw {
  return (g, w, h) => {
    const r = mulberry(7300 + variant * 31);
    g.fillStyle = "#4a1d1f";
    g.fillRect(0, 0, w, h);
    // trama: linhas finas cruzadas, quase invisíveis
    for (let y = 0; y < h; y += 3) {
      g.fillStyle = `rgba(${y % 6 === 0 ? "92,40,40" : "34,12,14"},.18)`;
      g.fillRect(0, y, w, 1);
    }
    // o padrão de medalhão gasto, muito apagado
    g.strokeStyle = "rgba(140,96,60,.10)";
    g.lineWidth = 2;
    for (const [cx, cy] of [[w * 0.25, h * 0.25], [w * 0.75, h * 0.75]]) {
      g.beginPath();
      g.ellipse(cx, cy, w * 0.16, h * 0.1, Math.PI / 4, 0, Math.PI * 2);
      g.stroke();
    }
    blotches(g, w, h, r, 5, [20, 6, 8], 1.4, 0.32);
    blotches(g, w, h, r, 18, [110, 60, 52], 2.4, 0.08);
    grain(g, w, h, r, 16);
  };
}

/** O caminho mais claro no meio do corredor (decalque, UV = sala inteira vista de cima; o eixo longo é x). */
export const drawCarpetPath: Draw = (g, w, h) => {
  const r = mulberry(7391);
  g.clearRect(0, 0, w, h);
  for (let n = 0; n < 14; n++) {
    g.strokeStyle = `rgba(176,120,104,${0.025 + r() * 0.03})`;
    g.lineWidth = h * (0.18 + r() * 0.16);
    g.lineCap = "round";
    g.beginPath();
    const y = h * (0.5 + (r() - 0.5) * 0.12);
    g.moveTo(0, y);
    for (let x = 0; x <= w; x += w / 8) g.lineTo(x, y + (r() - 0.5) * h * 0.08);
    g.stroke();
  }
  // poeira junto do rodapé (as bordas não se pisam)
  for (const y0 of [0, h]) {
    const gr = g.createLinearGradient(0, y0, 0, y0 === 0 ? h * 0.16 : h * 0.84);
    gr.addColorStop(0, "rgba(40,30,26,.45)");
    gr.addColorStop(1, "rgba(40,30,26,0)");
    g.fillStyle = gr;
    g.fillRect(0, Math.min(y0, h * 0.84), w, h * 0.16);
  }
};

/** Assoalho de tábuas corridas (painel de 1 m): cinco réguas, verniz gasto, frestas escuras. */
export function drawBoards(variant: number): Draw {
  return (g, w, h) => {
    const r = mulberry(7500 + variant * 17);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const tone = 0.85 + r() * 0.25;
      g.fillStyle = `rgb(${Math.round(92 * tone)},${Math.round(62 * tone)},${Math.round(40 * tone)})`;
      g.fillRect(0, (i * h) / n, w, h / n);
      // veios
      for (let k = 0; k < 7; k++) {
        g.strokeStyle = `rgba(40,24,14,${0.08 + r() * 0.12})`;
        g.lineWidth = 0.6 + r();
        g.beginPath();
        const y = (i * h) / n + r() * (h / n);
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 6, w * 0.6, y + (r() - 0.5) * 6, w, y + (r() - 0.5) * 4);
        g.stroke();
      }
      g.fillStyle = "rgba(18,10,6,.8)";
      g.fillRect(0, (i * h) / n, w, 1.2);
    }
    // topo de régua a cada metro, defasado por variante
    g.fillStyle = "rgba(18,10,6,.7)";
    g.fillRect(((variant + 1) * w) / 5, 0, 1.2, h / n);
    blotches(g, w, h, r, 5, [26, 16, 10], 1.6, 0.25);
    grain(g, w, h, r, 10);
  };
}

/**
 * Papel de parede listrado (corredor, quartos): listras verticais creme e verde-oliva desbotado, a barra de madeira
 * escura embaixo (`band` em metros, a mesma linha da grade), emendas descolando a cada 0,53 m, mancha de mão perto das
 * portas. `width` e `height` em metros (a textura cobre a parede inteira).
 */
export function drawWallpaper(seed: number, width: number, height: number, band: number): Draw {
  return (g, w, h) => {
    const r = mulberry(seed);
    const py = (m: number) => h - (m / height) * h;
    const px = (m: number) => (m / width) * w;
    const split = py(band);
    g.fillStyle = "#9c9478";
    g.fillRect(0, 0, w, split);
    const stripe = Math.max(1.5, px(0.06));
    for (let x = 0; x < w; x += stripe * 2) {
      g.fillStyle = "rgba(78,84,60,.42)";
      g.fillRect(x, 0, stripe * 0.7, split);
    }
    g.save();
    g.beginPath();
    g.rect(0, 0, w, split);
    g.clip();
    blotches(g, w, h, r, 6, [70, 60, 40], 1.5, 0.34);
    blotches(g, w, h, r, 20, [214, 204, 170], 2.6, 0.1);
    // emendas: a borda levanta e escurece
    for (let m = 0.53; m < width; m += 0.53) {
      const x = px(m);
      g.fillStyle = "rgba(40,34,24,.35)";
      g.fillRect(x - 0.6, 0, 1.2, split);
      if (r() < 0.45) {
        const top = r() * split * 0.4;
        g.fillStyle = "rgba(196,186,150,.55)";
        g.beginPath();
        g.moveTo(x, top);
        g.lineTo(x + px(0.04 + r() * 0.05), top + split * 0.08);
        g.lineTo(x, top + split * (0.12 + r() * 0.1));
        g.fill();
      }
    }
    // mancha d'água do teto
    const gr = g.createLinearGradient(0, 0, 0, split * 0.25);
    gr.addColorStop(0, "rgba(70,56,30,.35)");
    gr.addColorStop(1, "rgba(70,56,30,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, split * 0.25);
    g.restore();
    // a barra de madeira escura (lambri baixo)
    g.fillStyle = "#3a2618";
    g.fillRect(0, split, w, h - split);
    blotches(g, w, h, r, 8, [20, 12, 8], 1.4, 0.3);
    g.fillStyle = "#24170e";
    g.fillRect(0, split - 2, w, 3);
    for (let m = 0.6; m < width; m += 0.6) {
      g.fillStyle = "rgba(14,8,4,.6)";
      g.fillRect(px(m), split, 1, h - split);
    }
    edgeWear(g, w, h, r, [150, 120, 90], 3, 0.15);
    grain(g, w, h, r, 9);
  };
}

/** Reboco pintado do saguão (alto, frio): cal descascando, sem papel. */
export function drawPlaster(seed: number): Draw {
  return (g, w, h) => {
    const r = mulberry(seed);
    g.fillStyle = "#8d8a80";
    g.fillRect(0, 0, w, h);
    blotches(g, w, h, r, 5, [60, 58, 52], 1.4, 0.4);
    blotches(g, w, h, r, 24, [190, 186, 174], 2.8, 0.14);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(120,108,92,${0.25 + r() * 0.2})`;
      const x = r() * w;
      const y = r() * h * 0.7;
      g.beginPath();
      g.ellipse(x, y, 3 + r() * 10, 2 + r() * 6, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    const gr = g.createLinearGradient(0, h, 0, h * 0.8);
    gr.addColorStop(0, "rgba(30,28,24,.6)");
    gr.addColorStop(1, "rgba(30,28,24,0)");
    g.fillStyle = gr;
    g.fillRect(0, h * 0.8, w, h * 0.2);
    grain(g, w, h, r, 10);
  };
}

/** Forro de gesso velho com a sombra de uma infiltração. */
export const drawCeilingOld: Draw = (g, w, h) => {
  const r = mulberry(7700);
  g.fillStyle = "#a29d90";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 4, [92, 80, 60], 1.3, 0.3);
  blotches(g, w, h, r, 16, [200, 196, 184], 2.6, 0.12);
  grain(g, w, h, r, 8);
};

/** Madeira escura das portas e batentes (folha lisa com almofadas). */
export const drawDoorWood: Draw = (g, w, h) => {
  const r = mulberry(7800);
  g.fillStyle = "#4b2e1c";
  g.fillRect(0, 0, w, h);
  for (let k = 0; k < 30; k++) {
    g.strokeStyle = `rgba(24,12,6,${0.08 + r() * 0.12})`;
    g.lineWidth = 0.8;
    const x = r() * w;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + (r() - 0.5) * 8, h * 0.3, x + (r() - 0.5) * 8, h * 0.7, x + (r() - 0.5) * 6, h);
    g.stroke();
  }
  g.strokeStyle = "rgba(14,8,4,.55)";
  g.lineWidth = 2;
  g.strokeRect(w * 0.14, h * 0.08, w * 0.72, h * 0.36);
  g.strokeRect(w * 0.14, h * 0.54, w * 0.72, h * 0.38);
  edgeWear(g, w, h, r, [140, 100, 70], 3, 0.25);
  grain(g, w, h, r, 8);
};
