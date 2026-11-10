import { grain, mulberry, type Draw } from "../../../render/paint";
import { paintSigil } from "../textures";

/**
 * Texturas da relíquia memento mori (B18). A face é um medalhão de bronze escurecido com o sigilo em relevo
 * (tinta escura, como o do mostrador); a versão trincada (saída forçada) leva uma rachadura que o atravessa.
 */
export const drawRelicFace =
  (cracked: boolean): Draw =>
  (g, w, h) => {
    const r = mulberry(cracked ? 8812 : 8811);
    const grad = g.createRadialGradient(w * 0.42, h * 0.38, w * 0.05, w / 2, h / 2, w * 0.55);
    grad.addColorStop(0, "#9a7d4a");
    grad.addColorStop(0.7, "#6b5230");
    grad.addColorStop(1, "#3b2d1a");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    grain(g, w, h, r, 0.18);
    // aro em relevo e o sigilo
    g.strokeStyle = "rgba(25,18,10,.75)";
    g.lineWidth = w * 0.035;
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.42, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = "rgba(200,170,110,.35)";
    g.lineWidth = w * 0.012;
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.455, 0, Math.PI * 2);
    g.stroke();
    paintSigil(g, "memento-mori", w / 2, h / 2, w * 0.62, "rgba(22,15,8,.95)", { seed: 7001 });
    if (cracked) {
      g.strokeStyle = "rgba(10,6,3,.95)";
      g.lineWidth = w * 0.014;
      g.beginPath();
      // rachadura em zigue-zague do alto à direita ao pé à esquerda
      const steps = 9;
      for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        g.lineTo(w * (0.74 - 0.5 * k) + (i % 2 === 0 ? -1 : 1) * w * 0.03 * r(), h * (0.08 + 0.86 * k));
      }
      g.stroke();
    }
  };

/** Bronze liso das bordas e do verso. */
export const drawRelicMetal: Draw = (g, w, h) => {
  g.fillStyle = "#5a4528";
  g.fillRect(0, 0, w, h);
  grain(g, w, h, mulberry(8813), 0.2);
};
