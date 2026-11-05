import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";

/**
 * Atlas da caneca (B10), 128 px, 2 × 2 de 64: o esmalte de fora (âmbar queimado, com escorrido e lascas), o de dentro
 * (creme, com o anel de café), a borda (esmalte gasto que deixa ver o barro) e o barro cru do pé.
 */
export const MUG_ATLAS = { cols: 2, rows: 2 } as const;
export const MUG_CELL = { outer: 0, inner: 1, rim: 2, clay: 3 } as const;

export const drawMugAtlas: Draw = (g, w) => {
  const r = mulberry(5401);
  const s = w / MUG_ATLAS.cols;
  const cell = (i: number, fn: (x0: number, y0: number) => void) => {
    const x0 = (i % MUG_ATLAS.cols) * s;
    const y0 = Math.floor(i / MUG_ATLAS.cols) * s;
    g.save();
    g.beginPath();
    g.rect(x0, y0, s, s);
    g.clip();
    fn(x0, y0);
    g.restore();
  };
  // fora: v cresce para cima (a base em baixo da célula, a borda em cima); escorrido do esmalte desce da borda
  cell(MUG_CELL.outer, (x0, y0) => {
    g.fillStyle = "#a8602a";
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 5, [92, 44, 16], 1.5, 0.4);
    blotches(g, s, s, r, 14, [220, 150, 84], 2.4, 0.2);
    // escorrido: o esmalte mais escuro escorre da borda para baixo
    for (let i = 0; i < 7; i++) {
      const x = r() * s;
      const len = s * (0.18 + r() * 0.3);
      g.fillStyle = `rgba(70,32,12,${0.35 + r() * 0.25})`;
      g.fillRect(x, 0, 2 + r() * 3, len);
      g.beginPath();
      g.arc(x + 1.5, len, 2.2, 0, Math.PI * 2);
      g.fill();
    }
    // pés de pintura: o esmalte para antes do pé (faixa crua em baixo)
    g.fillStyle = "rgba(150,96,56,.75)";
    g.fillRect(0, s * 0.9, s, s * 0.1);
    // lascas que mostram o barro
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `rgba(206,170,128,${0.55 + r() * 0.3})`;
      jagged(g, r() * s, r() * s, 1 + r() * 2.2, r, 7);
      g.fill();
    }
    // arranhões do uso
    for (let i = 0; i < 12; i++) {
      g.strokeStyle = `rgba(236,196,146,${0.12 + r() * 0.2})`;
      g.lineWidth = 0.6;
      const x = r() * s;
      const y = r() * s;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 5 + r() * 12, y + (r() - 0.5) * 4);
      g.stroke();
    }
    g.restore();
  });
  // dentro: creme craquelado; o café deixa um anel marrom um pouco abaixo da borda (v ~ 0,7: a altura do nível)
  cell(MUG_CELL.inner, (x0, y0) => {
    g.fillStyle = "#cdbf9a";
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 4, [120, 90, 50], 1.5, 0.3);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = `rgba(110,84,50,${0.1 + r() * 0.14})`;
      g.lineWidth = 0.5;
      const x = r() * s;
      const y = r() * s;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 8, y + (r() - 0.5) * 8);
      g.stroke();
    }
    // o perfil de dentro desce da borda (v = 0, embaixo da célula) ao fundo (v = 1, em cima): o anel de maré do café fica
    // logo abaixo da borda e o fundo escurece
    const ring = g.createLinearGradient(0, s * 0.97, 0, s * 0.8);
    ring.addColorStop(0, "rgba(72,42,18,0)");
    ring.addColorStop(0.45, "rgba(72,42,18,.5)");
    ring.addColorStop(1, "rgba(72,42,18,0)");
    g.fillStyle = ring;
    g.fillRect(0, s * 0.8, s, s * 0.17);
    g.fillStyle = "rgba(64,38,16,.5)";
    g.fillRect(0, 0, s, s * 0.5);
    g.restore();
  });
  // borda: esmalte gasto
  cell(MUG_CELL.rim, (x0, y0) => {
    g.fillStyle = "#b99a72";
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 4, [100, 70, 40], 1.4, 0.4);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `rgba(222,196,156,${0.5 + r() * 0.3})`;
      jagged(g, r() * s, r() * s, 2 + r() * 3, r, 7, 1.8, 0.8);
      g.fill();
    }
    g.restore();
  });
  // barro cru
  cell(MUG_CELL.clay, (x0, y0) => {
    g.fillStyle = "#a78560";
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 4, [84, 58, 34], 1.5, 0.4);
    g.restore();
  });
  edgeWear(g, w, w, r, [150, 112, 70], 3, 0.2);
  grain(g, w, w, r, 9);
};
