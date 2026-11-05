import { blotches, edgeWear, grain, mulberry, type Draw } from "../../../render/paint";

/**
 * Madeira do estar (B12), 128 px: nogueira envernizada que amarelou, com o veio ao longo de v, as manchas de copo e a
 * borda gasta. É a do sofá (pés e estrutura) e a da mesinha: mais clara que a madeira do Porão, que é a do prédio.
 */
export const drawLivingWood: Draw = (g, w, h) => {
  const r = mulberry(7801);
  g.fillStyle = "#7a4e2a";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 4, [120, 78, 40], 1.5, 0.35);
  blotches(g, w, h, r, 9, [200, 150, 96], 2.2, 0.16);
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = r() < 0.6 ? `rgba(40,20,8,${0.14 + r() * 0.26})` : `rgba(210,160,100,${0.07 + r() * 0.12})`;
    g.lineWidth = 0.5 + r() * 1.2;
    let x = r() * w;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= h; y += 6) {
      x += (r() - 0.5) * 1.2;
      g.lineTo(x + Math.sin(y * 0.05 + i) * 1.4, y);
    }
    g.stroke();
  }
  // marcas de copo (anéis claros do verniz fosco) e um risco fundo
  for (let i = 0; i < 3; i++) {
    g.strokeStyle = "rgba(220,186,140,.22)";
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(14 + r() * (w - 28), 14 + r() * (h - 28), 7 + r() * 3, 0, Math.PI * 2);
    g.stroke();
  }
  edgeWear(g, w, h, r, [150, 104, 62], 5, 0.5);
  grain(g, w, h, r, 9);
};
