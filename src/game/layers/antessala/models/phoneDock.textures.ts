import { blotches, edgeWear, grain, mulberry, type Draw } from "../../../render/paint";

/**
 * Atlas da base do celular (B10), 128 px, 2 × 2 de 64: o plástico amarelado do carregador (e da placa da tomada), a borracha do
 * fio e do plugue, os contatos de metal e o LED âmbar. E o mapa de emissão (128 px, do mesmo desenho): só a célula do LED brilha.
 */
export const DOCK_ATLAS = { cols: 2, rows: 2 } as const;
export const DOCK_CELL = { plastic: 0, rubber: 1, metal: 2, led: 3 } as const;

export const drawDockAtlas: Draw = (g, w) => {
  const r = mulberry(5601);
  const s = w / DOCK_ATLAS.cols;
  const cell = (i: number, base: string, fn: (x0: number, y0: number) => void) => {
    const x0 = (i % DOCK_ATLAS.cols) * s;
    const y0 = Math.floor(i / DOCK_ATLAS.cols) * s;
    g.save();
    g.beginPath();
    g.rect(x0, y0, s, s);
    g.clip();
    g.fillStyle = base;
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    fn(x0, y0);
    g.restore();
    g.restore();
  };
  cell(DOCK_CELL.plastic, "#b4a98a", () => {
    blotches(g, s, s, r, 4, [120, 104, 70], 1.5, 0.34);
    blotches(g, s, s, r, 10, [226, 216, 184], 2.4, 0.18);
    for (let i = 0; i < 160; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(96,80,50,.2)" : "rgba(240,232,204,.22)";
      g.fillRect(r() * s, r() * s, 1, 1);
    }
  });
  cell(DOCK_CELL.rubber, "#181512", () => {
    blotches(g, s, s, r, 4, [70, 60, 48], 1.6, 0.3);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = "rgba(110,96,76,.18)";
      g.fillRect(r() * s, r() * s, 1, 1);
    }
  });
  cell(DOCK_CELL.metal, "#8c8574", () => {
    for (let y = 0; y < s; y++) {
      g.fillStyle = r() < 0.5 ? "rgba(246,240,214,.18)" : "rgba(60,50,30,.18)";
      g.fillRect(0, y, s, 1);
    }
    blotches(g, s, s, r, 3, [90, 70, 36], 1.4, 0.3);
  });
  cell(DOCK_CELL.led, "#f2a548", () => {
    const glow = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.6);
    glow.addColorStop(0, "#ffd890");
    glow.addColorStop(1, "#d8791c");
    g.fillStyle = glow;
    g.fillRect(0, 0, s, s);
  });
  edgeWear(g, w, w, r, [92, 78, 54], 3, 0.25);
  grain(g, w, w, r, 7);
};

/** Mapa de emissão: preto, e a célula do LED acesa (âmbar). */
export const drawDockGlow: Draw = (g, w, h) => {
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  const s = w / DOCK_ATLAS.cols;
  g.fillStyle = "#c46a14";
  g.fillRect(s, s, s, s);
};
