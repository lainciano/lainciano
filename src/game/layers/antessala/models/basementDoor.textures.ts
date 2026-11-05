import { grain, mulberry, type Draw } from "../../../render/paint";
import { drawDarkWood, paintSigil } from "../textures";
import { BASEMENT_LEAF, LEAF_PLAN } from "./walls";

/**
 * Painel de cima da folha do Porão que leva o sigilo do FANTASMA riscado (B11): a mesma madeira escura envernizada e craquelada
 * do resto da porta (`drawDarkWood`) e, por cima, o sigilo pequeno (7,5 cm), riscado com prego: um sulco escuro e o fio de madeira
 * clara que o prego levantou ao lado. A textura (256 px) estica na almofada de 19,9 × 38 cm,
 * então o desenho compensa a escala torta (1 286 px/m em x, 674 px/m em y) para o sigilo sair quadrado.
 */
const FIELD_W = (BASEMENT_LEAF.w - 2 * LEAF_PLAN.stile - LEAF_PLAN.mullion) / 2 - 2 * LEAF_PLAN.panelMargin;
const FIELD_H = BASEMENT_LEAF.h - LEAF_PLAN.railTop - LEAF_PLAN.railMid[1] - 2 * LEAF_PLAN.panelMargin;
export const SIGIL_PANEL = { w: FIELD_W, h: FIELD_H, sigil: 0.075, at: { u: 0.42, v: 0.6 } } as const;

export const drawSigilPanel: Draw = (g, w, h) => {
  drawDarkWood(g, w, h);
  const r = mulberry(6201);
  const sx = w / SIGIL_PANEL.w;
  const sy = h / SIGIL_PANEL.h;
  const cx = SIGIL_PANEL.at.u * w;
  const cy = SIGIL_PANEL.at.v * h;
  g.save();
  g.translate(cx, cy);
  g.scale(1, sy / sx);
  // lascas de madeira clara em volta, o que o prego levantou
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = `rgba(190,150,100,${0.1 + r() * 0.2})`;
    g.lineWidth = 0.6;
    const a = r() * Math.PI * 2;
    const rr = SIGIL_PANEL.sigil * sx * (0.45 + r() * 0.4);
    g.beginPath();
    g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    g.lineTo(Math.cos(a) * (rr + 2 + r() * 3), Math.sin(a) * (rr + 2 + r() * 3));
    g.stroke();
  }
  // o fio claro (deslocado) e depois o sulco escuro por cima
  paintSigil(g, "fantasma", 0.9, 1.1, SIGIL_PANEL.sigil * sx, "rgba(222,184,132,.78)", { seed: 6211, line: 1.1 });
  paintSigil(g, "fantasma", 0, 0, SIGIL_PANEL.sigil * sx, "rgba(8,4,1,.92)", { seed: 6211, line: 1.1 });
  g.restore();
  grain(g, w, h, r, 5);
};
