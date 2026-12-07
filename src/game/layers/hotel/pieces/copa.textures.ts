import { base, clouds, gray, rng, scratches, speck, type PbrCanvases } from "../../../render/pbr/library";
import type { Draw } from "../../../render/paint";

/**
 * Materiais da copa (F3, 06/12) no método da biblioteca da prova B (`render/pbr/library.ts`): cor, relevo e aspereza
 * saem do MESMO desenho. Os gerais (fórmica, madeira, esmalte da caneca, latão) vêm da biblioteca; aqui ficam os da
 * copa: o esmalte branco liso do fogão e da geladeira, a madeira pintada dos armários, o inox da cuba, o azulejo da pia,
 * a napa das cadeiras. Só no navegador (canvas), dentro da camada carregada por `import()`.
 */

/** Esmalte branco de eletrodoméstico: amarelado pelo tempo, sujeira nos cantos de baixo, lascas pretas e ferrugem na base. */
export function applianceEnamel(seed: number, tone = "#e4dfd2"): PbrCanvases {
  const r = rng(seed);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, [tone, gray(128), gray(46)]);
  clouds(g, S, S, r, { alpha: 0.16, color: "120,96,52", cells: 4 });
  clouds(rg, S, S, r, { alpha: 0.4, color: "130,130,130", cells: 6 });
  // gordura e poeira assentadas de baixo para cima
  const dirt = g.createLinearGradient(0, S * 0.7, 0, S);
  dirt.addColorStop(0, "rgba(70,52,28,0)");
  dirt.addColorStop(1, "rgba(70,52,28,.35)");
  g.fillStyle = dirt;
  g.fillRect(0, S * 0.7, S, S * 0.3);
  // lascas: borda marrom, miolo de ferro preto, afundadas no relevo, ásperas
  for (let i = 0; i < 26; i++) {
    const x = r() * S;
    const y = r() < 0.85 ? S * (0.84 + r() * 0.16) : r() * S;
    const s = 1.5 + r() * (r() < 0.15 ? 9 : 3.5);
    for (const [ctx, outer, inner] of [
      [g, "#6b4a2a", "#171310"],
      [hg, gray(78), gray(60)],
      [rg, gray(170), gray(130)],
    ] as const) {
      for (const [fill, k] of [
        [outer, 1],
        [inner, 0.6],
      ] as const) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let k2 = 0; k2 < 10; k2++) {
          const a = (k2 / 10) * Math.PI * 2;
          const rr = s * k * (0.5 + r() * 0.8);
          if (k2) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.fill();
      }
    }
  }
  // ferrugem escorrida da base
  for (let i = 0; i < 9; i++) {
    const x = r() * S;
    const len = 20 + r() * 90;
    const grd = g.createLinearGradient(0, S - len, 0, S);
    grd.addColorStop(0, "rgba(120,60,20,0)");
    grd.addColorStop(1, `rgba(120,60,20,${0.25 + r() * 0.3})`);
    g.fillStyle = grd;
    g.fillRect(x, S - len, 2 + r() * 8, len);
  }
  scratches(rg, S, S, r, 50, "rgba(140,140,140,.3)", [6, 40]);
  scratches(g, S, S, r, 12, "rgba(90,80,60,.14)", [8, 50]);
  speck(g, S, S, r, 400, ["#5a4a30"], [0.5, 1.4], 0.4);
  return { color: c, height: hc, rough: rc, strength: 1.6 };
}

/**
 * Madeira pintada de esmalte sintético (os armários): a cor da tinta por cima do veio que ainda marca o relevo, a tinta
 * gasta até a madeira perto das bordas (onde a mão abre a porta) e escorrida em gotas antigas.
 */
