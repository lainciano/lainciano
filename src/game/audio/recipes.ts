import type { SurfaceMaterial } from "../world/surfaces";
import type { FootstepParams } from "./footsteps";
import type { GameSfxName } from "./types";

/**
 * Receitas dos sons do jogo (dados puros, testáveis sem AudioContext). PLACEHOLDER procedural: cada receita é um
 * PONTO DE TROCA para o som real do dono (veja `game-audio.ts`, `SAMPLE_SLOTS`).
 */

export type GameTone = {
  freq: number;
  dur: number;
  type: OscillatorType;
  gain: number;
  delay?: number;
  /** Frequência final do glissando (exponencial). */
  glideTo?: number;
  /** Passa-baixa depois do oscilador (suaviza o dente de serra do rangido). */
  lowpass?: number;
};

export type GameBurst = {
  filter: BiquadFilterType;
  freq: number;
  q?: number;
  gain: number;
  dur: number;
  delay?: number;
  /** Subida em segundos (0 = estalo seco). */
  attack?: number;
  /** Frequência final do filtro. */
  glideTo?: number;
};

export type Recipe = { tones?: GameTone[]; bursts?: GameBurst[] };

/** Teto de ganho de pico de qualquer receita (antes do volume): nada estoura o master. */
export const RECIPE_PEAK_MAX = 0.4;

/** Passo: estalo de ruído filtrado + um baque grave (peso) + rangido, se a tábua for solta. */
export function stepRecipe(p: FootstepParams, scale = 1): Recipe {
  const s = Math.min(2, Math.max(0.1, Number.isFinite(scale) ? scale : 1));
  const recipe: Recipe = {
    bursts: [{ filter: "bandpass", freq: p.filter, q: p.q, gain: p.gain * s, dur: p.dur, attack: 0.004 }],
    tones: [{ freq: 90, glideTo: 55, dur: p.dur * 1.3, type: "sine", gain: p.gain * 0.55 * s }],
  };
  if (p.creak) recipe.tones!.push({ freq: p.creak.from, glideTo: p.creak.to, dur: p.creak.dur, type: "sawtooth", gain: p.creak.gain * s, delay: 0.02, lowpass: 700 });
  return recipe;
}

/** Timbre do material de um objeto: filtro do ruído e duração-base. */
const MATERIAL: Record<SurfaceMaterial, { filter: number; q: number; dur: number; ring?: number }> = {
  granilite: { filter: 1500, q: 1, dur: 0.08 },
  tapete: { filter: 380, q: 0.5, dur: 0.1 },
  madeira: { filter: 800, q: 1.4, dur: 0.1 },
  "tabua-solta": { filter: 650, q: 2, dur: 0.11 },
  metal: { filter: 2400, q: 3, dur: 0.14, ring: 1850 },
  papel: { filter: 3300, q: 0.6, dur: 0.07 },
  vidro: { filter: 3600, q: 4, dur: 0.1, ring: 2900 },
  tecido: { filter: 480, q: 0.5, dur: 0.1 },
  ceramica: { filter: 2000, q: 1.6, dur: 0.09, ring: 1300 },
};

/** Ruído de objeto: pegar é leve e curto; largar é pesado (baque); bater são dois toques secos e abafados. */
export function objectRecipe(material: SurfaceMaterial, kind: "pick" | "drop" | "knock"): Recipe {
  const m = MATERIAL[material];
  const ring = m.ring ? [{ freq: m.ring, dur: 0.18, type: "sine" as const, gain: 0.025 }] : [];
  if (kind === "pick") return { bursts: [{ filter: "bandpass", freq: m.filter, q: m.q, gain: 0.07, dur: m.dur, attack: 0.012 }], tones: ring.map((t) => ({ ...t, gain: t.gain * 0.5 })) };
  if (kind === "drop") {
    return {
      bursts: [{ filter: "bandpass", freq: m.filter * 0.8, q: m.q, gain: 0.16, dur: m.dur * 1.4, attack: 0.003 }],
      tones: [{ freq: 110, glideTo: 60, dur: 0.14, type: "sine", gain: 0.12 }, ...ring],
    };
  }
  const hit = (delay: number, gain: number): GameBurst => ({ filter: "lowpass", freq: Math.min(m.filter, 900), q: 0.8, gain, dur: 0.07, delay, attack: 0.002 });
  return {
    bursts: [hit(0, 0.2), hit(0.17, 0.16)],
    tones: [{ freq: 130, glideTo: 80, dur: 0.1, type: "sine", gain: 0.12 }, { freq: 130, glideTo: 80, dur: 0.1, type: "sine", gain: 0.1, delay: 0.17 }],
  };
}

