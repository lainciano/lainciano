import { blotches, grain, jagged, mulberry, type Draw } from "../../../render/paint";

/**
 * Texturas só da máquina de escrever (B10; ruling: o que um modelo só usa mora ao lado dele).
 *
 * - Atlas do corpo (256 px, 2 × 2 células de 128): esmalte bronze craquelado, borracha do rolo, cromado e o escuro dos
 *   vãos. Cada pedaço do corpo lê a célula dele (ver `assemble.ts`); como a UV de cada face vai de 0 a 1 na célula, o
 *   desgaste de borda pintado em volta da célula cai nas arestas de TODA peça.
 * - Atlas das teclas (128 px, 2 × 2 de 64): o topo (disco de baquelite creme gasto), a lateral (haste escura que sobe
 *   a anel cromado) e duas sobras.
 * - A folha: papel creme com as linhas datilografadas. O texto é um parâmetro: o conteúdo da folha muda de visita para
 *   visita (B19/B20), então quem troca redesenha UMA vez com `repaintTexture` (ver `sheet.ts`).
 */

export const BODY_ATLAS = { cols: 2, rows: 2 } as const;
/** Células do atlas do corpo. */
export const BODY_CELL = { enamel: 0, rubber: 1, chrome: 2, dark: 3 } as const;
export const KEY_ATLAS = { cols: 2, rows: 2 } as const;
export const KEY_CELL = { top: 0, side: 1 } as const;

/** Moldura gasta em volta da célula: a aresta mostra o metal por baixo. */
function rim(g: CanvasRenderingContext2D, x0: number, y0: number, s: number, rgb: string, width: number, alpha: number, r: () => number) {
  for (let k = 0; k < width; k++) {
    const a = alpha * (1 - k / width) ** 2;
    g.strokeStyle = rgb.replace("A", String(a * (0.55 + r() * 0.45)));
    g.lineWidth = 1;
    g.strokeRect(x0 + k + 0.5, y0 + k + 0.5, s - 2 * k - 1, s - 2 * k - 1);
  }
}

export const drawTypewriterAtlas: Draw = (g, w, h) => {
  const r = mulberry(5201);
  const s = w / BODY_ATLAS.cols;
  const cell = (i: number, fn: (x0: number, y0: number) => void) => {
    const x0 = (i % BODY_ATLAS.cols) * s;
    const y0 = Math.floor(i / BODY_ATLAS.cols) * s;
    g.save();
    g.beginPath();
    g.rect(x0, y0, s, s);
    g.clip();
    fn(x0, y0);
    g.restore();
  };
  // esmalte bronze: marrom quente escuro, craquelê fino, brilho nos cantos e a tinta que saiu das quinas
  cell(BODY_CELL.enamel, (x0, y0) => {
    g.fillStyle = "#251b15";
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 5, [16, 11, 8], 1.4, 0.4);
    blotches(g, s, s, r, 14, [120, 94, 66], 2.4, 0.16);
    g.restore();
    for (let i = 0; i < 520; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(20,12,8,.22)" : "rgba(176,142,102,.2)";
      g.fillRect(x0 + r() * s, y0 + r() * s, 1 + (r() < 0.2 ? 1 : 0), 1);
    }
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `rgba(128,100,66,${0.25 + r() * 0.3})`;
      jagged(g, x0 + r() * s, y0 + r() * s, 1 + r() * 2.2, r, 7);
      g.fill();
    }
    rim(g, x0, y0, s, "rgba(150,126,92,A)", 11, 0.7, r);
  });
  // borracha do rolo e dos pés: preto-marrom, com a fibra da borracha ressecada
  cell(BODY_CELL.rubber, (x0, y0) => {
    g.fillStyle = "#1a1612";
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 4, [64, 52, 40], 1.6, 0.34);
    g.restore();
    for (let i = 0; i < 360; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(96,80,60,.2)" : "rgba(6,4,2,.3)";
      g.fillRect(x0 + r() * s, y0 + r() * s, 1, 1);
    }
    rim(g, x0, y0, s, "rgba(104,88,66,A)", 8, 0.5, r);
  });
  // cromado: cinza quente, escovado, picado e com ferrugem nos pontos
  cell(BODY_CELL.chrome, (x0, y0) => {
    g.fillStyle = "#9b9a90";
    g.fillRect(x0, y0, s, s);
    for (let y = 0; y < s; y++) {
      g.fillStyle = r() < 0.5 ? `rgba(244,242,230,${0.05 + r() * 0.12})` : `rgba(60,58,50,${0.05 + r() * 0.1})`;
      g.fillRect(x0, y0 + y, s, 1);
    }
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 4, [70, 66, 56], 1.4, 0.32);
    g.restore();
    for (let i = 0; i < 12; i++) {
      g.fillStyle = `rgba(${108 + r() * 30},${58 + r() * 14},26,${0.25 + r() * 0.35})`;
      jagged(g, x0 + r() * s, y0 + r() * s, 0.8 + r() * 2.4, r, 8);
      g.fill();
    }
    rim(g, x0, y0, s, "rgba(70,64,52,A)", 7, 0.6, r);
  });
  // escuro dos vãos
  cell(BODY_CELL.dark, (x0, y0) => {
    g.fillStyle = "#0d0b09";
    g.fillRect(x0, y0, s, s);
    g.save();
    g.translate(x0, y0);
    blotches(g, s, s, r, 4, [48, 38, 28], 1.8, 0.3);
    g.restore();
  });
  void h;
  grain(g, w, w, r, 7);
};