export function paintedWood(seed: number, paint = "#8fb3a6"): PbrCanvases {
  const r = rng(seed);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, [paint, gray(128), gray(95)]);
  // o veio por baixo da tinta: quase só relevo, um fio de cor
  for (let i = 0; i < 260; i++) {
    const x = r() * S;
    const amp = 3 + r() * 16;
    const phase = r() * 9;
    hg.strokeStyle = r() < 0.6 ? "rgba(80,80,80,.35)" : "rgba(190,190,190,.2)";
    g.strokeStyle = "rgba(40,50,40,.05)";
    for (const ctx of [hg, g]) {
      ctx.lineWidth = 0.6 + r() * 2.4;
      ctx.beginPath();
      for (let y = 0; y <= S; y += 32) {
        const px = x + Math.sin((y ? y / 160 : 0) + phase) * amp;
        if (y) ctx.lineTo(px, y);
        else ctx.moveTo(px, y);
      }
      ctx.stroke();
    }
  }
  clouds(g, S, S, r, { alpha: 0.14, color: "60,50,30", cells: 4 });
  clouds(rg, S, S, r, { alpha: 0.45, color: "200,200,200", cells: 5 });
  // gasto nas bordas: a tinta lascada em faixas ao longo da borda (a base cinza e, no fundo, a madeira)
  const chip = (x: number, y: number, along: number, across: number, horizontal: boolean) => {
    const w = horizontal ? along : across;
    const h = horizontal ? across : along;
    for (const [ctx, fill] of [
      [g, `rgba(${150 + r() * 20},${140 + r() * 15},${120 + r() * 10},.85)`],
      [rg, gray(190)],
      [hg, gray(108)],
    ] as const) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    g.fillStyle = `rgba(${100 + r() * 20},${66 + r() * 12},${36 + r() * 8},.9)`;
    g.beginPath();
    g.ellipse(x, y, w / 4, h / 4, 0, 0, Math.PI * 2);
    g.fill();
  };
  for (let i = 0; i < 22; i++) {
    const along = 20 + r() * 90;
    const across = 4 + r() * 8;
    const k = r() * S;
    const side = (r() * 4) | 0;
    if (side === 0) chip(k, across / 2, along, across, true);
    else if (side === 1) chip(k, S - across / 2, along, across, true);
    else if (side === 2) chip(across / 2, k, along, across, false);
    else chip(S - across / 2, k, along, across, false);
  }
  // gotas antigas de tinta escorrida (relevo)
  for (let i = 0; i < 12; i++) {
    const x = r() * S;
    const y = r() * S * 0.6;
    const len = 20 + r() * 60;
    hg.fillStyle = gray(160);
    hg.fillRect(x, y, 3, len);
    hg.beginPath();
    hg.arc(x + 1.5, y + len, 4, 0, Math.PI * 2);
    hg.fill();
  }
  // encardido das mãos e marcas pretas de sapato no rodapé
  scratches(g, S, S, r, 14, "rgba(30,30,24,.16)", [10, 60], 1.2);
  return { color: c, height: hc, rough: rc, strength: 1.3 };
}

/** Inox escovado da cuba: riscos curtos e finos num sentido só, manchas de água seca; o relevo é quase liso. */
export function brushedSteel(seed: number): PbrCanvases {
  const r = rng(seed);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#b4b7b8", gray(128), gray(95)]);
  clouds(rg, S, S, r, { alpha: 0.35, color: "150,150,150", cells: 5 });
  for (let i = 0; i < 5000; i++) {
    const y = r() * S;
    const x = r() * S;
    const l = 4 + r() * 26;
    const v = 70 + r() * 110;
    rg.strokeStyle = `rgba(${v},${v},${v},.25)`;
    rg.lineWidth = 0.5;
    rg.beginPath();
    rg.moveTo(x, y);
    rg.lineTo(x + l, y + (r() - 0.5) * 0.6);
    rg.stroke();
    g.strokeStyle = `rgba(${r() < 0.5 ? "255,255,255" : "30,30,30"},.035)`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y);
    g.stroke();
  }
  // gotas secas (anéis de calcário) e uma mancha de café no fundo
  for (let i = 0; i < 70; i++) {
    const x = r() * S;
    const y = r() * S;
    const rad = 2 + r() * 10;
    g.strokeStyle = "rgba(225,222,210,.18)";
    g.lineWidth = 1;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.stroke();
    rg.fillStyle = gray(150);
    rg.beginPath();
    rg.arc(x, y, rad, 0, Math.PI * 2);
    rg.fill();
  }
  clouds(g, S, S, r, { alpha: 0.12, color: "70,50,30", cells: 3, octaves: 2 });
  scratches(hg, S, S, r, 60, "rgba(110,110,110,.4)", [4, 24], 0.5);
  return { color: c, height: hc, rough: rc, strength: 0.5 };
}

/**
 * Barro cozido do filtro (v da textura = altura da talha): sulcos horizontais do torno no relevo, salitre claro em
 * manchas, e a umidade escurecendo em gradiente a parte de baixo (o barro "sua"), com escorridos.
 */
