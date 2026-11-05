import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import type { Cell } from "./assemble";

/**
 * Atlas dos All Star (B12), 256 px: a lona preta do cabedal (com a biqueira de borracha, as ilhoses e o cruzado dos
 * cadarços pintados), a lona do cano com o remendo redondo da estrela, a lateral de borracha da sola (faixa e listra), o
 * desenho da sola de baixo e o cadarço/lingueta. Sem marca nem letra: só a estrela, que é um desenho.
 *
 * O cabedal: u corre do calcanhar para a ponta (a ponta no fim), v dá a volta (0 lateral, .5 em cima, 1 medial).
 */
export const SNEAKER_CELLS: Record<"upper" | "ankle" | "side" | "tread" | "lace" | "tongue", Cell> = {
  upper: { u0: 0.004, u1: 0.996, v0: 0.504, v1: 0.996 },
  ankle: { u0: 0.004, u1: 0.496, v0: 0.254, v1: 0.496 },
  side: { u0: 0.504, u1: 0.996, v0: 0.254, v1: 0.496 },
  tread: { u0: 0.004, u1: 0.496, v0: 0.004, v1: 0.246 },
  lace: { u0: 0.504, u1: 0.996, v0: 0.13, v1: 0.246 },
  tongue: { u0: 0.504, u1: 0.996, v0: 0.004, v1: 0.12 },
};

const CANVAS = "#17161a";
const RUBBER = "#cfc4a0";
const LACE = "#d6cba6";

/** Estrela de cinco pontas (um desenho: não é letra nem marca). */
function star(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, fill: string) {
  g.fillStyle = fill;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? R * 0.42 : R;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
}

