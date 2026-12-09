// CriptaOS 2.5: o sistema da portaria do Hotel das Águas, desenhado num canvas 4:3 que vira
// a imagem do tubo. Textos são RASCUNHO (os finais são do dono).
export const OSW = 1024;
export const OSH = 768;

const C = { poco: "#0a0605", osso: "#ece4d6", sangue: "#c0230f", sangueT: "#dd6f5a", cinza: "#a08769", apagado: "#6f5a45" };
const MENU = '"Barlow Condensed","Roboto Condensed","Arial Narrow",sans-serif';
const MONO = '"JetBrains Mono",ui-monospace,"DejaVu Sans Mono",monospace';
const SERIF = '"Instrument Serif","Iowan Old Style",Georgia,serif';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k) => 1 - (1 - clamp(k)) ** 3;
const two = (n) => String(n).padStart(2, "0");
const hhmm = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const DAYS = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const MONTHS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const greeting = (h) => (h < 5 ? "Boa madrugada." : h < 12 ? "Bom dia." : h < 18 ? "Boa tarde." : "Boa noite.");

export const ITEMS = [
  { id: "site", key: "1", label: "ver o site", desc: "o portfólio de lainciano · trabalhos, textos, contato" },
  { id: "jogo", key: "2", label: "jogar Pernoite", desc: "assumir a portaria do hotel · noite 7" },
];
const POOL = [
  "goteira no corredor: balde cheio",
  "elevador parado no 2º andar",
  "quarto 207: luz apagada",
  "quarto 207: luz acesa",
  "porta da rua: trancada",
  "relógio do saguão: parado",
  "janela dos fundos bateu",
  "campainha. ninguém no balcão",
];

