import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import { handwrite, type Pen } from "../../../render/handwrite";

/**
 * Texturas só do livro de visitas (B10).
 *
 * - O ESPELHO das duas páginas (256 px): papel creme de livro-caixa com pauta, cabeçalho e as linhas escritas à mão (o
 *   `handwrite` de `render/handwrite.ts`, o mesmo do leitor). O conteúdo é um parâmetro: o livro muda de visita para
 *   visita (B19/B20) e quem troca o redesenha UMA vez com `repaintTexture`. A faixa de baixo (`EDGE`) é o corte das
 *   folhas (linhas finas de papel empilhado) e fica fora do desenho do espelho: o `v` das bordas aponta para ela.
 * - A capa (128 px): tecido verde-musgo escuro do prédio, desgaste nas quinas.
 * As unidades do desenho são milímetros: o espelho tem 370 × 260 mm.
 */

/** Fração de baixo da textura reservada ao corte das folhas. */
export const EDGE = 0.07;
/** Medidas do espelho (mm): duas páginas de 185 × 260. */
export const SPREAD = { w: 370, h: 260, rows: 8, top: 52, pitch: 25 } as const;

/** A serifa do site (a variável do next/font), ou uma serifa do sistema. */
function serifFamily(): string {
  const fallback = "Georgia, 'Times New Roman', serif";
  if (typeof document === "undefined") return fallback;
  const site = getComputedStyle(document.documentElement).getPropertyValue("--font-instrument-serif").trim();
  return site ? `${site}, ${fallback}` : fallback;
}

const INKS = ["#1d2b4f", "#241d18", "#2a2418", "#1b3340"] as const;

/** Uma linha do livro: o nome, a hora (ou o quarto) e, se houver, o retrato desenhado (vai na coluna da direita). */
export type GuestRow = { name: string; time: string; face?: CanvasImageSource | null; ink?: string };