/** Gerador fixo (mulberry32) para as receitas feitas de muitos estalos: o desenho é sempre o mesmo, o ruído não. */
function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRINTER: Recipe = (() => {
  const r = seeded(44);
  const bursts: GameBurst[] = [];
  // ~2 s de cabeçote: martelos em grupos (as letras), com respiros curtos entre as palavras
  let t = 0.08;
  while (t < 1.9) {
    const word = 3 + Math.floor(r() * 6);
    for (let i = 0; i < word && t < 1.9; i++) {
      bursts.push({ filter: "bandpass", freq: 2300 + r() * 1300, q: 3.5, gain: 0.09 + r() * 0.06, dur: 0.01 + r() * 0.008, delay: t, attack: 0.001 });
      t += 0.028 + r() * 0.01;
    }
    t += 0.05 + r() * 0.06;
  }
  // o carro correndo e voltando
  bursts.push({ filter: "bandpass", freq: 900, glideTo: 650, q: 1.2, gain: 0.07, dur: 1.9, attack: 0.08 });
  // a linha nova: baque do rolo e três dentes da catraca
  bursts.push({ filter: "lowpass", freq: 320, gain: 0.22, dur: 0.08, delay: 2.0, attack: 0.002 });
  for (const d of [2.04, 2.08, 2.12]) bursts.push({ filter: "bandpass", freq: 1900, q: 5, gain: 0.08, dur: 0.015, delay: d, attack: 0.001 });
  return { bursts, tones: [{ freq: 96, dur: 1.95, type: "sawtooth", gain: 0.04, lowpass: 600 }] };
})();