export function clayPbr(seed: number): PbrCanvases {
  const r = rng(seed);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#a5603c", gray(128), gray(220)]);
  clouds(g, S, S, r, { alpha: 0.35, color: "70,30,14", cells: 5 });
  clouds(g, S, S, r, { alpha: 0.18, color: "200,140,100", cells: 9, octaves: 3 });
  // sulcos do torno
  for (let y = 0; y < S; y += 3 + r() * 9) {
    hg.strokeStyle = r() < 0.5 ? "rgba(90,90,90,.5)" : "rgba(180,180,180,.35)";
    hg.lineWidth = 1 + r() * 2.5;
    hg.beginPath();
    hg.moveTo(0, y);
    for (let x = 0; x <= S; x += 64) hg.lineTo(x, y + (r() - 0.5) * 1.5);
    hg.stroke();
  }
  // salitre claro
  speck(g, S, S, r, 120, ["rgba(225,205,180,.6)", "rgba(240,225,205,.5)"], [3, 16], 0.5);
  speck(g, S, S, r, 3000, ["#7a3a1e", "#c47a50"], [0.5, 1.6], 0.5);
  // umidade: a metade de baixo do canvas (fundo da talha) escurece e fica mais lisa
  const wet = g.createLinearGradient(0, S * 0.45, 0, S);
  wet.addColorStop(0, "rgba(50,20,8,0)");
  wet.addColorStop(1, "rgba(50,20,8,.5)");
  g.fillStyle = wet;
  g.fillRect(0, S * 0.45, S, S * 0.55);
  const wetR = rg.createLinearGradient(0, S * 0.45, 0, S);
  wetR.addColorStop(0, "rgba(120,120,120,0)");
  wetR.addColorStop(1, "rgba(120,120,120,.8)");
  rg.fillStyle = wetR;
  rg.fillRect(0, S * 0.45, S, S * 0.55);
  for (let i = 0; i < 14; i++) {
    const x = r() * S;
    const y0 = S * (0.5 + r() * 0.2);
    const grd = g.createLinearGradient(0, y0, 0, S);
    grd.addColorStop(0, "rgba(45,18,6,0)");
    grd.addColorStop(1, "rgba(45,18,6,.35)");
    g.fillStyle = grd;
    g.fillRect(x, y0, 4 + r() * 14, S - y0);
  }
  return { color: c, height: hc, rough: rc, strength: 1.8 };
}