/** O espelho: `rows` na ordem (as 8 primeiras na página da esquerda, as 8 seguintes na da direita). */
export function drawGuestbookSpread(head: GuestRow, rows: readonly GuestRow[]): Draw {
  return (g, w, h) => {
    const r = mulberry(5301);
    const textH = Math.round(h * (1 - EDGE));
    // papel
    g.fillStyle = "#c4b68f";
    g.fillRect(0, 0, w, h);
    blotches(g, w, textH, r, 6, [140, 112, 70], 1.5, 0.26);
    blotches(g, w, textH, r, 18, [226, 214, 178], 2.4, 0.16);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(255,250,230,.22)" : "rgba(92,72,40,.16)";
      g.fillRect(r() * w, r() * textH, 1 + r() * 3, 1);
    }
    g.save();
    g.beginPath();
    g.rect(0, 0, w, textH);
    g.clip();
    g.scale(w / SPREAD.w, textH / SPREAD.h);
    const pen: Pen = { family: serifFamily(), size: 8.4, ink: INKS[0], r };
    const page = SPREAD.w / 2;
    // pauta e colunas de cada página
    for (let p = 0; p < 2; p++) {
      const x0 = p * page;
      g.strokeStyle = "rgba(70,84,118,.5)";
      g.lineWidth = 0.55;
      for (let k = 0; k <= SPREAD.rows; k++) {
        const y = SPREAD.top + k * SPREAD.pitch;
        g.beginPath();
        g.moveTo(x0 + 14 + (r() - 0.5) * 1.2, y + (r() - 0.5) * 0.8);
        g.lineTo(x0 + page - 12, y + (r() - 0.5) * 0.8);
        g.stroke();
      }
      g.strokeStyle = "rgba(150,52,40,.38)";
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x0 + page * 0.62, 20);
      g.lineTo(x0 + page * 0.62, SPREAD.top + SPREAD.rows * SPREAD.pitch);
      g.stroke();
      // cabeçalho da página
      const hp: Pen = { ...pen, size: 8.4, ink: "#2a1f18" };
      handwrite(g, head.name, x0 + 24, SPREAD.top - 7, hp, { slope: 0 });
      handwrite(g, head.time, x0 + page * 0.62 + 7, SPREAD.top - 7, hp, { slope: 0 });
    }
    // as linhas, cada uma de uma mão
    rows.slice(0, SPREAD.rows * 2).forEach((row, n) => {
      const p = Math.floor(n / SPREAD.rows);
      const k = n % SPREAD.rows;
      const x0 = p * page;
      const y = SPREAD.top + (k + 1) * SPREAD.pitch - 7;
      const hand: Pen = { ...pen, size: 7.2 + r() * 2, ink: row.ink ?? INKS[(n * 5 + 1) % INKS.length] };
      handwrite(g, row.name, x0 + 22, y, hand, { slope: (r() - 0.5) * 0.016 });
      handwrite(g, row.time, x0 + page * 0.62 + 8, y, hand, { slope: (r() - 0.5) * 0.016 });
      if (row.face) {
        // o retrato da pessoa, a lápis, no canto da linha (o desenho dela, multiplicado no papel)
        const fh = SPREAD.pitch * 0.92;
        const fw = fh * 0.8;
        const fx = x0 + page * 0.62 + 24;
        g.save();
        g.globalCompositeOperation = "multiply";
        g.globalAlpha = 0.9;
        g.drawImage(row.face, fx, y - fh + 4, fw, fh);
        g.restore();
      }
    });
    g.restore();
    // calha (sombra funda no meio) e bordas: o papel escurece onde dobra e onde é pego
    const gutter = g.createLinearGradient(w * 0.42, 0, w * 0.58, 0);
    gutter.addColorStop(0, "rgba(40,28,14,0)");
    gutter.addColorStop(0.5, "rgba(40,28,14,.5)");
    gutter.addColorStop(1, "rgba(40,28,14,0)");
    g.fillStyle = gutter;
    g.fillRect(w * 0.42, 0, w * 0.16, textH);
    // manchas de dedo e de umidade nas bordas externas
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(110,80,40,${0.07 + r() * 0.08})`;
      jagged(g, r() < 0.5 ? r() * w * 0.12 : w - r() * w * 0.12, r() * textH, 5 + r() * 9, r, 9, 1.2, 1);
      g.fill();
    }
    // corte das folhas: pilha de papel de lado, linhas finas claras e escuras
    const ey = textH;
    g.fillStyle = "#b9ab85";
    g.fillRect(0, ey, w, h - ey);
    for (let y = ey; y < h; y += 2) {
      g.fillStyle = r() < 0.5 ? `rgba(244,236,208,${0.35 + r() * 0.3})` : `rgba(88,68,38,${0.18 + r() * 0.2})`;
      g.fillRect(0, y, w, 1);
    }
    grain(g, w, h, r, 8);
    edgeWear(g, w, textH, r, [110, 88, 52], 7, 0.5);
  };
}

/** Tecido da capa: trama fina verde-musgo, riscos, quinas gastas e uma mancha de umidade. */
export const drawGuestbookCover: Draw = (g, w, h) => {
  const r = mulberry(5311);
  g.fillStyle = "#34483a";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 4, [14, 22, 16], 1.5, 0.4);
  blotches(g, w, h, r, 12, [88, 104, 80], 2.4, 0.16);
  for (let y = 0; y < h; y += 2) {
    g.fillStyle = `rgba(150,166,140,${0.05 + r() * 0.05})`;
    g.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 2) {
    g.fillStyle = `rgba(8,14,10,${0.08 + r() * 0.08})`;
    g.fillRect(x, 0, 1, h);
  }
  for (let i = 0; i < 10; i++) {
    g.strokeStyle = `rgba(150,160,138,${0.12 + r() * 0.2})`;
    g.lineWidth = 0.7;
    const x = r() * w;
    const y = r() * h;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 6 + r() * 16, y + (r() - 0.5) * 6);
    g.stroke();
  }
  edgeWear(g, w, h, r, [112, 104, 74], 12, 0.7);
  grain(g, w, h, r, 9);
};
