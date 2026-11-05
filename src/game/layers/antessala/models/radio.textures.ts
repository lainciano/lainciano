import { blotches, edgeWear, grain, mulberry, type Draw } from "../../../render/paint";
import type { Cell } from "./assemble";

/**
 * Atlas do rádio de bolso (B12), 128 px: em cima o painel da frente (128 × 64, esticado em 100 × 60 mm: o desenho é em
 * milímetros, de cima para baixo como o aparelho deitado de frente para quem se senta), embaixo a baquelite do corpo e o
 * metal (antena, dobradiça, rodinhas). Sem marca nem letra de verdade: só os números da escala, em traço próprio.
 */
export const RADIO_CELLS: Record<"face" | "body" | "metal", Cell> = {
  face: { u0: 0.004, v0: 0.504, u1: 0.996, v1: 0.996 },
  body: { u0: 0.004, v0: 0.004, u1: 0.496, v1: 0.496 },
  metal: { u0: 0.504, v0: 0.004, u1: 0.996, v1: 0.496 },
};

/** O painel da frente em milímetros (a textura o estica). */
export const RADIO_FACE = { w: 100, h: 60 } as const;
/** Janela da escala e grade do alto-falante, em milímetros do painel (o teste confere que cabem). */
export const RADIO_DIAL = { x0: 8, x1: 92, y0: 5, y1: 20 } as const;
export const RADIO_GRILLE = { x0: 8, x1: 66, y0: 27, y1: 55 } as const;

export const drawRadioAtlas: Draw = (g, w) => {
  const r = mulberry(8101);
  const half = w / 2;
  // ---- painel da frente (cima do canvas): o canvas tem v para cima, mas o painel foi desenhado de cima para baixo (a escala longe)
  g.save();
  g.beginPath();
  g.rect(0, 0, w, half);
  g.clip();
  // o topo do canvas é o alto do aparelho (o lado da antena, −z), então o desenho em mm segue de cima para baixo sem virar
  g.scale(w / RADIO_FACE.w, half / RADIO_FACE.h);
  g.fillStyle = "#a99468";
  g.fillRect(0, 0, RADIO_FACE.w, RADIO_FACE.h);
  blotches(g, RADIO_FACE.w, RADIO_FACE.h, r, 4, [70, 54, 30], 1.6, 0.35);
  // janela da escala: vidro amarelado com a régua de frequências
  g.fillStyle = "#d2c49a";
  g.fillRect(RADIO_DIAL.x0, RADIO_DIAL.y0, RADIO_DIAL.x1 - RADIO_DIAL.x0, RADIO_DIAL.y1 - RADIO_DIAL.y0);
  g.strokeStyle = "#2a1e12";
  g.lineWidth = 0.8;
  g.strokeRect(RADIO_DIAL.x0, RADIO_DIAL.y0, RADIO_DIAL.x1 - RADIO_DIAL.x0, RADIO_DIAL.y1 - RADIO_DIAL.y0);
  for (let i = 0; i <= 24; i++) {
    const x = RADIO_DIAL.x0 + 3 + (i / 24) * (RADIO_DIAL.x1 - RADIO_DIAL.x0 - 6);
    g.strokeStyle = "#2a1e12";
    g.lineWidth = i % 4 === 0 ? 0.7 : 0.35;
    g.beginPath();
    g.moveTo(x, RADIO_DIAL.y1 - 1.5);
    g.lineTo(x, RADIO_DIAL.y1 - (i % 4 === 0 ? 7 : 4.5));
    g.stroke();
  }
  // os números da escala, em traços (sem fonte): cada um é uma barra e uma curva pequenas
  g.strokeStyle = "rgba(42,30,18,.85)";
  g.lineWidth = 0.55;
  for (let n = 0; n < 6; n++) {
    const x = RADIO_DIAL.x0 + 6 + n * 15.2;
    g.beginPath();
    g.moveTo(x, RADIO_DIAL.y0 + 2.2);
    g.lineTo(x + 2.2, RADIO_DIAL.y0 + 2.2);
    g.lineTo(x + 2.2, RADIO_DIAL.y0 + 5);
    g.lineTo(x, RADIO_DIAL.y0 + 5);
    g.lineTo(x, RADIO_DIAL.y0 + 2.2);
    g.stroke();
  }
  // agulha: um fio escuro parado no meio (nada de vermelho: ele é só de pista)
  g.strokeStyle = "#1a120a";
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(52, RADIO_DIAL.y0 + 0.6);
  g.lineTo(52, RADIO_DIAL.y1 - 0.6);
  g.stroke();
  // grade do alto-falante: um tecido escuro furado em losangos
  g.fillStyle = "#2a2014";
  g.fillRect(RADIO_GRILLE.x0, RADIO_GRILLE.y0, RADIO_GRILLE.x1 - RADIO_GRILLE.x0, RADIO_GRILLE.y1 - RADIO_GRILLE.y0);
  g.fillStyle = "#6c5a3a";
  for (let y = RADIO_GRILLE.y0 + 2; y < RADIO_GRILLE.y1 - 1; y += 3.6) {
    for (let x = RADIO_GRILLE.x0 + 2 + ((Math.round(y / 3.6) % 2) * 1.8); x < RADIO_GRILLE.x1 - 1; x += 3.6) {
      g.beginPath();
      g.arc(x, y, 0.8, 0, Math.PI * 2);
      g.fill();
    }
  }
  // fresta do mostrador de volume à direita e dois parafusos
  g.fillStyle = "#2a2014";
  g.fillRect(74, 28, 18, 3);
  g.fillStyle = "#6a5a3c";
  for (const [x, y] of [[96, 6], [96, 54], [4, 54]] as const) {
    g.beginPath();
    g.arc(x, y, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  // gasto: o painel fica mais claro onde o polegar passa, e riscos
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = `rgba(236,220,176,${0.1 + r() * 0.2})`;
    g.lineWidth = 0.3;
    const x = r() * RADIO_FACE.w;
    const y = r() * RADIO_FACE.h;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 14, y + (r() - 0.5) * 5);
    g.stroke();
  }
  g.restore();
  // ---- corpo: baquelite marrom-escura gasta nas arestas
  g.save();
  g.translate(0, half);
  g.beginPath();
  g.rect(0, 0, half, half);
  g.clip();
  g.fillStyle = "#3a281a";
  g.fillRect(0, 0, half, half);
  blotches(g, half, half, r, 4, [92, 66, 40], 1.6, 0.3);
  for (let i = 0; i < 12; i++) {
    g.strokeStyle = `rgba(150,112,72,${0.08 + r() * 0.16})`;
    g.lineWidth = 0.5;
    const x = r() * half;
    const y = r() * half;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 16, y + (r() - 0.5) * 6);
    g.stroke();
  }
  edgeWear(g, half, half, r, [126, 92, 58], 5, 0.4);
  g.restore();
  // ---- metal: cromado picado com a ranhura da rodinha
  g.save();
  g.translate(half, half);
  g.beginPath();
  g.rect(0, 0, half, half);
  g.clip();
  g.fillStyle = "#9a978a";
  g.fillRect(0, 0, half, half);
  for (let x = 0; x < half; x += 3) {
    g.fillStyle = x % 6 === 0 ? "rgba(40,36,28,.5)" : "rgba(236,232,216,.25)";
    g.fillRect(x, 0, 1, half);
  }
  blotches(g, half, half, r, 3, [64, 56, 42], 1.7, 0.35);
  g.restore();
  grain(g, w, w, r, 6);
};