/** Sons nomeados do puzzle da sala cinza. */
/** Sons do Episódio 1 (T5d, PLACEHOLDER procedural; o dono grava e troca pelo `overrides`). */
const EP1_SFX = {
  // um latido: ataque rouco e a vogal descendo, duas vezes de leve
  latido: {
    bursts: [
      { filter: "bandpass", freq: 900, q: 1.2, gain: 0.22, dur: 0.16, attack: 0.008, glideTo: 520 },
      { filter: "bandpass", freq: 1800, q: 2, gain: 0.08, dur: 0.09, attack: 0.004 },
    ],
    tones: [{ freq: 420, glideTo: 260, dur: 0.18, type: "sawtooth", gain: 0.06, lowpass: 1200 }],
  },
  // gaveta de madeira correndo no trilho
  gaveta: { bursts: [{ filter: "bandpass", freq: 700, glideTo: 420, q: 0.8, gain: 0.12, dur: 0.6, attack: 0.04 }, { filter: "lowpass", freq: 500, gain: 0.12, dur: 0.06, delay: 0.6, attack: 0.002 }] },
  // roda do cadeado: clique de catraca
  roda: { bursts: [{ filter: "bandpass", freq: 3100, q: 6, gain: 0.08, dur: 0.018, attack: 0.001 }], tones: [{ freq: 1400, dur: 0.02, type: "square", gain: 0.012, lowpass: 2500 }] },
  // portinhola do relógio: dobradiça de latão e o vidro tilintando
  portinhola: { bursts: [{ filter: "bandpass", freq: 1300, glideTo: 900, q: 3, gain: 0.08, dur: 0.35, attack: 0.03 }], tones: [{ freq: 2900, dur: 0.3, type: "sine", gain: 0.02, delay: 0.3 }] },
  // a chaleira cantando (ref. do dono, 07/12): a água ferve embaixo, o vapor começa soprado e vira assobio que sobe,
  // com o 2º harmônico e um pouco de batimento (dois assobios quase iguais)
  chaleira: {
    bursts: [
      { filter: "lowpass", freq: 380, gain: 0.05, dur: 3.4, attack: 0.3 },
      { filter: "bandpass", freq: 1500, glideTo: 2350, q: 22, gain: 0.16, dur: 3.4, attack: 1.3 },
      { filter: "bandpass", freq: 1530, glideTo: 2390, q: 30, gain: 0.08, dur: 3.2, attack: 1.6, delay: 0.15 },
      { filter: "bandpass", freq: 3000, glideTo: 4700, q: 18, gain: 0.04, dur: 3.2, attack: 1.8, delay: 0.2 },
      { filter: "highpass", freq: 5000, gain: 0.02, dur: 3.4, attack: 1.2 },
    ],
  },
  // fósforo riscado e a chama pegando
  fosforo: { bursts: [{ filter: "highpass", freq: 2500, gain: 0.16, dur: 0.12, attack: 0.002 }, { filter: "lowpass", freq: 900, gain: 0.08, dur: 0.5, delay: 0.1, attack: 0.08 }] },
  // água despejada (filtro, tigela, coar)
  agua: { bursts: [{ filter: "bandpass", freq: 1100, glideTo: 1600, q: 0.6, gain: 0.1, dur: 1.2, attack: 0.08 }] },
  // a fita da secretária: botão, motor e chiado
  fita: { bursts: [{ filter: "bandpass", freq: 2000, q: 4, gain: 0.08, dur: 0.03, attack: 0.001 }, { filter: "highpass", freq: 5000, gain: 0.02, dur: 0.8, delay: 0.05, attack: 0.1 }], tones: [{ freq: 110, dur: 0.8, type: "sawtooth", gain: 0.015, lowpass: 400, delay: 0.05 }] },
  // impressora matricial imprimindo uma linha (ref. do dono, 07/12): o cabeçote martela em rajada, o motor do carro
  // zune e, no fim, o rolo puxa o papel com a catraca
  impressora: PRINTER,
  // campainha de balcão (ref. do dono, 07/12, "tire o sustain/reverb"): golpe seco no sino pequeno, parciais
  // inarmônicas curtas, sem cauda
  campainha: {
    bursts: [{ filter: "highpass", freq: 5200, gain: 0.07, dur: 0.012, attack: 0.001 }],
    tones: [
      { freq: 2650, dur: 0.42, type: "sine", gain: 0.08 },
      { freq: 3990, dur: 0.24, type: "sine", gain: 0.03 },
      { freq: 7180, dur: 0.11, type: "sine", gain: 0.018 },
      { freq: 1325, dur: 0.18, type: "triangle", gain: 0.012 },
    ],
  },
  // o tique do relógio alto (madeira e escape)
  tique: { bursts: [{ filter: "bandpass", freq: 1600, q: 6, gain: 0.06, dur: 0.02, attack: 0.001 }], tones: [{ freq: 330, glideTo: 260, dur: 0.04, type: "triangle", gain: 0.02 }] },
} satisfies Partial<Record<GameSfxName, Recipe>>;