/** Pano de prato de saco: o desenho (`drawDishTowel`) por cima da trama em relevo e da aspereza do algodão. */
export function clothPbr(seed: number): PbrCanvases {
  const r = rng(seed);
  const S = 1024;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, ["#e9e3d3", gray(128), gray(235)]);
  drawDishTowel(g, S, S);
  for (let x = 0; x < S; x += 3) {
    hg.fillStyle = x % 6 === 0 ? gray(150) : gray(110);
    hg.fillRect(x, 0, 1.5, S);
  }
  for (let y = 0; y < S; y += 3) {
    hg.fillStyle = "rgba(160,160,160,.45)";
    hg.fillRect(0, y, S, 1.2);
  }
  clouds(hg, S, S, r, { alpha: 0.25, color: "90,90,90", cells: 6 });
  clouds(g, S, S, r, { alpha: 0.1, color: "120,100,70", cells: 4 });
  // a mancha de café irregular e um encardido na dobra
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(110,70,35,${0.04 + r() * 0.05})`;
    g.beginPath();
    g.ellipse(S * 0.35 + (r() - 0.5) * 120, S * 0.62 + (r() - 0.5) * 80, 10 + r() * 50, 6 + r() * 30, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  speck(rg, S, S, r, 800, [gray(210)], [1, 3]);
  return { color: c, height: hc, rough: rc, strength: 1.4 };
}

/**
 * Azulejo branco 15 × 15 cm (a parede da pia): cada peça num tom, rejunte encardido afundado, craquelê fino no esmalte,
 * duas peças trincadas, gordura amarela e respingos na parte de trás do fogão (o lado direito da textura).
 */
export function tiles(seed: number, widthM: number, heightM: number): PbrCanvases {
  const r = rng(seed);
  const W = 1024;
  const H = Math.round((W * heightM) / widthM);
  const [[c, g], [hc, hg], [rc, rg]] = base(W, ["#8a857a", gray(70), gray(200)], H);
  const tile = 0.15;
  const px = W / widthM;
  const cols = Math.ceil(widthM / tile);
  const rows = Math.ceil(heightM / tile);
  const grout = 0.004 * px;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = i * tile * px + grout;
      const y = H - (j + 1) * tile * px + grout;
      const s = tile * px - 2 * grout;
      const v = 226 + Math.floor(r() * 18);
      g.fillStyle = `rgb(${v},${v - 2},${v - 10})`;
      g.fillRect(x, y, s, s);
      // o esmalte é levemente abaulado: alto no meio
      const grd = hg.createRadialGradient(x + s / 2, y + s / 2, 0, x + s / 2, y + s / 2, s * 0.75);
      grd.addColorStop(0, gray(150));
      grd.addColorStop(1, gray(128));
      hg.fillStyle = grd;
      hg.fillRect(x, y, s, s);
      rg.fillStyle = gray(30 + Math.floor(r() * 20));
      rg.fillRect(x, y, s, s);
      if (r() < 0.05) {
        // trinca
        g.strokeStyle = "rgba(60,50,40,.55)";
        hg.strokeStyle = gray(80);
        for (const ctx of [g, hg]) {
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x + r() * s, y);
          ctx.lineTo(x + s * (0.3 + r() * 0.4), y + s * 0.5);
          ctx.lineTo(x + r() * s, y + s);
          ctx.stroke();
        }
      }
    }
  // craquelê fino
  scratches(g, W, H, r, 500, "rgba(120,110,90,.12)", [3, 18], 0.5);
  // gordura atrás do fogão e respingos (o lado direito, onde fica o fogão)
  const grease = g.createRadialGradient(W * 0.9, H * 0.85, 0, W * 0.9, H * 0.85, W * 0.25);
  grease.addColorStop(0, "rgba(150,110,40,.45)");
  grease.addColorStop(1, "rgba(150,110,40,0)");
  g.fillStyle = grease;
  g.fillRect(0, 0, W, H);
  const greaseR = rg.createRadialGradient(W * 0.9, H * 0.85, 0, W * 0.9, H * 0.85, W * 0.25);
  greaseR.addColorStop(0, gray(110));
  greaseR.addColorStop(1, "rgba(0,0,0,0)");
  rg.fillStyle = greaseR;
  rg.fillRect(0, 0, W, H);
  speck(g, W, H, r, 70, ["#7a5a2a", "#5a4020"], [0.5, 1.6], 0.35);
  // rejunte encardido mais escuro embaixo (água da pia)
  const low = g.createLinearGradient(0, H * 0.75, 0, H);
  low.addColorStop(0, "rgba(40,34,24,0)");
  low.addColorStop(1, "rgba(40,34,24,.3)");
  g.fillStyle = low;
  g.fillRect(0, H * 0.75, W, H * 0.25);
  return { color: c, height: hc, rough: rc, strength: 2.2 };
}

/** Napa vermelha do assento: grão miúdo, brilho gasto no meio, um rasgo remendado com fita. */
export function vinyl(seed: number, tone = "#7a1f1a", tape = true): PbrCanvases {
  const r = rng(seed);
  const S = 512;
  const [[c, g], [hc, hg], [rc, rg]] = base(S, [tone, gray(128), gray(110)]);
  speck(hg, S, S, r, 9000, [gray(150), gray(105)], [0.6, 1.6]);
  clouds(g, S, S, r, { alpha: 0.25, color: "30,6,4", cells: 4 });
  const worn = rg.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.4);
  worn.addColorStop(0, gray(60));
  worn.addColorStop(1, "rgba(0,0,0,0)");
  rg.fillStyle = worn;
  rg.fillRect(0, 0, S, S);
  const shine = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.38);
  shine.addColorStop(0, "rgba(160,80,60,.25)");
  shine.addColorStop(1, "rgba(160,80,60,0)");
  g.fillStyle = shine;
  g.fillRect(0, 0, S, S);
  if (tape) {
    // rasgo com espuma amarela e a fita crepe por cima, meio solta
    g.fillStyle = "#d8c27a";
    g.beginPath();
    g.ellipse(S * 0.62, S * 0.4, 40, 9, 0.5, 0, Math.PI * 2);
    g.fill();
    hg.fillStyle = gray(90);
    hg.beginPath();
    hg.ellipse(S * 0.62, S * 0.4, 40, 9, 0.5, 0, Math.PI * 2);
    hg.fill();
    g.save();
    g.translate(S * 0.6, S * 0.42);
    g.rotate(0.45);
    g.fillStyle = "rgba(214,196,150,.92)";
    g.fillRect(-60, -14, 120, 28);
    rg.save();
    rg.translate(S * 0.6, S * 0.42);
    rg.rotate(0.45);
    rg.fillStyle = gray(220);
    rg.fillRect(-60, -14, 120, 28);
    rg.restore();
    hg.save();
    hg.translate(S * 0.6, S * 0.42);
    hg.rotate(0.45);
    hg.fillStyle = gray(150);
    hg.fillRect(-60, -14, 120, 28);
    hg.restore();
    g.restore();
  }
  return { color: c, height: hc, rough: rc, strength: 1.2 };
}

/* ------------------------------------------------------------------ desenhos de cor (rótulos, pano, papel) */

/** Pano de prato de saco alvejado: barrado listrado, bainha, uma mancha de café e o "seg" bordado. */
export const drawDishTowel: Draw = (g, w, h) => {
  g.fillStyle = "#e9e3d3";
  g.fillRect(0, 0, w, h);
  // trama
  for (let x = 0; x < w; x += 2) {
    g.fillStyle = `rgba(150,140,120,${0.06 + (x % 6 === 0 ? 0.05 : 0)})`;
    g.fillRect(x, 0, 1, h);
  }
  for (let y = 0; y < h; y += 2) {
    g.fillStyle = "rgba(150,140,120,.05)";
    g.fillRect(0, y, w, 1);
  }
  // barrado listrado nas duas pontas (a da frente pendurada é a que se vê) e um xadrez fino no meio
  for (const y0 of [0.04, 0.16, 0.78, 0.9]) {
    g.fillStyle = "#a3322a";
    g.fillRect(0, h * y0, w, h * 0.035);
    g.fillStyle = "#2d4a7a";
    g.fillRect(0, h * (y0 + 0.045), w, h * 0.016);
  }
  for (let x = 0; x < w; x += w / 12) {
    g.fillStyle = "rgba(163,50,42,.18)";
    g.fillRect(x, h * 0.25, w / 48, h * 0.5);
  }
  g.strokeStyle = "#a3322a";
  g.lineWidth = Math.max(1, w * 0.006);
  g.font = `italic ${h * 0.07}px "Segoe Script", "Comic Sans MS", cursive`;
  g.fillStyle = "#a3322a";
  g.textAlign = "center";
  g.fillText("segunda", w * 0.6, h * 0.78);
};

/** Lata de mantimento de folha pintada (o conjunto da copa): fundo creme, faixa vermelha, a palavra. */
export const canisterDraw = (word: string, band: string): Draw => (g, w, h) => {
  g.fillStyle = "#e6dcc0";
  g.fillRect(0, 0, w, h);
  g.fillStyle = band;
  g.fillRect(0, h * 0.18, w, h * 0.12);
  g.fillRect(0, h * 0.74, w, h * 0.06);
  g.fillStyle = "#2a1a12";
  g.font = `bold ${h * 0.2}px Georgia, serif`;
  g.textAlign = "center";
  // a palavra aparece duas vezes na volta (frente e verso)
  for (const x of [0.25, 0.75]) g.fillText(word, w * x, h * 0.58);
  // florzinhas do decalque
  for (let i = 0; i < 8; i++) {
    const x = ((i + 0.5) / 8) * w;
    g.fillStyle = i % 2 ? "#3a6a3a" : band;
    g.beginPath();
    g.arc(x, h * 0.67, h * 0.018, 0, Math.PI * 2);
    g.fill();
  }
  // gasto onde a mão segura
  g.fillStyle = "rgba(120,100,70,.25)";
  g.fillRect(w * 0.18, h * 0.35, w * 0.14, h * 0.35);
};

/** Café Serra: lata vermelha de pó de café (a interativa). */
export const drawCoffeeTin: Draw = (g, w, h) => {
  g.fillStyle = "#a8231b";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#e9d8a0";
  g.fillRect(0, h * 0.3, w, h * 0.38);
  g.fillStyle = "#3a1a10";
  g.font = `bold ${h * 0.17}px Georgia, serif`;
  g.textAlign = "center";
  for (const x of [0.25, 0.75]) {
    g.fillText("CAFÉ", w * x, h * 0.48);
    g.font = `${h * 0.08}px Georgia, serif`;
    g.fillText("SERRA · torrado e moído", w * x, h * 0.6);
    g.font = `bold ${h * 0.17}px Georgia, serif`;
  }
  g.fillStyle = "#d8b860";
  g.fillRect(0, h * 0.08, w, h * 0.02);
  g.fillRect(0, h * 0.9, w, h * 0.02);
  g.fillStyle = "rgba(40,20,10,.25)";
  g.fillRect(w * 0.6, h * 0.3, w * 0.08, h * 0.4);
};

/** Calendário de folhinha da mercearia: abril de 2005, o 12 riscado à caneta. */
export const drawCalendar: Draw = (g, w, h) => {
  g.fillStyle = "#efe7d2";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#7a1c18";
  g.fillRect(0, 0, w, h * 0.22);
  g.fillStyle = "#f1ead6";
  g.font = `bold ${h * 0.09}px Georgia, serif`;
  g.textAlign = "center";
  g.fillText("ABRIL  2005", w / 2, h * 0.14);
  g.fillStyle = "#2a2622";
  g.font = `${h * 0.045}px Georgia, serif`;
  ["D", "S", "T", "Q", "Q", "S", "S"].forEach((d, i) => g.fillText(d, ((i + 0.5) / 7) * w, h * 0.3));
  for (let day = 1; day <= 30; day++) {
    const cell = day + 4;
    const col = cell % 7;
    const row = Math.floor(cell / 7);
    const x = ((col + 0.5) / 7) * w;
    const y = h * (0.38 + row * 0.11);
    g.fillStyle = col === 0 ? "#9a2a20" : "#2a2622";
    g.fillText(String(day), x, y);
    if (day === 12) {
      g.strokeStyle = "#1a2a6a";
      g.lineWidth = h * 0.006;
      g.beginPath();
      g.ellipse(x, y - h * 0.015, w * 0.05, h * 0.035, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.fillStyle = "#3a2a1a";
  g.font = `${h * 0.035}px Georgia, serif`;
  g.fillText("Mercearia Santa Rita · Vale das Águas", w / 2, h * 0.96);
  // amarelado e furo do prego
  const age = g.createLinearGradient(0, 0, w, h);
  age.addColorStop(0, "rgba(160,130,60,.12)");
  age.addColorStop(1, "rgba(160,130,60,.25)");
  g.fillStyle = age;
  g.fillRect(0, 0, w, h);
};

/** A tampa do pote de ração, com "hoje" a lápis. */
export const drawFeedLid: Draw = (g, w, h) => {
  g.fillStyle = "#c9c2b0";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#4a4a4a";
  g.font = `italic ${h * 0.3}px "Segoe Script", "Comic Sans MS", cursive`;
  g.textAlign = "center";
  g.fillText("hoje", w / 2, h * 0.6);
};

/** A plaquinha da geladeira (marca inventada, cromo e esmalte vermelho). */
export const drawFridgeBadge: Draw = (g, w, h) => {
  g.fillStyle = "#b8b8b4";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#8a1a16";
  g.fillRect(w * 0.04, h * 0.12, w * 0.92, h * 0.76);
  g.fillStyle = "#efe6d0";
  g.font = `italic bold ${h * 0.55}px Georgia, serif`;
  g.textAlign = "center";
  g.fillText("Polar", w / 2, h * 0.7);
};

/** O vidro do forno: escuro, com a gordura cozida nas bordas. */
export const drawOvenGlass: Draw = (g, w, h) => {
  g.fillStyle = "#0c0b0a";
  g.fillRect(0, 0, w, h);
  const grd = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.6);
  grd.addColorStop(0, "rgba(60,40,20,0)");
  grd.addColorStop(1, "rgba(90,60,25,.8)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
};

/** O pano do coador: algodão cru tingido de café de baixo para cima. */
export const drawFilterCloth: Draw = (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, "#d8c9a0");
  grd.addColorStop(0.45, "#a2784a");
  grd.addColorStop(1, "#3a2010");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 2) {
    g.fillStyle = "rgba(60,40,20,.08)";
    g.fillRect(x, 0, 1, h);
  }
};