/** Teclas: topo de baquelite creme gasto com a marca do dedo, e a lateral (haste → anel cromado). */
export const drawKeyAtlas: Draw = (g, w) => {
  const r = mulberry(5211);
  const s = w / KEY_ATLAS.cols;
  // topo: disco creme, aro escuro fino, mancha de uso no meio e um glifo borrado
  g.fillStyle = "#0d0b09";
  g.fillRect(0, 0, w, w);
  const cx = s / 2;
  const cy = s / 2;
  g.fillStyle = "#cbbf9c";
  g.beginPath();
  g.arc(cx, cy, s * 0.5, 0, Math.PI * 2);
  g.fill();
  const worn = g.createRadialGradient(cx, cy, 0, cx, cy, s * 0.5);
  worn.addColorStop(0, "rgba(140,118,84,.42)");
  worn.addColorStop(0.7, "rgba(140,118,84,.08)");
  worn.addColorStop(1, "rgba(60,48,34,.45)");
  g.fillStyle = worn;
  g.beginPath();
  g.arc(cx, cy, s * 0.5, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(24,18,12,.8)";
  g.lineWidth = s * 0.07;
  g.beginPath();
  g.arc(cx, cy, s * 0.5 - s * 0.035, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "rgba(34,26,18,.78)";
  g.font = `bold ${Math.round(s * 0.44)}px "DejaVu Sans Mono", Menlo, Consolas, monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("•", cx, cy + 1);
  // lateral: a haste escura embaixo e o anel cromado em cima (v cresce para cima)
  const x0 = s;
  g.fillStyle = "#1c1814";
  g.fillRect(x0, 0, s, s * 0.55);
  g.fillStyle = "#a6a498";
  g.fillRect(x0, s * 0.55, s, s * 0.3);
  g.fillStyle = "#3a352c";
  g.fillRect(x0, s * 0.85, s, s * 0.15);
  g.fillStyle = "rgba(255,252,236,.28)";
  g.fillRect(x0, s * 0.58, s, 2);
  for (let i = 0; i < 18; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(255,248,226,.14)" : "rgba(0,0,0,.2)";
    g.fillRect(x0 + r() * s, r() * s, 1, 1 + r() * 3);
  }
  grain(g, w, w, r, 6);
};

/** Medidas da folha em milímetros: a que dá a volta no rolo (arco) e a reta que sobe. */
export const PAPER = { width: 210, arc: 30, straight: 150 } as const;

/**
 * Folha datilografada. `lines` são as linhas já escritas, de cima para baixo; a última é a mais recente e fica logo
 * acima da linha de impacto (a base da parte reta). A letra é desenhada em milímetros (a textura é esticada em x e em y
 * por razões diferentes: o `g.scale` devolve a proporção da fonte). Papel creme, fibras, uma sombra mais forte onde o
 * rolo o dobra e a tinta com a falha típica da fita (peso e linha de base que variam por letra).
 */
export function drawTypedPage(lines: readonly string[]): Draw {
  return (g, w, h) => {
    const r = mulberry(5221);
    const totalH = PAPER.arc + PAPER.straight;
    g.fillStyle = "#bfb28f";
    g.fillRect(0, 0, w, h);
    blotches(g, w, h, r, 5, [150, 126, 86], 1.5, 0.24);
    blotches(g, w, h, r, 16, [232, 222, 190], 2.4, 0.16);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() < 0.5 ? "rgba(255,250,232,.22)" : "rgba(96,76,44,.16)";
      g.fillRect(r() * w, r() * h, 1 + r() * 3, 1);
    }
    // a parte que dá a volta no rolo (v perto de 0) fica mais escura: pouca luz chega embaixo da barra
    const wrap = g.createLinearGradient(0, h, 0, h * (1 - PAPER.arc / totalH));
    wrap.addColorStop(0, "rgba(34,24,12,.55)");
    wrap.addColorStop(1, "rgba(34,24,12,0)");
    g.fillStyle = wrap;
    g.fillRect(0, h * (1 - PAPER.arc / totalH), w, h * (PAPER.arc / totalH));
    g.save();
    g.scale(w / PAPER.width, h / totalH);
    const mm = (x: number) => x;
    const lineGap = 8;
    const baseY = PAPER.straight - 24; // a última linha, 24 mm acima da linha de impacto (acima da barra)
    g.font = `bold 7.6px "Courier New", "DejaVu Sans Mono", Courier, monospace`;
    g.textBaseline = "alphabetic";
    lines.forEach((line, n) => {
      const y = baseY - (lines.length - 1 - n) * lineGap;
      let x = mm(24 + (r() - 0.5) * 1.2);
      for (const ch of line) {
        g.globalAlpha = 0.8 + r() * 0.2;
        g.fillStyle = r() < 0.08 ? "#4a2a1c" : "#1a1612";
        g.fillText(ch, x + (r() - 0.5) * 0.25, y + (r() - 0.5) * 0.5);
        x += 4.5;
      }
    });
    g.globalAlpha = 1;
    g.restore();
    grain(g, w, h, r, 8);
  };
}

/** Onde a TRÁS e as bordas da folha leem a textura: um canto de papel liso (u, v). */
export const PAPER_PLAIN: readonly [number, number] = [0.5, 0.97];