export const GAME_SFX: Record<GameSfxName, Recipe> = {
  ...EP1_SFX,
  // porta trancada: a maçaneta chocalha duas vezes
  knock: {
    bursts: [
      { filter: "bandpass", freq: 1900, q: 3, gain: 0.12, dur: 0.05, attack: 0.002 },
      { filter: "bandpass", freq: 1700, q: 3, gain: 0.1, dur: 0.05, delay: 0.09, attack: 0.002 },
      { filter: "lowpass", freq: 700, gain: 0.14, dur: 0.07, delay: 0.2, attack: 0.002 },
    ],
    tones: [{ freq: 120, glideTo: 70, dur: 0.12, type: "sine", gain: 0.12, delay: 0.2 }],
  },
  // chave achada: tilintar metálico curto
  key: {
    bursts: [{ filter: "highpass", freq: 3500, gain: 0.07, dur: 0.05, attack: 0.002 }],
    tones: [
      { freq: 2350, dur: 0.22, type: "sine", gain: 0.05 },
      { freq: 3170, dur: 0.18, type: "sine", gain: 0.035, delay: 0.045 },
      { freq: 1880, dur: 0.26, type: "sine", gain: 0.03, delay: 0.09 },
    ],
  },
  // porta destrancada: clique da lingueta, volta do tambor e baque do trinco
  unlock: {
    bursts: [
      { filter: "bandpass", freq: 2600, q: 4, gain: 0.14, dur: 0.035, attack: 0.001 },
      { filter: "bandpass", freq: 2000, q: 4, gain: 0.12, dur: 0.04, delay: 0.14, attack: 0.001 },
      { filter: "lowpass", freq: 600, gain: 0.16, dur: 0.1, delay: 0.3, attack: 0.002 },
    ],
    tones: [{ freq: 100, glideTo: 60, dur: 0.16, type: "sine", gain: 0.14, delay: 0.3 }],
  },
  // porta forçada: a madeira estala e a folha geme antes de ceder
  force: {
    bursts: [
      { filter: "lowpass", freq: 900, glideTo: 220, gain: 0.3, dur: 0.55, attack: 0.02 },
      { filter: "bandpass", freq: 2200, q: 2, gain: 0.2, dur: 0.06, delay: 0.5, attack: 0.001 },
    ],
    tones: [
      { freq: 160, glideTo: 70, dur: 0.6, type: "sawtooth", gain: 0.07, lowpass: 600 },
      { freq: 85, glideTo: 45, dur: 0.35, type: "sine", gain: 0.22, delay: 0.5 },
    ],
  },
  // clique de roda de cadeado / tique do relógio (placeholder, B21 troca)
  tick: {
    bursts: [{ filter: "bandpass", freq: 2400, q: 5, gain: 0.1, dur: 0.02, attack: 0.001 }],
    tones: [{ freq: 520, glideTo: 380, dur: 0.05, type: "square", gain: 0.03, lowpass: 1400 }],
  },
  // dar corda: catraca de cinco cliques que sobem (placeholder, B21 troca)
  wind: {
    bursts: [0, 0.12, 0.24, 0.36, 0.48].map((delay, i) => ({ filter: "bandpass" as const, freq: 1500 + i * 220, q: 4, gain: 0.09, dur: 0.03, delay, attack: 0.001 })),
    tones: [{ freq: 180, glideTo: 260, dur: 0.55, type: "sawtooth", gain: 0.03, lowpass: 700 }],
  },
  // a chave entra na fechadura e gira (fallback da gravação do dono `chave/entra`+`gira`)
  "chave-porta": {
    bursts: [
      { filter: "bandpass", freq: 3200, glideTo: 2400, q: 2, gain: 0.05, dur: 0.6, attack: 0.05 },
      { filter: "bandpass", freq: 2400, q: 4, gain: 0.12, dur: 0.04, delay: 1.7, attack: 0.001 },
      { filter: "lowpass", freq: 600, gain: 0.16, dur: 0.1, delay: 1.85, attack: 0.002 },
    ],
    tones: [{ freq: 100, glideTo: 60, dur: 0.16, type: "sine", gain: 0.12, delay: 1.85 }],
  },
  // a chave entra, força, não gira e sai (fallback de `chave/entra`+`sai`)
  "chave-nao-gira": {
    bursts: [
      { filter: "bandpass", freq: 3200, glideTo: 2400, q: 2, gain: 0.05, dur: 0.6, attack: 0.05 },
      { filter: "bandpass", freq: 1900, q: 3, gain: 0.09, dur: 0.05, delay: 1.2, attack: 0.002 },
      { filter: "bandpass", freq: 1700, q: 3, gain: 0.08, dur: 0.05, delay: 1.32, attack: 0.002 },
      { filter: "bandpass", freq: 2800, glideTo: 3400, q: 2, gain: 0.04, dur: 0.35, delay: 1.9, attack: 0.03 },
    ],
  },
  // celular vibrando no balcão: três zumbidos curtos de motorzinho sobre o tampo (placeholder, B21 troca)
  buzz: {
    bursts: [{ filter: "bandpass", freq: 1500, q: 2, gain: 0.06, dur: 0.12, attack: 0.004 }, { filter: "bandpass", freq: 1500, q: 2, gain: 0.06, dur: 0.12, delay: 0.25, attack: 0.004 }, { filter: "bandpass", freq: 1500, q: 2, gain: 0.06, dur: 0.12, delay: 0.5, attack: 0.004 }],
    tones: [
      { freq: 170, dur: 0.14, type: "sawtooth", gain: 0.05, lowpass: 700 },
      { freq: 170, dur: 0.14, type: "sawtooth", gain: 0.05, lowpass: 700, delay: 0.25 },
      { freq: 170, dur: 0.14, type: "sawtooth", gain: 0.05, lowpass: 700, delay: 0.5 },
    ],
  },
};

