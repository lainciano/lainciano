import { blotches, edgeWear, grain, mulberry, type Draw, type Rng } from "../render/paint";
import { BASE, BLADE, DPAD, LETTERS, NUM, NUM_KEYS, SIDE_U, SLIDER, TOP_KEYS, WING } from "./phoneSlider.layout";

/**
 * Pintura do slider (B15), em código, a partir das fotos do dono (nenhuma foto no repositório): preto brilhante gasto,
 * vidro riscado no meio, trinca no canto de cima à direita, D-pad perolado com a cruz dourada comida pelo uso, teclado
 * de membrana com serigrafia branca, placa de metal atrás da lâmina e a tampa de trás riscada. Sem marca escrita: só o
 * "W" do D-pad que o brief pede. Duas texturas 256², pintadas uma vez (chaves no kit).
 */

/** Os pixels valem como lineares (o pós aplica a gama): o preto do aparelho precisa ser bem fechado. */
const BLACK = "#050506";
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, rad);
}

/** Riscos finos e claros: curtos, em várias direções. */
function scratches(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: Rng, n: number, a: number, len = 26) {
  for (let i = 0; i < n; i++) {
    const sx = x + r() * w;
    const sy = y + r() * h;
    g.strokeStyle = `rgba(214,216,220,${a * (0.35 + r() * 0.65)})`;
    g.lineWidth = 0.55;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + (r() - 0.5) * len, sy + (r() - 0.5) * len);
    g.stroke();
  }
}

/** Faixa do aro: plástico preto com lascas claras e a emenda no meio. */
function sideStrip(g: CanvasRenderingContext2D, w: number, h: number, r: Rng) {
  const x = w * SIDE_U[0];
  const sw = w * (SIDE_U[1] - SIDE_U[0]);
  g.fillStyle = "#0a0b0d";
  g.fillRect(x, 0, sw, h);
  for (let y = 0; y < h; y += 3) {
    g.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`;
    g.fillRect(x, y, sw, 1);
  }
  g.fillStyle = "rgba(0,0,0,.6)";
  g.fillRect(x + sw / 2 - 0.5, 0, 1, h);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(110,112,116,${0.3 + r() * 0.5})`;
    g.fillRect(x + r() * sw, r() * h, 1 + r() * 2, 1 + r() * 4);
  }
}

/** Trinca: um galho principal com dois ramos, linha clara e a sombra dela. */
function crack(g: CanvasRenderingContext2D, pts: readonly (readonly [number, number])[], r: Rng) {
  const stroke = (color: string, width: number, dx: number) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dx) : g.moveTo(x + dx, y + dx)));
    g.stroke();
  };
  stroke("rgba(0,0,0,.75)", 1.4, 0.6);
  stroke("rgba(222,224,226,.82)", 0.8, 0);
  for (let i = 1; i < pts.length - 1; i++) {
    if (r() < 0.45) continue;
    const [x, y] = pts[i];
    g.strokeStyle = "rgba(210,214,218,.5)";
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.3) * 10, y + (r() - 0.3) * 10);
    g.stroke();
  }
}

