import { blotches, edgeWear, grain, mulberry, type Draw } from "../../../render/paint";

/**
 * Atlas do leitor de cartão (B11), 128 px, 2 × 2 de 64: o plástico grafite do corpo (riscos de uso, sujeira de dedo), a placa da
 * FRENTE (esticada em 77 × 132 mm: o desenho é em milímetros; o anel do LED, o pictograma do cartão, a seta e a fenda
 * pintada de preto), o preto liso do cabo e o metal dos parafusos.
 */
export const READER_ATLAS = { cols: 2, rows: 2 } as const;
export const READER_CELL = { plastic: 0, front: 1, black: 2, metal: 3 } as const;

/** A placa da frente em milímetros (a textura a estica). */
export const READER_PLATE = { w: 77, h: 132 } as const;
/** Onde a fenda corre na placa (mm, a partir do canto de cima à esquerda): largura, topo e fundo. */
export const READER_SLOT = { x: READER_PLATE.w / 2, w: 12, y0: 56, y1: 124 } as const;
/** Centro do LED na placa (mm) e no quadro local do leitor (m). */
export const READER_LED_PLATE = { x: READER_PLATE.w / 2, y: 14 } as const;
export const READER_LED_LOCAL = { x: 0, y: (READER_PLATE.h / 2 - READER_LED_PLATE.y) / 1000 } as const;

export const drawReaderAtlas: Draw = (g, w) => {
  const r = mulberry(6101);
  const s = w / READER_ATLAS.cols;
  const cell = (i: number, base: string, fn: () => void) => {
    g.save();
    g.translate((i % READER_ATLAS.cols) * s, Math.floor(i / READER_ATLAS.cols) * s);
    g.beginPath();
    g.rect(0, 0, s, s);
    g.clip();
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    fn();
    g.restore();
  };
  cell(READER_CELL.plastic, "#34352f", () => {
    blotches(g, s, s, r, 4, [92, 90, 78], 1.6, 0.34);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(150,146,126,${0.08 + r() * 0.16})`;
      g.lineWidth = 0.5;
      const x = r() * s;
      const y = r() * s;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 18, y + (r() - 0.5) * 6);
      g.stroke();
    }
    edgeWear(g, s, s, r, [110, 106, 92], 5, 0.4);
  });
  cell(READER_CELL.front, "#2c2d28", () => {
    g.save();
    g.scale(s / READER_PLATE.w, s / READER_PLATE.h);
    blotches(g, READER_PLATE.w, READER_PLATE.h, r, 4, [86, 84, 72], 1.6, 0.3);
    // o anel do LED (preto, com o aro mais claro) e o pictograma do cartão com a tarja
    g.fillStyle = "#0c0c0a";
    g.beginPath();
    g.arc(READER_LED_PLATE.x, READER_LED_PLATE.y, 7.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(170,166,148,.5)";
    g.lineWidth = 0.9;
    g.stroke();
    g.strokeStyle = "rgba(196,192,172,.78)";
    g.lineWidth = 1.2;
    g.strokeRect(READER_PLATE.w / 2 - 10, 29, 20, 13);
    g.fillStyle = "rgba(196,192,172,.78)";
    g.fillRect(READER_PLATE.w / 2 - 10, 32, 20, 3);
    // a seta para baixo, em direção à fenda
    g.beginPath();
    g.moveTo(READER_PLATE.w / 2 - 5, 46);
    g.lineTo(READER_PLATE.w / 2 + 5, 46);
    g.lineTo(READER_PLATE.w / 2, 53);
    g.closePath();
    g.fill();
    // a fenda: preto fundo com um fio de luz no lado de baixo
    const { x, w: sw, y0, y1 } = READER_SLOT;
    g.fillStyle = "#050504";
    g.fillRect(x - sw / 2, y0, sw, y1 - y0);
    g.fillStyle = "rgba(120,116,100,.4)";
    g.fillRect(x - sw / 2, y1 - 0.8, sw, 0.8);
    // sujeira de dedo em volta do anel e uso na ponta de baixo da placa
    g.fillStyle = "rgba(150,140,110,.14)";
    g.beginPath();
    g.ellipse(READER_PLATE.w / 2 + 6, 110, 10, 14, 0.4, 0, Math.PI * 2);
    g.fill();
    g.restore();
  });
  cell(READER_CELL.black, "#0d0c0a", () => {
    for (let i = 0; i < 40; i++) {
      g.fillStyle = "rgba(100,92,76,.2)";
      g.fillRect(r() * s, r() * s, 1 + r() * 3, 1);
    }
  });
  cell(READER_CELL.metal, "#8c897a", () => {
    for (let y = 0; y < s; y++) {
      g.fillStyle = r() < 0.5 ? "rgba(244,240,222,.2)" : "rgba(40,36,28,.2)";
      g.fillRect(0, y, s, 1);
    }
    blotches(g, s, s, r, 3, [110, 70, 36], 1.4, 0.36);
  });
  grain(g, w, w, r, 6);
};
