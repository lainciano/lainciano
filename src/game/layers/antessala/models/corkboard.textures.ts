import { blotches, edgeWear, grain, mulberry, type Draw, type Rng } from "../../../render/paint";
import { CORK_INNER, CORKBOARD_PAPERS, CORKBOARD_SLOTS, type BoardRect } from "./walls";

/**
 * Texturas do quadro de cortiça (B11).
 *
 * - Atlas da moldura e das miudezas (128 px, 2 × 2 de 64): o carvalho da moldura, o BARBANTE VERMELHO (a única cor viva
 *   do quadro: é pista), o latão ocre e o osso dos alfinetes.
 * - Cortiça (256 px para 74 × 54 cm, desenhada em metros): cortiça de granulado grosso com os furos de alfinetes antigos, as
 *   fotos e os recortes que ele já pregou (a prévia dos projetos: bíblia §7, 9) com sombra e fita, e os lugares limpos dos
 *   documentos que virão (B20), com o furo do alfinete no alto.
 */
export const CORK_ATLAS = { cols: 2, rows: 2 } as const;
export const CORK_CELL = { oak: 0, thread: 1, ocher: 2, bone: 3 } as const;

export const drawCorkAtlas: Draw = (g, w) => {
  const r = mulberry(5901);
  const s = w / CORK_ATLAS.cols;
  const cell = (i: number, base: string, fn: () => void) => {
    g.save();
    g.translate((i % CORK_ATLAS.cols) * s, Math.floor(i / CORK_ATLAS.cols) * s);
    g.beginPath();
    g.rect(0, 0, s, s);
    g.clip();
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    fn();
    g.restore();
  };
  cell(CORK_CELL.oak, "#7b5a34", () => {
    blotches(g, s, s, r, 4, [52, 34, 16], 1.5, 0.4);
    for (let i = 0; i < 34; i++) {
      g.strokeStyle = r() < 0.55 ? `rgba(34,20,8,${0.14 + r() * 0.26})` : `rgba(176,138,90,${0.1 + r() * 0.14})`;
      g.lineWidth = 0.5 + r() * 1.1;
      let y = r() * s;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= s; x += 5) {
        y += (r() - 0.5) * 1.1;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    edgeWear(g, s, s, r, [128, 98, 62], 4, 0.4);
  });
  // barbante: vermelho vivo, fibra torcida em diagonal (a cor da pista; `#c0230f`)
  cell(CORK_CELL.thread, "#c0230f", () => {
    for (let i = -s; i < s * 2; i += 4) {
      g.strokeStyle = i % 8 === 0 ? "rgba(255,120,90,.28)" : "rgba(60,6,0,.3)";
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + s * 0.6, s);
      g.stroke();
    }
  });
  cell(CORK_CELL.ocher, "#c79a3a", () => {
    blotches(g, s, s, r, 3, [90, 60, 14], 1.5, 0.35);
    g.fillStyle = "rgba(255,236,170,.4)";
    g.fillRect(s * 0.3, s * 0.2, s * 0.2, s * 0.2);
  });
  cell(CORK_CELL.bone, "#d9d1b8", () => {
    blotches(g, s, s, r, 3, [150, 130, 90], 1.5, 0.3);
    g.fillStyle = "rgba(255,255,244,.45)";
    g.fillRect(s * 0.3, s * 0.2, s * 0.2, s * 0.2);
  });
  grain(g, w, w, r, 6);
};

/** Retângulo rotacionado (graus anti-horário; y para cima no quadro, para baixo na tela, então o giro inverte). */
function onBoard(g: CanvasRenderingContext2D, rect: BoardRect, draw: () => void): void {
  g.save();
  g.translate(rect.x, -rect.y);
  g.rotate((-rect.rot * Math.PI) / 180);
  draw();
  g.restore();
}

/** Uma foto antiga (moldura branca-creme, imagem sépia) com a sombra da lasca no canto. */
function photo(g: CanvasRenderingContext2D, rect: BoardRect, r: Rng, kind: "predio" | "rosto") {
  const { w, h } = rect;
  g.fillStyle = "rgba(30,20,8,.42)";
  g.fillRect(-w / 2 + 0.0025, -h / 2 + 0.003, w, h);
  g.fillStyle = "#d8ceb0";
  g.fillRect(-w / 2, -h / 2, w, h);
  const m = w * 0.08;
  const iw = w - 2 * m;
  const ih = h - m - h * 0.2;
  const ix = -w / 2 + m;
  const iy = -h / 2 + m;
  const sky = g.createLinearGradient(0, iy, 0, iy + ih);
  sky.addColorStop(0, "#8c7e62");
  sky.addColorStop(1, "#3c3226");
  g.fillStyle = sky;
  g.fillRect(ix, iy, iw, ih);
  g.fillStyle = "rgba(20,14,8,.85)";
  if (kind === "predio") {
    // a fachada de um prédio comprido, janelas em fila e a porta
    g.fillRect(ix + iw * 0.06, iy + ih * 0.35, iw * 0.88, ih * 0.55);
    g.fillStyle = "rgba(190,170,126,.7)";
    for (let i = 0; i < 6; i++) g.fillRect(ix + iw * (0.12 + i * 0.14), iy + ih * 0.46, iw * 0.07, ih * 0.1);
    g.fillRect(ix + iw * 0.46, iy + ih * 0.7, iw * 0.08, ih * 0.2);
  } else {
    // um rosto de perfil, só a silhueta
    g.beginPath();
    g.ellipse(ix + iw * 0.5, iy + ih * 0.42, iw * 0.22, ih * 0.28, 0, 0, Math.PI * 2);
    g.fill();
    g.fillRect(ix + iw * 0.38, iy + ih * 0.68, iw * 0.24, ih * 0.3);
  }
  // sol e amarelado das bordas
  g.fillStyle = "rgba(210,170,96,.16)";
  g.fillRect(ix, iy, iw, ih);
  g.fillStyle = "rgba(86,62,30,.14)";
  for (let i = 0; i < 3; i++) g.fillRect(-w / 2 + r() * w * 0.8, -h / 2 + r() * h * 0.9, w * 0.14, h * 0.05);
}

