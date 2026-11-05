import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";

/**
 * Face de cima da carta dobrada em três (B10), 128 px esticados em 210 × 99 mm (o desenho é em milímetros): papel de
 * carta amarelado, a dobra de um lado e as camadas do outro, a escrita do lado de dentro vazando em linhas fracas, uma
 * mancha de umidade e o desgaste das pontas. O conteúdo da carta (o texto da Home) é do leitor, não desta textura.
 */
export const LETTER = { w: 0.21, d: 0.099, t: 0.0013, lift: 0.001 } as const;

export const drawLetterFold: Draw = (g, w, h) => {
  const r = mulberry(5501);
  g.fillStyle = "#d3c8a6";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 5, [150, 124, 84], 1.5, 0.26);
  blotches(g, w, h, r, 14, [236, 226, 194], 2.4, 0.16);
  g.save();
  g.scale(w / 210, h / 99);
  // a escrita do lado de dentro vaza em linhas fracas
  g.strokeStyle = "rgba(96,80,56,.16)";
  g.lineWidth = 0.7;
  for (let y = 20; y < 82; y += 7.4) {
    g.beginPath();
    g.moveTo(14 + r() * 8, y + (r() - 0.5));
    g.lineTo(190 - r() * 22, y + (r() - 0.5) * 1.4);
    g.stroke();
  }
  // a dobra (borda de cima da textura, v = 1): sombra funda e fio de luz; a borda de baixo são as camadas soltas
  const fold = g.createLinearGradient(0, 0, 0, 9);
  fold.addColorStop(0, "rgba(46,32,14,.4)");
  fold.addColorStop(1, "rgba(46,32,14,0)");
  g.fillStyle = fold;
  g.fillRect(0, 0, 210, 9);
  g.fillStyle = "rgba(255,250,232,.34)";
  g.fillRect(0, 9.4, 210, 0.8);
  const free = g.createLinearGradient(0, 99, 0, 90);
  free.addColorStop(0, "rgba(46,32,14,.3)");
  free.addColorStop(1, "rgba(46,32,14,0)");
  g.fillStyle = free;
  g.fillRect(0, 90, 210, 9);
  g.fillStyle = "rgba(255,250,232,.3)";
  g.fillRect(0, 88.6, 210, 0.7);
  // mancha de umidade num canto
  g.fillStyle = "rgba(112,82,42,.16)";
  jagged(g, 168 + r() * 14, 62 + r() * 10, 17, r, 11, 1.3, 1);
  g.fill();
  g.restore();
  edgeWear(g, w, h, r, [128, 100, 62], 7, 0.5);
  grain(g, w, h, r, 8);
};