export function createOS({ scale = 1, compact = false, night = true, skipBoot = false } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = OSW * scale;
  canvas.height = OSH * scale;
  const g = canvas.getContext("2d");
  const ls = "letterSpacing" in g;

  // fundo: poço com linhas de gravura e o emblema do hotel (três águas) quase apagado
  const bg = document.createElement("canvas");
  bg.width = OSW;
  bg.height = OSH;
  {
    const b = bg.getContext("2d");
    b.fillStyle = "#0c0807";
    b.fillRect(0, 0, OSW, OSH);
    const rad = b.createRadialGradient(OSW * 0.3, OSH * 0.46, 40, OSW * 0.4, OSH * 0.5, OSW * 0.8);
    rad.addColorStop(0, "rgba(58,29,15,.5)");
    rad.addColorStop(0.5, "rgba(34,18,11,.3)");
    rad.addColorStop(1, "rgba(0,0,0,.4)");
    b.fillStyle = rad;
    b.fillRect(0, 0, OSW, OSH);
    b.fillStyle = "rgba(236,228,214,.022)";
    for (let y = 0; y < OSH; y += 4) b.fillRect(0, y, OSW, 1);
    b.strokeStyle = "rgba(236,228,214,.045)";
    b.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      b.beginPath();
      for (let x = 0; x <= 420; x += 6) {
        const y = 560 + k * 34 + Math.sin(x / 34 + k * 0.9) * 11;
        x ? b.lineTo(560 + x, y) : b.moveTo(560 + x, y);
      }
      b.stroke();
    }
  }

  const born = performance.now() / 1000;
  const st = {
    phase: skipBoot ? "desk" : "post",
    t0: born,
    deskAt: skipBoot ? born - 5 : 0,
    sel: 0,
    selAt: -9,
    key: false,
    cursor: { x: 0, y: 0, on: false, at: -9 },
    press: null,
    compact,
    msg: "pronto",
    log: [],
    nextLog: born + 26,
    last: 0,
    dirty: true,
  };
  const start = new Date();
  const ago = (min) => hhmm(new Date(start.getTime() - min * 60000));
  st.log.push({ at: -9, text: `${ago(63)}  campainha. ninguém no balcão` }, { at: -9, text: `${ago(41)}  quarto 207: luz acesa` }, { at: -9, text: `${ago(22)}  ronda do 2º andar: nada` }, { at: -9, text: `${ago(6)}  linha externa: sem sinal` });
  const since = ago(247);

  function text(str, x, y, { font, color = C.osso, align = "left", sp = 0, alpha = 1, glow = 0, glowColor } = {}) {
    if (alpha <= 0.003) return;
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.globalAlpha = clamp(alpha);
    if (ls) g.letterSpacing = `${sp}em`;
    if (glow > 0) {
      g.shadowColor = glowColor || color;
      g.shadowBlur = glow;
    }
    g.fillText(str, x, y);
    g.shadowBlur = 0;
    g.globalAlpha = 1;
  }
  const line = (x0, y, x1, a = 0.2) => {
    g.fillStyle = `rgba(236,228,214,${a})`;
    g.fillRect(x0, y, x1 - x0, 1);
  };

  /** Onde cada escolha está agora, em pontos do sistema. */
  function rects() {
    const c = st.compact;
    if (st.phase === "desk" || st.phase === "run") {
      return c
        ? [{ x: 30, y: 318, w: 964, h: 168 }, { x: 30, y: 500, w: 964, h: 168 }]
        : [{ x: 40, y: 262, w: 540, h: 124 }, { x: 40, y: 396, w: 540, h: 124 }];
    }
    return c
      ? [{ x: 30, y: 560, w: 470, h: 130 }, { x: 524, y: 560, w: 470, h: 130 }]
      : [{ x: 48, y: 668, w: 236, h: 54 }, { x: 300, y: 668, w: 300, h: 54 }];
  }

  function bootChoices(now) {
    const c = st.compact;
    const r = rects();
    if (!c) text("ENTRAR SEM ESPERAR", 56, 656, { font: `400 12px ${MONO}`, color: C.cinza, sp: 0.14 });
    ITEMS.forEach((it, i) => {
      const on = st.sel === i;
      const b = r[i];
      g.strokeStyle = on ? "rgba(236,228,214,.85)" : "rgba(236,228,214,.3)";
      g.lineWidth = 1;
      g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
      if (on) {
        g.fillStyle = C.sangue;
        g.fillRect(b.x, b.y, c ? 8 : 5, b.h);
      }
      const label = c ? it.label.toUpperCase() : `[${it.key}]  ${it.label.toUpperCase()}`;
      text(label, b.x + b.w / 2, b.y + b.h / 2 + (c ? 20 : 8), { font: `500 ${c ? 56 : 23}px ${MENU}`, color: C.osso, alpha: on ? 1 : 0.6, glow: on ? 10 : 0, align: "center", sp: 0.1 });
    });
    void now;
  }

  function drawPost(t) {
    const c = st.compact;
    const size = c ? 27 : 15;
    const step = c ? 42 : 25;
    const now = new Date();
    const mem = Math.round(clamp((t - 0.45) / 0.45) * 524288);
    const rows = c
      ? [[0.12, "CRIPTA BIOS v2.05"], [0.3, "(C) 2005 Cripta Sistemas"], [0.45, `Memória: ${mem}K${mem === 524288 ? " OK" : ""}`], [0.95, "Disco: HOTEL-AGUAS 37 GB"], [1.15, `Relógio: ${hhmm(now)}:${two(now.getSeconds())}`], [1.3, "Carregando CriptaOS 2.5…"]]
      : [
          [0.12, "CRIPTA BIOS v2.05 — (C) 2005 Cripta Sistemas"],
          [0.2, "Terminal de portaria · Hotel das Águas"],
          [0.3, ""],
          [0.3, "Processador principal ........ 2,40 GHz"],
          [0.45, `Memória ...................... ${mem}K${mem === 524288 ? " OK" : ""}`],
          [0.95, "IDE primário ................. HOTEL-AGUAS 37 GB"],
          [1.02, "Teclado ...................... OK"],
          [1.08, "Rede ......................... sem portadora"],
          [1.16, `Relógio do sistema ........... ${hhmm(now)}:${two(now.getSeconds())}`],
          [1.26, ""],
          [1.26, "Carregando CriptaOS 2.5…"],
        ];
    let y = c ? 90 : 76;
    for (const [at, s] of rows) {
      if (t >= at) text(s, c ? 40 : 56, y, { font: `400 ${size}px ${MONO}`, color: C.osso, alpha: 0.86 });
      y += step;
    }
    if (Math.floor(t * 5) % 2) {
      g.fillStyle = C.osso;
      g.fillRect(c ? 40 : 56, y - step + 8, size * 0.6, 3);
    }
  }

  function waves(cx, cy, w, alpha, k = 1) {
    g.strokeStyle = C.osso;
    g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = alpha * clamp(k * 3 - i * 0.8);
      g.beginPath();
      for (let x = -w / 2; x <= w / 2; x += 4) {
        const y = cy + i * 13 + Math.sin(x / 15 + i * 0.9) * 5;
        x === -w / 2 ? g.moveTo(cx + x, y) : g.lineTo(cx + x, y);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  function drawLogo(t) {
    const c = st.compact;
    const k = ease(t / 0.5);
    const cy = c ? 250 : 300;
    waves(OSW / 2, cy - (c ? 150 : 128), c ? 200 : 132, 0.9, t / 0.7);
    text("CriptaOS", OSW / 2, cy, { font: `400 ${c ? 150 : 112}px ${SERIF}`, align: "center", alpha: k, glow: 22 * (1 - k) + 6 });
    text("VERSÃO 2.5 · HOTEL DAS ÁGUAS · PORTARIA", OSW / 2, cy + (c ? 62 : 46), { font: `400 ${c ? 27 : 17}px ${MENU}`, color: C.cinza, align: "center", sp: 0.24, alpha: ease((t - 0.2) / 0.5) });
    const w = c ? 420 : 300;
    const p = clamp((t - 0.15) / 0.95);
    line(OSW / 2 - w / 2, cy + (c ? 118 : 92), OSW / 2 + w / 2, 0.18);
    g.fillStyle = C.sangue;
    g.fillRect(OSW / 2 - w / 2, cy + (c ? 117 : 91), w * (p < 0.6 ? p * 1.2 : 0.72 + (p - 0.6) * 0.7), 3);
  }

  function item(i, now, appear) {
    const c = st.compact;
    const it = ITEMS[i];
    const b = rects()[i];
    const on = st.sel === i;
    const k = on ? ease((now - st.selAt) / 0.22) : 1 - ease((now - st.selAt) / 0.3);
    const kk = st.selAt < 0 ? (on ? 1 : 0) : k;
    const hit = on ? Math.exp(-(now - st.selAt) * 7) : 0;
    const pressed = st.press && st.press.i === i ? now - st.press.at : -1;
    const blink = pressed >= 0 && pressed < 0.46 && (pressed < 0.12 || Math.floor(pressed * 9) % 2 === 0);
    const slide = (1 - appear) * 22;
    const x = b.x + (c ? 26 : 64) + kk * 12 - slide;
    const base = b.y + (c ? 112 : 74);
    let size = c ? 124 : 82;
    // se a fonte fina não chegou (rede), a de reserva é mais larga: encolhe até caber
    g.font = `300 ${size}px ${MENU}`;
    if (ls) g.letterSpacing = "0.045em";
    const wide = g.measureText(it.label.toUpperCase()).width;
    const room = b.w - (c ? 60 : 100);
    if (wide > room) size = Math.floor((size * room) / wide);
    if (blink) {
      g.fillStyle = C.osso;
      g.shadowColor = C.osso;
      g.shadowBlur = 26;
      g.fillRect(b.x, b.y + 4, b.w, b.h - 8);
      g.shadowBlur = 0;
    }
    // régua de sangue que cresce de cima
    if (kk > 0.01 && !blink) {
      g.fillStyle = C.sangue;
      g.shadowColor = C.sangue;
      g.shadowBlur = 16;
      const h = (b.h - 34) * kk;
      g.fillRect(b.x + (c ? 2 : 16), b.y + 17, c ? 7 : 4, h);
      g.shadowBlur = 0;
    }
    if (!c) text(`0${i + 1}`, b.x + 30 - slide, b.y + 38, { font: `400 14px ${MONO}`, color: blink ? C.poco : on ? C.sangueT : C.cinza, alpha: appear * (0.55 + kk * 0.45), sp: 0.08 });
    const color = blink ? C.poco : C.osso;
    text(it.label.toUpperCase(), x, base, { font: `300 ${size}px ${MENU}`, color, sp: 0.045, alpha: appear * (0.46 + kk * 0.54), glow: blink ? 0 : kk * 10 + hit * 30 });
    if (hit > 0.03 && !blink) text(it.label.toUpperCase(), x, base, { font: `300 ${size}px ${MENU}`, color, sp: 0.045, alpha: hit * 0.7, glow: 40 * hit });
    const chars = on ? Math.floor(clamp((now - st.selAt) / 0.5, 0, 1) * it.desc.length) : it.desc.length;
    const desc = st.selAt < 0 ? it.desc : it.desc.slice(0, on ? chars : it.desc.length);
    text(desc, x + 3, base + (c ? 40 : 28), { font: `400 ${c ? 25 : 15}px ${MONO}`, color: blink ? C.poco : on ? C.osso : C.cinza, alpha: appear * (0.5 + kk * 0.4) });
    if (on && st.key && !blink) {
      g.strokeStyle = "rgba(236,228,214,.55)";
      g.lineWidth = 1;
      const m = 10;
      for (const [cx, cy, sx, sy] of [[b.x, b.y, 1, 1], [b.x + b.w, b.y, -1, 1], [b.x, b.y + b.h, 1, -1], [b.x + b.w, b.y + b.h, -1, -1]]) {
        g.beginPath();
        g.moveTo(cx + sx * m, cy + 0.5 * sy);
        g.lineTo(cx + 0.5 * sx, cy + 0.5 * sy);
        g.lineTo(cx + 0.5 * sx, cy + sy * m);
        g.stroke();
      }
    }
  }

  function drawDesk(now) {
    const c = st.compact;
    const t = now - st.deskAt;
    const ap = (d) => ease((t - d) / 0.45);
    const d = new Date();
    const clock = `${hhmm(d)}:${two(d.getSeconds())}`;
    const hello = greeting(d.getHours());
    const turno = night ? "noite 7" : "véspera da noite 7";
    if (c) {
      text("CRIPTAOS 2.5", 34, 52, { font: `400 25px ${MONO}`, color: C.cinza, sp: 0.1, alpha: ap(0) });
      text(clock, 990, 52, { font: `400 25px ${MONO}`, align: "right", alpha: ap(0) });
      line(34, 72, 990, 0.2 * ap(0));
      text(hello, 30, 196, { font: `400 132px ${SERIF}`, alpha: ap(0.1) });
      text("HOTEL DAS ÁGUAS · PORTARIA", 36, 256, { font: `400 31px ${MENU}`, color: C.cinza, sp: 0.2, alpha: ap(0.2) });
      item(0, now, ap(0.3));
      item(1, now, ap(0.42));
      line(34, 696, 990, 0.2 * ap(0.5));
      text(`hóspedes: 0 · ${turno}`, 34, 738, { font: `400 25px ${MONO}`, color: C.osso, alpha: 0.7 * ap(0.5) });
      if (Math.floor(now * 2) % 2) {
        g.fillStyle = C.sangue;
        g.fillRect(972, 716, 16, 26);
      }
      return;
    }
    // barra de cima
    text("CRIPTAOS 2.5", 56, 33, { font: `500 14.5px ${MONO}`, sp: 0.14, alpha: ap(0) });
    text("HOTEL DAS ÁGUAS · PORTARIA · TERMINAL 01", 212, 33, { font: `400 14.5px ${MONO}`, color: C.cinza, sp: 0.14, alpha: ap(0) });
    text(`${DAYS[d.getDay()]} ${two(d.getDate())} ${MONTHS[d.getMonth()]}`, 850, 33, { font: `400 14.5px ${MONO}`, color: C.cinza, align: "right", sp: 0.14, alpha: ap(0) });
    text(clock, 968, 33, { font: `500 14.5px ${MONO}`, align: "right", sp: 0.1, alpha: ap(0) });
    line(56, 48, 968, 0.22 * ap(0));

    // saudação e escolhas
    text(hello, 54, 168, { font: `400 96px ${SERIF}`, alpha: ap(0.1) });
    text("NINGUÉM NA FILA · ESCOLHA POR ONDE ENTRAR", 58, 214, { font: `400 19px ${MENU}`, color: C.cinza, sp: 0.2, alpha: ap(0.22) });
    item(0, now, ap(0.32));
    item(1, now, ap(0.44));

    // estado
    const a = ap(0.5);
    const X0 = 648;
    const X1 = 968;
    const head = (s, y) => {
      text(s, X0, y, { font: `400 13px ${MONO}`, color: C.cinza, sp: 0.2, alpha: a });
      line(X0, y + 10, X1, 0.16 * a);
    };
    head("ESTADO", 112);
    const rows = [["hóspedes", "0"], ["quartos livres", "24 / 24"], ["chaves no quadro", "23 / 24", 1], ["portaria", turno], ["linha externa", "sem sinal"], ["chuva", `desde ${since}`]];
    rows.forEach(([k, v, hot], i) => {
      const y = 146 + i * 25;
      text(k, X0, y, { font: `400 14.5px ${MONO}`, color: C.osso, alpha: 0.62 * a });
      text(v, X1, y, { font: `400 14.5px ${MONO}`, color: hot ? C.sangueT : C.osso, align: "right", alpha: a });
      g.fillStyle = `rgba(236,228,214,${0.16 * a})`;
      const w0 = X0 + k.length * 8.8 + 10;
      const w1 = X1 - v.length * 8.8 - 10;
      for (let x = w0; x < w1; x += 7) g.fillRect(x, y - 2, 1.5, 1.5);
    });
    // quartos: três andares de oito; o 207 não devia estar aceso
    head("QUARTOS", 322);
    for (let f = 0; f < 3; f++) {
      text(`${3 - f}º`, X0, 362 + f * 31, { font: `400 12px ${MONO}`, color: C.cinza, alpha: a });
      for (let n = 0; n < 8; n++) {
        const x = X0 + 34 + n * 36;
        const y = 346 + f * 31;
        const hot = f === 1 && n === 6;
        if (hot) {
          const p = 0.55 + 0.45 * Math.sin(now * 2.4);
          g.fillStyle = C.sangue;
          g.globalAlpha = a * p;
          g.shadowColor = C.sangue;
          g.shadowBlur = 14;
          g.fillRect(x, y, 28, 22);
          g.shadowBlur = 0;
          g.globalAlpha = 1;
        } else {
          g.strokeStyle = `rgba(236,228,214,${0.3 * a})`;
          g.lineWidth = 1;
          g.strokeRect(x + 0.5, y + 0.5, 27, 21);
        }
      }
    }
    text("207 · luz acesa", X1, 452, { font: `400 13px ${MONO}`, color: C.sangueT, align: "right", alpha: a });
    // registro
    head("REGISTRO", 492);
    const rowsLog = st.log.slice(-5);
    rowsLog.forEach((l, i) => {
      const last = i === rowsLog.length - 1;
      const n = l.at < 0 ? l.text.length : Math.floor(clamp((now - l.at) * 34, 0, l.text.length));
      text(l.text.slice(0, n) + (last && n < l.text.length ? "▌" : ""), X0, 526 + i * 24, { font: `400 13.5px ${MONO}`, color: C.osso, alpha: (last ? 0.95 : 0.5) * a });
    });
    // rodapé
    line(56, 716, 968, 0.2 * a);
    text(st.msg, 56, 742, { font: `400 14px ${MONO}`, alpha: 0.9 * a });
    if (Math.floor(now * 2) % 2) {
      g.fillStyle = C.sangue;
      g.fillRect(62 + st.msg.length * 8.45, 730, 8, 14);
    }
    text("↑↓ ESCOLHER    ENTER ABRIR    S SOM", 512, 742, { font: `400 13px ${MONO}`, color: C.cinza, align: "center", sp: 0.12, alpha: a });
    text("© 2005 CRIPTA SISTEMAS", 968, 742, { font: `400 13px ${MONO}`, color: C.apagado, align: "right", sp: 0.12, alpha: a });
  }

  function drawRun(now) {
    const t = now - st.press.at;
    if (st.press.i === 0 || t < 0.42) return drawDesk(now);
    const k = ease((t - 0.42) / 0.6);
    const c = st.compact;
    waves(OSW / 2, OSH / 2 - (c ? 170 : 130), c ? 200 : 132, 0.8 * k);
    text("Bom turno.", OSW / 2, OSH / 2 + 10, { font: `400 ${c ? 160 : 120}px ${SERIF}`, align: "center", alpha: k, glow: 18 });
    text(`PERNOITE · PORTARIA · ${night ? "NOITE 7" : "VÉSPERA DA NOITE 7"} · ${hhmm(new Date())}`, OSW / 2, OSH / 2 + (c ? 80 : 62), { font: `400 ${c ? 29 : 19}px ${MENU}`, color: C.cinza, align: "center", sp: 0.24, alpha: k });
  }

  function cursor(now) {
    const { x, y, on, at } = st.cursor;
    if (!on || st.compact) return;
    const over = rects().some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    g.save();
    g.translate(x, y);
    g.globalAlpha = clamp(1.4 - (now - at) / 6, 0.35, 1);
    g.shadowColor = C.osso;
    g.shadowBlur = 8;
    g.fillStyle = over ? C.sangue : C.osso;
    g.strokeStyle = C.poco;
    g.lineWidth = 1.5;
    g.beginPath();
    // seta de sistema, com um dente: a "chave" do CriptaOS
    g.moveTo(0, 0);
    g.lineTo(0, 23);
    g.lineTo(5.5, 18);
    g.lineTo(9.5, 27);
    g.lineTo(13, 25.5);
    g.lineTo(9, 16.5);
    g.lineTo(16.5, 16.5);
    g.closePath();
    g.fill();
    g.shadowBlur = 0;
    g.stroke();
    g.restore();
  }

  function frame(now) {
    const t = now - st.t0;
    if (st.phase === "post" && t > 1.55) (st.phase = "logo"), (st.t0 = now);
    else if (st.phase === "logo" && t > 1.25) (st.phase = "desk"), (st.deskAt = now), (st.t0 = now);
    if (st.phase === "desk" && now > st.nextLog) {
      api.log(POOL[Math.floor(Math.random() * POOL.length)]);
      st.nextLog = now + 24 + Math.random() * 30;
    }
    const busy = st.phase !== "desk" || now - st.deskAt < 1.2 || now - st.selAt < 0.8 || st.press || now - st.cursor.at < 0.1 || st.log.some((l) => l.at > 0 && now - l.at < 2);
    if (!busy && !st.dirty && now - st.last < 0.2) return false;
    st.last = now;
    st.dirty = false;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(bg, 0, 0);
    if (st.phase === "post") drawPost(now - st.t0), bootChoices(now);
    else if (st.phase === "logo") drawLogo(now - st.t0), bootChoices(now);
    else if (st.phase === "run") drawRun(now);
    else drawDesk(now);
    cursor(now);
    return true;
  }

  const api = {
    canvas,
    frame,
    rects,
    get phase() {
      return st.phase;
    },
    get sel() {
      return st.sel;
    },
    get booting() {
      return st.phase === "post" || st.phase === "logo";
    },
    select(i, viaKey = false) {
      st.key = viaKey;
      if (i === st.sel) return (st.dirty = true), false;
      st.sel = i;
      st.selAt = performance.now() / 1000;
      return true;
    },
    setCursor(x, y, on) {
      if (on !== st.cursor.on || Math.abs(x - st.cursor.x) + Math.abs(y - st.cursor.y) > 0.3) st.cursor.at = performance.now() / 1000;
      st.cursor.x = x;
      st.cursor.y = y;
      st.cursor.on = on;
    },
    hit(x, y) {
      return rects().findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    },
    press(i) {
      const now = performance.now() / 1000;
      if (st.phase !== "desk") st.deskAt = now - 5;
      st.phase = "run";
      st.sel = i;
      st.press = { i, at: now };
      st.msg = i === 0 ? "abrindo o site…" : "iniciando turno…";
    },
    skipBoot() {
      if (api.booting) (st.phase = "desk"), (st.deskAt = performance.now() / 1000), (st.t0 = st.deskAt);
    },
    reset() {
      st.phase = "desk";
      st.press = null;
      st.msg = "pronto";
      st.deskAt = performance.now() / 1000 - 5;
      st.selAt = -9;
      st.dirty = true;
    },
    setCompact(v) {
      st.compact = v;
      st.dirty = true;
    },
    log(s) {
      st.log.push({ at: performance.now() / 1000, text: `${hhmm(new Date())}  ${s}` });
      if (st.log.length > 8) st.log.shift();
    },
    redraw() {
      st.dirty = true;
    },
    /** (Re)começa o boot agora: o relógio do sistema só anda quando o tubo liga. */
    begin(skip) {
      const now = performance.now() / 1000;
      st.t0 = now;
      st.phase = skip ? "desk" : "post";
      st.deskAt = skip ? now : 0;
      st.nextLog = now + 26;
      st.dirty = true;
    },
  };
  return api;
}
