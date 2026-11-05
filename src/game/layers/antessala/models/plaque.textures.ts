import { blotches, edgeWear, grain, mulberry, type Draw } from "../../../render/paint";
import { PLAQUE_TEXT } from "../texts";
import { PLAQUE } from "./walls";

/**
 * Chapa de latão da placa "lainciano · camada 01" (B11), 256 px esticados em 40 × 12,5 cm: o desenho é em MILÍMETROS
 * (a textura é torta, 0,64 px/mm em x e 2 px/mm em y). Latão escovado e escurecido, filete gravado em volta com furos
 * de parafuso nos cantos, o nome grande e "camada 01" espaçado, gravados em serifa e separados por um filete com o ponto médio, e uma
 * mancha de dedo. Um trecho liso (`PLAQUE_PLAIN`, no alto, entre o filete e a frase) serve de pele para os parafusos.
 */
export const PLAQUE_PLAIN = { u0: 0.47, u1: 0.53, v0: 0.86, v1: 0.9 } as const;

const MM_W = PLAQUE.w * 1000;
const MM_H = PLAQUE.h * 1000;

export const drawPlaque: Draw = (g, w, h) => {
  const r = mulberry(6001);
  g.fillStyle = "#a88236";
  g.fillRect(0, 0, w, h);
  g.save();
  g.scale(w / MM_W, h / MM_H);
  // escovado: riscos horizontais finos
  for (let y = 0; y < MM_H; y += 0.5) {
    g.fillStyle = r() < 0.5 ? `rgba(246,222,150,${0.04 + r() * 0.1})` : `rgba(56,38,10,${0.05 + r() * 0.1})`;
    g.fillRect(0, y, MM_W, 0.5);
  }
  g.restore();
  blotches(g, w, h, r, 6, [48, 74, 56], 1.7, 0.3);
  blotches(g, w, h, r, 9, [70, 48, 16], 1.5, 0.3);
  g.save();
  g.scale(w / MM_W, h / MM_H);
  // filete gravado (um fio escuro e um claro ao lado) e os furos de parafuso
  g.strokeStyle = "rgba(34,22,6,.85)";
  g.lineWidth = 1.2;
  g.strokeRect(6, 6, MM_W - 12, MM_H - 12);
  g.strokeStyle = "rgba(255,232,160,.32)";
  g.lineWidth = 0.6;
  g.strokeRect(7.2, 7.2, MM_W - 14.4, MM_H - 14.4);
  g.fillStyle = "rgba(30,20,6,.9)";
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    g.beginPath();
    g.arc(MM_W / 2 + sx * 180, MM_H / 2 + sy * 45, 4.4, 0, Math.PI * 2);
    g.fill();
  }
  // as duas linhas gravadas: o claro da borda do sulco embaixo e a tinta escura no sulco
  const engrave = (text: string, x: number, y: number, font: string, spacing = 0) => {
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (spacing) {
      (g as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
    }
    g.fillStyle = "rgba(255,238,170,.5)";
    g.fillText(text, x + 0.7, y + 0.9);
    g.fillStyle = "rgba(18,10,2,.97)";
    g.fillText(text, x, y);
    (g as unknown as { letterSpacing: string }).letterSpacing = "0px";
  };
  // a frase da bíblia em duas linhas (a textura só tem 0,64 px/mm em x: uma linha de 21 letras não se leria): o nome grande, um
  // filete com o ponto médio (o "·" da frase), e "camada 01" espaçado embaixo
  const [name, layer] = PLAQUE_TEXT.split(" · ");
  g.font = `bold 56px "DejaVu Serif", Georgia, "Times New Roman", serif`;
  const fit = Math.min(1, 320 / g.measureText(name).width);
  g.save();
  g.translate(MM_W / 2, 46);
  g.scale(fit, fit);
  engrave(name, 0, 0, `bold 56px "DejaVu Serif", Georgia, "Times New Roman", serif`, 1);
  g.restore();
  g.strokeStyle = "rgba(24,14,2,.85)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(MM_W / 2 - 60, 76);
  g.lineTo(MM_W / 2 - 5, 76);
  g.moveTo(MM_W / 2 + 5, 76);
  g.lineTo(MM_W / 2 + 60, 76);
  g.stroke();
  g.fillStyle = "rgba(24,14,2,.92)";
  g.beginPath();
  g.arc(MM_W / 2, 76, 2, 0, Math.PI * 2);
  g.fill();
  engrave(layer.toUpperCase(), MM_W / 2, 98, `bold 22px "DejaVu Serif", Georgia, serif`, 6);
  // mancha de dedo no canto, um pouco mais escuro (suor e anos)
  g.fillStyle = "rgba(60,38,10,.2)";
  g.beginPath();
  g.ellipse(MM_W - 70, MM_H - 30, 18, 9, 0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // o trecho liso dos parafusos (limpo de tudo)
  const u0 = PLAQUE_PLAIN.u0 * w;
  const v0 = (1 - PLAQUE_PLAIN.v1) * h;
  g.fillStyle = "#8f6f30";
  g.fillRect(u0, v0, (PLAQUE_PLAIN.u1 - PLAQUE_PLAIN.u0) * w, (PLAQUE_PLAIN.v1 - PLAQUE_PLAIN.v0) * h);
  edgeWear(g, w, h, r, [58, 40, 12], 4, 0.45);
  grain(g, w, h, r, 8);
};