/** Lâmina de cima: frente (vidro, trinca, asas das teclas), verso (placa de metal) e o D-pad em resolução maior. */
export const drawSliderBlade: Draw = (g, w, h) => {
  const r = mulberry(1501);
  const fw = w * BLADE.front.u[1];
  const sx = fw / SLIDER.w;
  const sy = h / SLIDER.h;
  const px = (x: number) => (x / SLIDER.w + 0.5) * fw;
  const py = (y: number) => (0.5 - y / SLIDER.h) * h;

  g.fillStyle = BLACK;
  g.fillRect(0, 0, fw, h);
  blotches(g, fw, h, r, 6, [26, 27, 30], 1.5, 0.14);
  // moldura da tela: um retângulo de preto mais fechado, com o brilho do vidro
  const sw = (SLIDER.screen.w + 0.0035) * sx;
  const sh = (SLIDER.screen.h + 0.0045) * sy;
  const sxc = px(0);
  const syc = py(SLIDER.screen.y);
  g.fillStyle = "#020304";
  rrect(g, sxc - sw / 2, syc - sh / 2, sw, sh, 2);
  g.fill();
  const glass = g.createLinearGradient(sxc - sw / 2, syc - sh / 2, sxc + sw / 2, syc + sh / 2);
  glass.addColorStop(0, "rgba(120,130,140,.14)");
  glass.addColorStop(0.45, "rgba(120,130,140,.02)");
  glass.addColorStop(1, "rgba(120,130,140,.09)");
  g.fillStyle = glass;
  g.fillRect(sxc - sw / 2, syc - sh / 2, sw, sh);
  // fenda do fone, bronze, perto do topo
  const ey = py(0.0425);
  g.fillStyle = "#3b2d17";
  rrect(g, px(0) - 0.0075 * sx, ey - 1.4, 0.015 * sx, 2.8, 1.4);
  g.fill();
  g.fillStyle = "rgba(10,8,5,.7)";
  g.fillRect(px(0) - 0.0065 * sx, ey - 0.4, 0.013 * sx, 0.8);
  // poço do D-pad e das asas: curvas prateadas finas em volta
  g.fillStyle = "#040506";
  g.beginPath();
  g.ellipse(px(DPAD.x), py(DPAD.y), (DPAD.collar + 0.0008) * sx, (DPAD.collar + 0.0008) * sy, 0, 0, Math.PI * 2);
  g.fill();
  for (const k of TOP_KEYS) {
    if (k.shape !== "wing") continue;
    const ww = (WING.w + 0.0016) * sx;
    const hh = (WING.h + 0.0016) * sy;
    g.fillStyle = "#050607";
    rrect(g, px(k.x) - ww / 2, py(k.y) - hh / 2, ww, hh, 4);
    g.fill();
    g.strokeStyle = "rgba(170,174,180,.35)";
    g.lineWidth = 0.7;
    g.stroke();
    // tampo da asa: brilho e o símbolo
    const tw = WING.w * sx;
    const th = WING.h * sy;
    g.fillStyle = "#0c0d10";
    rrect(g, px(k.x) - tw / 2, py(k.y) - th / 2, tw, th, 3);
    g.fill();
    g.fillStyle = "rgba(226,228,232,.85)";
    if (k.key === "softL" || k.key === "softR") g.fillRect(px(k.x) - tw * 0.28, py(k.y) - 0.6, tw * 0.56, 1.2);
    else if (k.key === "call") {
      g.beginPath();
      g.moveTo(px(k.x) - 3, py(k.y) + 2);
      g.lineTo(px(k.x) + 2, py(k.y) - 2);
      g.lineTo(px(k.x) + 2, py(k.y) + 1);
      g.closePath();
      g.fill();
    } else {
      g.fillStyle = "rgba(172,40,34,.95)";
      g.beginPath();
      g.arc(px(k.x), py(k.y) + 1.4, 3, Math.PI * 1.12, Math.PI * 1.88);
      g.lineWidth = 1.4;
      g.strokeStyle = g.fillStyle;
      g.stroke();
    }
  }
  // o vidro riscado: muitos riscos no meio da tela, poucos no resto
  scratches(g, sxc - sw * 0.42, syc - sh * 0.42, sw * 0.84, sh * 0.84, r, 120, 0.12, 22);
  scratches(g, sxc - sw * 0.22, syc - sh * 0.3, sw * 0.44, sh * 0.55, r, 80, 0.2, 14);
  scratches(g, 0, 0, fw, h, r, 40, 0.07, 18);
  // trinca no canto de cima à direita: nasce na borda, desce até o aro direito
  crack(
    g,
    [
      [px(0.0115), py(0.048)],
      [px(0.0135), py(0.0448)],
      [px(0.0165), py(0.0428)],
      [px(0.0178), py(0.0398)],
      [px(0.0205), py(0.0372)],
      [px(0.0232), py(0.0356)],
    ],
    r,
  );
  crack(
    g,
    [
      [px(0.0135), py(0.0448)],
      [px(0.0118), py(0.0416)],
      [px(0.0126), py(0.0384)],
    ],
    r,
  );
  // lascas no canto da trinca e na borda da lâmina
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `rgba(150,154,158,${0.3 + r() * 0.4})`;
    g.fillRect(px(0.0155 + r() * 0.008), py(0.0435 + r() * 0.004), 1 + r() * 1.5, 1 + r() * 1.5);
  }
  edgeWear(g, fw, h, r, [110, 112, 116], 3, 0.5);

  /* verso: placa de metal com a cabeça da antena; a parte de baixo fica sempre coberta pela lâmina de baixo */
  const bx = w * BLADE.back.u[0];
  const bw = w * (BLADE.back.u[1] - BLADE.back.u[0]);
  const bh = h * (BLADE.back.v[1] - BLADE.back.v[0]);
  g.save();
  g.translate(bx, 0);
  g.fillStyle = "#08090b";
  g.fillRect(0, 0, bw, bh);
  // a placa: de 2 mm do topo até onde a lâmina de baixo cobre (aberta aparecem ~32 mm)
  const mmY = bh / (SLIDER.h * 1000);
  const plateTop = 3 * mmY;
  const plateH = 40 * mmY;
  const metal = g.createLinearGradient(0, plateTop, bw, plateTop + plateH);
  metal.addColorStop(0, "#585b5e");
  metal.addColorStop(0.5, "#6e7172");
  metal.addColorStop(1, "#4e5154");
  g.fillStyle = metal;
  rrect(g, bw * 0.06, plateTop, bw * 0.88, plateH, 4);
  g.fill();
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(36,34,30,${0.06 + r() * 0.16})`;
    g.fillRect(bw * 0.06 + r() * bw * 0.88, plateTop + r() * plateH, 1 + r() * 8, 1 + r() * 2);
  }
  // recorte da antena e os dois parafusos dourados
  g.fillStyle = "#060709";
  rrect(g, bw * 0.28, 0, bw * 0.44, plateTop + 16 * mmY, 5);
  g.fill();
  for (const fx of [0.14, 0.86]) {
    g.fillStyle = "#b08f42";
    g.beginPath();
    g.arc(bw * fx, plateTop + 7 * mmY, 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#2b2413";
    g.beginPath();
    g.arc(bw * fx, plateTop + 7 * mmY, 1.2, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  /* D-pad: a célula em resolução maior; os cantos ficam escuros (laterais das teclas) */
  const dx0 = w * BLADE.dpad.u[0];
  const dSize = w * (BLADE.dpad.u[1] - BLADE.dpad.u[0]);
  const dy0 = h * (1 - BLADE.dpad.v[1]);
  const R = dSize / 2;
  const cx = dx0 + R;
  const cy = dy0 + R;
  const toPx = R / BLADE.dpadR;
  g.fillStyle = "#0a0b0d";
  g.fillRect(dx0, dy0, dSize, dSize);
  // anel cromado com a cor batida do uso
  const ring = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  ring.addColorStop(0, "#9a9da0");
  ring.addColorStop(0.5, "#585c60");
  ring.addColorStop(1, "#8e9194");
  g.fillStyle = ring;
  g.beginPath();
  g.arc(cx, cy, DPAD.collar * toPx, 0, Math.PI * 2);
  g.fill();
  // miolo perolado (sob os braços)
  g.fillStyle = "#8f8671";
  g.beginPath();
  g.arc(cx, cy, DPAD.r1 * toPx, 0, Math.PI * 2);
  g.fill();
  // quatro braços dourados em cruz, comidos no meio
  for (let k = 0; k < 4; k++) {
    g.save();
    g.translate(cx, cy);
    g.rotate((k * Math.PI) / 2);
    g.fillStyle = "#6e5120";
    g.beginPath();
    g.moveTo(DPAD.r0 * toPx * 0.9, -6);
    g.lineTo(DPAD.r1 * toPx * 0.98, -11);
    g.lineTo(DPAD.r1 * toPx * 0.98, 11);
    g.lineTo(DPAD.r0 * toPx * 0.9, 6);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(170,160,138,.8)";
    g.beginPath();
    g.ellipse(DPAD.r1 * toPx * 0.74, 0, 4, 3, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = (DPAD.r0 + r() * (DPAD.r1 - DPAD.r0)) * toPx;
    g.fillStyle = `rgba(232,226,210,${0.15 + r() * 0.35})`;
    g.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1 + r() * 3, 1 + r() * 2);
  }
  // botão do meio: preto com o W
  g.fillStyle = "#07080a";
  g.beginPath();
  g.arc(cx, cy, DPAD.center * toPx, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(190,192,196,.55)";
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = "#d9dadc";
  g.font = "bold 22px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("W", cx, cy + 1);

  sideStrip(g, w, h, r);
  grain(g, w, h, r, 7);
};

/** Lâmina de baixo: frente em baixa, tampos das teclas (3 × 4) e a tampa de trás, deitada. */
export const drawSliderBase: Draw = (g, w, h) => {
  const r = mulberry(1537);
  /* frente inteira, 2 px/mm: só as ranhuras e a serigrafia borrada (só se vê antes de as teclas surgirem) */
  const fw = w * (BASE.front.u[1] - BASE.front.u[0]);
  const fh = h * (BASE.front.v[1] - BASE.front.v[0]);
  const px = (x: number) => (x / SLIDER.w + 0.5) * fw;
  const py = (y: number) => (0.5 - y / SLIDER.h) * fh;
  g.fillStyle = BLACK;
  g.fillRect(0, 0, fw, fh);
  blotches(g, fw, fh, r, 5, [26, 27, 30], 1.5, 0.12);
  g.fillStyle = "rgba(190,192,196,.5)";
  NUM_KEYS.forEach((_, i) => {
    const x = NUM.xs[i % 3];
    const y = NUM.ys[Math.floor(i / 3)];
    g.fillRect(px(x) - 1, py(y) - 1, 2, 2);
  });
  g.strokeStyle = "rgba(120,122,126,.35)";
  g.lineWidth = 0.5;
  for (const y of NUM.ys) {
    g.beginPath();
    g.moveTo(px(-0.0215), py(y - NUM.h / 2 - 0.0004));
    g.lineTo(px(0.0215), py(y - NUM.h / 2 - 0.0004));
    g.stroke();
  }
  edgeWear(g, fw, fh, r, [110, 112, 116], 3, 0.45);

  /* tampos: células 40 × 32 px */
  const cx0 = w * BASE.caps.u[0];
  const cellW = (w * (BASE.caps.u[1] - BASE.caps.u[0])) / 3;
  const cellH = fh / 4;
  NUM_KEYS.forEach((key, i) => {
    const x = cx0 + (i % 3) * cellW;
    const y = Math.floor(i / 3) * cellH;
    g.fillStyle = "#07080a";
    g.fillRect(x, y, cellW, cellH);
    const grad = g.createLinearGradient(x, y, x, y + cellH);
    grad.addColorStop(0, "rgba(46,48,52,.3)");
    grad.addColorStop(1, "rgba(0,0,0,.3)");
    g.fillStyle = grad;
    g.fillRect(x, y, cellW, cellH);
    // o 5 e o 2 estão com a tinta falhando (é onde o polegar passa)
    const worn = key === "5" ? 0.6 : key === "2" || key === "8" ? 0.78 : 0.94;
    g.fillStyle = `rgba(232,232,234,${worn})`;
    g.font = "bold 20px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(key, x + cellW * 0.34, y + cellH * 0.54);
    g.font = "bold 9px sans-serif";
    g.fillStyle = `rgba(220,220,222,${worn * 0.85})`;
    g.fillText(LETTERS[key] ?? "", x + cellW * 0.74, y + cellH * 0.56);
    scratches(g, x, y, cellW, cellH, r, 3, 0.16, 12);
  });

  /* tampa de trás, deitada: dx = da esquerda para a direita de quem olha o verso, dy = do topo para o pé */
  const cw = w * (BASE.cover.u[1] - BASE.cover.u[0]);
  const ch = h * (BASE.cover.v[1] - BASE.cover.v[0]);
  g.save();
  g.transform(0, 1, -1, 0, cw, h - ch);
  // agora x vai de 0 a ch (largura do aparelho), y de 0 a cw (comprimento), 0 no topo
  g.fillStyle = "#07080a";
  g.fillRect(0, 0, ch, cw);
  blotches(g, ch, cw, r, 6, [30, 31, 34], 1.4, 0.2);
  // lente da câmera, no canto de cima
  const cam = { x: ch * 0.26, y: cw * 0.1 };
  g.fillStyle = "#050506";
  g.beginPath();
  g.arc(cam.x, cam.y, 10, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(150,154,160,.7)";
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = "rgba(160,180,190,.65)";
  g.beginPath();
  g.arc(cam.x + 1, cam.y - 1, 2.2, 0, Math.PI * 2);
  g.fill();
  // ponto verde e a grade do alto-falante, embaixo
  g.fillStyle = "#35a56a";
  g.beginPath();
  g.arc(ch * 0.5, cw * 0.84, 6, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(180,184,188,.6)";
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = "#040405";
  rrect(g, ch * 0.3, cw * 0.93, ch * 0.4, 7, 3);
  g.fill();
  g.strokeStyle = "rgba(170,174,180,.5)";
  g.stroke();
  // os riscos da bolsa e o gasto das quinas
  scratches(g, 0, 0, ch, cw, r, 90, 0.16, 50);
  for (let i = 0; i < 6; i++) {
    g.strokeStyle = `rgba(200,202,206,${lerp(0.15, 0.32, r())})`;
    g.lineWidth = 0.8;
    g.beginPath();
    const x = r() * ch;
    const y = r() * cw;
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 80, y + (r() - 0.5) * 80);
    g.stroke();
  }
  // gasto da borda em traços (o `edgeWear` lê pixels do canvas e ignora a transformação da tampa deitada)
  for (let i = 0; i < 240; i++) {
    const along = r();
    const depth = r() * r() * 5;
    const onSide = r() < 0.66;
    const far = r() < 0.5;
    g.fillStyle = `rgba(110,112,116,${0.15 + r() * 0.4})`;
    if (onSide) g.fillRect(far ? ch - 1 - depth : depth, along * cw, 1, 1 + r() * 4);
    else g.fillRect(along * ch, far ? cw - 1 - depth : depth, 1 + r() * 4, 1);
  }
  g.restore();

  sideStrip(g, w, h, r);
  grain(g, w, h, r, 7);
};