export const drawSneakerAtlas: Draw = (g, w) => {
  const r = mulberry(8701);
  const half = w / 2;
  const qtr = w / 4;
  // ---- cabedal (cima, 256 × 128): lona preta, biqueira clara na ponta (u alto), ilhoses e cadarço em cruz no peito do pé
  g.save();
  g.beginPath();
  g.rect(0, 0, w, half);
  g.clip();
  g.fillStyle = CANVAS;
  g.fillRect(0, 0, w, half);
  // a trama da lona: fios cruzados
  for (let y = 0; y < half; y += 2) {
    g.fillStyle = y % 4 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.18)";
    g.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 2) {
    g.fillStyle = x % 4 ? "rgba(255,255,255,.025)" : "rgba(0,0,0,.12)";
    g.fillRect(x, 0, 1, half);
  }
  blotches(g, w, half, r, 8, [64, 56, 44], 1.7, 0.4);
  // sujeira de rua nos lados, perto do chão (v perto de 0 e de 1 => as pontas do canvas verticalmente: o chão do cabedal)
  g.fillStyle = "rgba(120,100,70,.28)";
  g.fillRect(0, 0, w, 8);
  g.fillRect(0, half - 8, w, 8);
  // a biqueira de borracha: a ponta (u de .8 a 1), arredondada, cobrindo a volta toda
  const toe = w * 0.8;
  g.fillStyle = RUBBER;
  g.beginPath();
  g.moveTo(toe, 0);
  g.quadraticCurveTo(toe - 14, half / 2, toe, half);
  g.lineTo(w, half);
  g.lineTo(w, 0);
  g.closePath();
  g.fill();
  g.strokeStyle = "rgba(70,56,36,.6)";
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(toe, 0);
  g.quadraticCurveTo(toe - 14, half / 2, toe, half);
  g.stroke();
  // ilhoses e cadarço cruzado: duas fileiras (v ≈ .34 e .66) de 6, do peito (u .46) até a ponta da lingueta (u .8)
  const rows = [half * 0.36, half * 0.64];
  const us: number[] = [];
  for (let i = 0; i < 6; i++) us.push(w * 0.45 + i * w * 0.058);
  for (let i = 0; i < us.length - 1; i++) {
    for (const flip of [false, true]) {
      g.strokeStyle = LACE;
      g.lineWidth = 3.1;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(us[i], rows[flip ? 1 : 0]);
      g.lineTo(us[i + 1], rows[flip ? 0 : 1]);
      g.stroke();
      g.strokeStyle = "rgba(60,48,30,.6)";
      g.lineWidth = 0.7;
      g.stroke();
    }
  }
  for (const y of rows) {
    for (const x of us) {
      g.fillStyle = "#8a867a";
      g.beginPath();
      g.arc(x, y, 2.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#0a0908";
      g.beginPath();
      g.arc(x, y, 1.1, 0, Math.PI * 2);
      g.fill();
    }
  }
  // costura de volta da biqueira e arranhões
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(200,188,160,${0.06 + r() * 0.12})`;
    g.lineWidth = 0.6;
    const x = r() * w;
    const y = r() * half;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 18, y + (r() - 0.5) * 10);
    g.stroke();
  }
  g.restore();

  const cell = (cx: number, cy: number, cw: number, ch: number, fn: () => void) => {
    g.save();
    g.translate(cx, cy);
    g.beginPath();
    g.rect(0, 0, cw, ch);
    g.clip();
    fn();
    g.restore();
  };
  // ---- cano (lona + remendo redondo com a estrela do lado de dentro, v ≈ .5 na UV do tubo = o meio da célula)
  cell(0, half, half, qtr, () => {
    g.fillStyle = CANVAS;
    g.fillRect(0, 0, half, qtr);
    blotches(g, half, qtr, r, 5, [64, 56, 44], 1.7, 0.4);
    for (let y = 0; y < qtr; y += 2) {
      g.fillStyle = y % 4 ? "rgba(255,255,255,.03)" : "rgba(0,0,0,.18)";
      g.fillRect(0, y, half, 1);
    }
    // o remendo: no tubo o u é a volta (0 é a frente, .25 o lado medial do pé direito)
    const px = half * 0.25;
    g.fillStyle = RUBBER;
    g.beginPath();
    g.arc(px, qtr * 0.5, qtr * 0.34, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(70,56,36,.7)";
    g.lineWidth = 1;
    g.stroke();
    star(g, px, qtr * 0.5, qtr * 0.24, "#17161a");
    // a borda de cima do cano (a boca): fita clara e costura
    g.fillStyle = "#1e1d20";
    g.fillRect(0, qtr - 4, half, 4);
  });
  // ---- lateral da sola: borracha creme amarelada com a listra do meio escura e a sujeira de rua
  cell(half, half, half, qtr, () => {
    g.fillStyle = RUBBER;
    g.fillRect(0, 0, half, qtr);
    blotches(g, half, qtr, r, 6, [112, 92, 56], 1.5, 0.42);
    g.fillStyle = "#1c1a1a";
    g.fillRect(0, qtr * 0.46, half, qtr * 0.1);
    g.fillStyle = "rgba(90,70,40,.5)";
    g.fillRect(0, qtr * 0.78, half, qtr * 0.22);
    for (let i = 0; i < 20; i++) {
      g.fillStyle = `rgba(60,44,24,${0.15 + r() * 0.2})`;
      jagged(g, r() * half, qtr * 0.7 + r() * qtr * 0.3, 1 + r() * 2, r, 6);
      g.fill();
    }
  });
  // ---- sola de baixo: borracha escura com o desenho em losangos e o arco liso no meio
  cell(0, half + qtr, half, qtr, () => {
    g.fillStyle = "#cdbf94";
    g.fillRect(0, 0, half, qtr);
    g.fillStyle = "#6c5a38";
    for (let y = 2; y < qtr; y += 6) {
      for (let x = 2 + ((y / 6) % 2) * 3; x < half; x += 6) {
        g.beginPath();
        g.moveTo(x, y - 2.2);
        g.lineTo(x + 2.2, y);
        g.lineTo(x, y + 2.2);
        g.lineTo(x - 2.2, y);
        g.closePath();
        g.fill();
      }
    }
    g.fillStyle = "rgba(205,191,148,.9)";
    g.fillRect(half * 0.33, 0, half * 0.14, qtr);
    blotches(g, half, qtr, r, 4, [70, 54, 30], 1.6, 0.5);
  });
  // ---- cadarço e lingueta: cadarço creme trançado; a lingueta é a lona preta
  cell(half, half + qtr, half, qtr, () => {
    g.fillStyle = LACE;
    g.fillRect(0, 0, half, qtr * 0.5);
    for (let x = 0; x < half; x += 3) {
      g.fillStyle = x % 6 ? "rgba(255,250,230,.35)" : "rgba(110,94,60,.4)";
      g.fillRect(x, 0, 1, qtr * 0.5);
    }
    g.fillStyle = "rgba(90,74,44,.4)";
    g.fillRect(0, 0, half, 1);
    g.fillRect(0, qtr * 0.5 - 1, half, 1);
    g.fillStyle = CANVAS;
    g.fillRect(0, qtr * 0.5, half, qtr * 0.5);
    for (let y = qtr * 0.5; y < qtr; y += 2) {
      g.fillStyle = "rgba(255,255,255,.04)";
      g.fillRect(0, y, half, 1);
    }
  });
  edgeWear(g, w, w, r, [90, 80, 60], 2, 0.2);
  grain(g, w, w, r, 7);
};