/** Um recorte de papel (jornal ou impresso): título em barra, colunas de linhas cinzas, e opcionalmente uma janela de captura. */
function clipping(g: CanvasRenderingContext2D, rect: BoardRect, r: Rng, screen: boolean) {
  const { w, h } = rect;
  g.fillStyle = "rgba(30,20,8,.4)";
  g.fillRect(-w / 2 + 0.0025, -h / 2 + 0.003, w, h);
  g.fillStyle = screen ? "#d4cdb6" : "#cbbf9a";
  g.fillRect(-w / 2, -h / 2, w, h);
  blotchesLocal(g, w, h, r);
  g.fillStyle = "rgba(26,22,16,.82)";
  g.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.08, w * 0.6, h * 0.07);
  const rows = screen ? 3 : 6;
  const top = screen ? 0.62 : 0.2;
  for (let i = 0; i < rows; i++) {
    g.fillStyle = "rgba(60,52,40,.5)";
    g.fillRect(-w / 2 + w * 0.08, -h / 2 + h * (top + (i * (0.78 - top)) / rows), w * (0.5 + r() * 0.4), h * 0.025);
  }
  if (screen) {
    // a janela de um projeto (captura de tela): faixa azulada, três pontos e blocos
    g.fillStyle = "#3c4a58";
    g.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.2, w * 0.84, h * 0.38);
    g.fillStyle = "#8a9aa8";
    g.fillRect(-w / 2 + w * 0.08, -h / 2 + h * 0.2, w * 0.84, h * 0.05);
    g.fillStyle = "#c8d2da";
    g.fillRect(-w / 2 + w * 0.14, -h / 2 + h * 0.3, w * 0.34, h * 0.06);
    g.fillRect(-w / 2 + w * 0.14, -h / 2 + h * 0.4, w * 0.5, h * 0.03);
  }
}

function blotchesLocal(g: CanvasRenderingContext2D, w: number, h: number, r: Rng) {
  for (let i = 0; i < 4; i++) {
    g.fillStyle = `rgba(110,84,40,${0.06 + r() * 0.1})`;
    g.beginPath();
    g.ellipse(-w / 2 + r() * w, -h / 2 + r() * h, w * (0.1 + r() * 0.2), h * (0.08 + r() * 0.15), 0, 0, Math.PI * 2);
    g.fill();
  }
}

/** Cortiça: o desenho inteiro em metros do quadro local (x para a direita, y para cima na textura), 256 px para a área interna. */
export const drawCorkFace: Draw = (g, w, h) => {
  const r = mulberry(5911);
  // cortiça: fundo castanho-claro, granulado grosso e pontos mais escuros
  g.fillStyle = "#a47c4e";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 10, [120, 82, 44], 1.4, 0.5);
  blotches(g, w, h, r, 22, [206, 164, 108], 2, 0.3);
  for (let i = 0; i < 900; i++) {
    const light = r() < 0.4;
    g.fillStyle = light ? `rgba(224,184,128,${0.2 + r() * 0.3})` : `rgba(74,46,20,${0.2 + r() * 0.38})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 2.4, 1 + r() * 1.6);
  }
  // o desenho em metros do quadro, com a origem no centro da cortiça
  g.save();
  g.translate(w / 2, h / 2);
  g.scale(w / CORK_INNER.w, h / CORK_INNER.h);
  // furos de alfinetes antigos
  g.fillStyle = "rgba(34,20,8,.7)";
  for (let i = 0; i < 70; i++) {
    g.beginPath();
    g.arc((r() - 0.5) * CORK_INNER.w, (r() - 0.5) * CORK_INNER.h, 0.0009, 0, Math.PI * 2);
    g.fill();
  }
  // as fotos e os recortes pregados
  for (const p of CORKBOARD_PAPERS) {
    onBoard(g, p, () => {
      if (p.kind === "foto") photo(g, p, r, p.id === "foto-a" ? "predio" : "rosto");
      else clipping(g, p, r, p.id === "recorte-d");
      // fita amarelada num canto
      g.fillStyle = "rgba(230,214,150,.55)";
      g.save();
      g.translate(p.w * 0.38, -p.h * 0.5);
      g.rotate(0.5);
      g.fillRect(-0.011, -0.004, 0.022, 0.008);
      g.restore();
    });
  }
  // os lugares dos documentos (B20): cortiça limpa, só o furo do alfinete no alto
  g.fillStyle = "rgba(30,18,8,.85)";
  for (const s of CORKBOARD_SLOTS) {
    onBoard(g, s, () => {
      g.beginPath();
      g.arc(0, -s.h / 2 + 0.012, 0.0014, 0, Math.PI * 2);
      g.fill();
    });
  }
  g.restore();
  // a sombra da moldura nas bordas
  const edge = 14;
  for (const [x0, y0, x1, y1] of [
    [0, 0, 0, edge],
    [0, h, 0, h - edge],
    [0, 0, edge, 0],
    [w, 0, w - edge, 0],
  ] as const) {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, "rgba(28,16,6,.5)");
    grad.addColorStop(1, "rgba(28,16,6,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }
  grain(g, w, h, r, 8);
};