/** Clique da lanterna: estalo agudo seco e um "tec" curto. */
export const FLASH_CLICK: Recipe = {
  bursts: [{ filter: "highpass", freq: 3000, gain: 0.1, dur: 0.018, attack: 0.001 }],
  tones: [{ freq: 1900, glideTo: 900, dur: 0.025, type: "square", gain: 0.03 }],
};

/** Tecla do celular: plástico que cede (clique abafado) com um "thock" curto; teclas diferentes soam diferentes. */
export function phoneKeyRecipe(key: string): Recipe {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const pitch = 0.92 + (h % 9) * 0.02;
  return {
    bursts: [{ filter: "bandpass", freq: 2300 * pitch, q: 1.4, gain: 0.07, dur: 0.022, attack: 0.001 }],
    tones: [{ freq: 520 * pitch, glideTo: 380, dur: 0.035, type: "triangle", gain: 0.035 }],
  };
}

/**
 * Papel aberto no leitor (ref. do dono, 07/12): a folha desliza (dois sopros) e estala nas dobras, uma dúzia de
 * estalinhos secos de alturas diferentes.
 */
export const PAPER_RUSTLE: Recipe = (() => {
  const r = seeded(7);
  const bursts: GameBurst[] = [
    { filter: "bandpass", freq: 3400, glideTo: 2400, q: 0.7, gain: 0.06, dur: 0.22, attack: 0.05 },
    { filter: "bandpass", freq: 4200, glideTo: 3000, q: 0.8, gain: 0.05, dur: 0.18, delay: 0.24, attack: 0.04 },
  ];
  for (let i = 0; i < 13; i++) {
    bursts.push({ filter: "bandpass", freq: 1800 + r() * 4800, q: 1.2 + r(), gain: 0.03 + r() * 0.05, dur: 0.008 + r() * 0.03, delay: 0.02 + r() * 0.5, attack: 0.001 });
  }
  return { bursts };
})();

/**
 * Zumbido da lâmpada (ref. do dono, 07/12: lâmpada fluorescente): a rede brasileira é de 60 Hz, então o tubo vibra em
 * 120 Hz e seus harmônicos; por cima, o chiado do reator (uma serra de 120 Hz num passa-faixa).
 */
export const HUM = {
  /** Frequências (Hz) e ganho relativo de cada harmônico. */
  partials: [
    { freq: 120, gain: 1 },
    { freq: 240, gain: 0.6 },
    { freq: 360, gain: 0.35 },
    { freq: 480, gain: 0.2 },
    { freq: 720, gain: 0.1 },
  ],
  /** O chiado do reator: serra de 120 Hz num passa-faixa agudo (ganho relativo aos harmônicos). */
  buzz: { freq: 120, band: 2200, q: 0.9, gain: 0.22 },
  /** Ganho total por nível: a calma fica abaixo de 0,02 (tom de sala, não música). */
  level: { calm: 0.011, tension: 0.026 },
  /** Passa-baixa por nível (a tensão abafa e engrossa). */
  cutoff: { calm: 3200, tension: 1400 },
  /** Respiração lenta do zumbido (Hz e profundidade relativa). */
  tremolo: { rate: 0.23, depth: 0.18 },
  /** Constante de tempo (s) das mudanças de nível e do fade de entrada/saída. */
  tau: 0.8,
  /** Sub-grave que só existe na tensão (sino do cômodo "respirando"). */
  sub: { freq: 52, gain: { calm: 0, tension: 0.02 } },
} as const;

/** Pico de ganho de uma receita (maior ganho de tom/ruído, sem somar). */
export function recipePeak(r: Recipe): number {
  return Math.max(0, ...(r.tones ?? []).map((t) => t.gain), ...(r.bursts ?? []).map((b) => b.gain));
}
