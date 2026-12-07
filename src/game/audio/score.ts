import type { SoundZone } from "./zones";

/**
 * A trilha por sala (F6, pedido do dono em 06/12: "precisamos fazer a trilha sonora depois de cada sala"). Dados PUROS:
 * a partitura de cada zona em três estilos, para o dono escolher ouvindo (protótipo `scripts/trilha-prototipo`). O
 * motor (`music.ts`) só toca o que está aqui. PLACEHOLDER procedural: cada zona é um PONTO DE TROCA (`music:<zona>`
 * nas `loops` de `createGameAudio`) para os stems do dono.
 *
 * - `arquivo`: drone e pad lento com sinos esparsos (cada sala um acorde e um tamanho de sala).
 * - `salao`: um piano de salão longe, atrás das paredes, com fita gasta (o mesmo tema muda de sala em sala).
 * - `fita`: textura concreta: ruído afinado como coro, pulsos de relógio irregulares, inchaços ao contrário.
 */
export type MusicStyle = "arquivo" | "salao" | "fita";
export const MUSIC_STYLES: readonly MusicStyle[] = ["arquivo", "salao", "fita"];
/** O dono escolheu o salão (06/12). */
export const DEFAULT_STYLE: MusicStyle = "salao";

export type Cue = {
  /** Nota raiz (MIDI). */
  root: number;
  /** O acorde da sala, em semitons sobre a raiz. */
  chord: number[];
  /** Cauda do reverbo (s): o tamanho da sala. */
  reverb: number;
  /** Mistura molhada (0..1). */
  wet: number;
  /** Passa-baixa da sala (Hz): parede e distância. */
  cutoff: number;
  /** Eventos por minuto (sinos, frases, pulsos). */
  density: number;
  /** Nível relativo da sala (1 = portaria). */
  level: number;
  /** Tremolo lento (Hz; 0 = parado): o ônibus na estrada. */
  pulse?: number;
};

const CUES: Record<SoundZone, Cue> = {
  portaria: { root: 50, chord: [0, 3, 7, 14], reverb: 2.2, wet: 0.35, cutoff: 1400, density: 5, level: 1 },
  copa: { root: 46, chord: [0, 4, 7, 11, 14], reverb: 1.2, wet: 0.25, cutoff: 1800, density: 4, level: 0.85 },
  varanda: { root: 62, chord: [0, 7, 14], reverb: 0.6, wet: 0.15, cutoff: 3000, density: 3, level: 0.55 },
  onibus: { root: 45, chord: [0, 7, 12, 15], reverb: 0.9, wet: 0.2, cutoff: 900, density: 2, level: 0.8, pulse: 1.6 },
  saguao: { root: 49, chord: [0, 3, 7, 10, 17], reverb: 3.6, wet: 0.45, cutoff: 1300, density: 4, level: 0.95 },
  corredor: { root: 48, chord: [0, 6, 13], reverb: 3, wet: 0.45, cutoff: 1000, density: 3, level: 0.8 },
  leitura: { root: 53, chord: [0, 3, 7, 10, 14], reverb: 2.4, wet: 0.35, cutoff: 1600, density: 5, level: 0.9 },
  quarto: { root: 40, chord: [0, 7], reverb: 0.7, wet: 0.2, cutoff: 600, density: 1.5, level: 0.5 },
  sacada: { root: 64, chord: [0, 7, 14, 19], reverb: 0.7, wet: 0.15, cutoff: 2600, density: 3, level: 0.55 },
};

/** O tempo lá fora colore a sala: com chuva a trilha desce e escurece; no silêncio do relógio ela prende o ar. */
export type MusicWeather = "cigarras" | "silencio" | "chuva";

export function cueFor(zone: SoundZone, weather: MusicWeather): Cue {
  const c = CUES[zone];
  if (weather === "chuva") return { ...c, cutoff: c.cutoff * 0.75, density: c.density * 0.8, chord: [...c.chord, -12] };
  return c;
}

/**
 * O SALÃO (estilo escolhido pelo dono em 06/12): cada sala é um arranjo próprio, não só outro tom. Os acordes são
 * semitons sobre a tônica da sala (`tonic`, MIDI); `name` é a cifra, para o dono ler. As partes (`parts`) dizem quem
 * toca; o tema (`theme`, [semitom, tempos]) é a mesma frase da casa, que muda de instrumento e de ritmo em cada sala.
 */
export type Part =
  | "piano-balada" // acorde quebrado no 1, apoio leve no 3
  | "piano-valsa" // baixo no 1, acorde no 2 e no 3
  | "piano-comp" // acordes curtos no 2 e no 4 (a copa)
  | "piano-solto" // uma nota grave por compasso, às vezes nenhuma
  | "cordas" // naipe sustentando o acorde
  | "cordas-tremolo" // naipe em trêmulo (suspense)
  | "violino" // notas longas de violino solo, com glissando às vezes
  | "violoncelo" // a fundamental longa, grave
  | "pizz" // contrabaixo pizzicato no 1 (e no 3 da valsa)
  | "pizz-anda" // contrabaixo andando em semínimas
  | "escovinha" // vassourinha na caixa no 2 e no 4
  | "coracao" // pizz grave em batida dupla, irregular
  | "violao"; // violão de náilon dedilhado à mão: polegar no baixo, dedos soltos, nunca o mesmo desenho

export type ThemeVoice = "piano" | "violino" | "clarinete" | "vibrafone" | "caixinha";
export type Chord = { name: string; notes: number[] };
export type Arrangement = {
  tonic: number;
  key: string;
  meter: 3 | 4;
  bpm: number;
  /** Compassos por acorde. */
  hold: number;
  /** Quanto o tempo respira (0 = metrônomo, 0,5 = bem livre). */
  rubato: number;
  chords: Chord[];
  parts: Part[];
  theme?: { voice: ThemeVoice; notes: [number, number][]; every: number };
  /** Ganho do arranjo (as salas de poucas notas precisam de mais por nota para ficar no mesmo plano). */
  gain?: number;
  /** Tudo sai de um rádio de pilha (o ônibus). */
  radio?: boolean;
};

const MOTIF_MENOR: [number, number][] = [
  [7, 2],
  [10, 1],
  [8, 1],
  [7, 2],
  [3, 1],
  [2, 1],
];
const MOTIF_VALSA: [number, number][] = [
  [7, 1.5],
  [10, 0.5],
  [8, 1],
  [7, 2],
  [3, 0.5],
  [2, 0.5],
];
const MOTIF_MAIOR: [number, number][] = [
  [7, 2],
  [11, 1],
  [9, 1],
  [7, 2],
  [4, 1],
  [2, 1],
];
/** A frase da varanda: desce devagar e pousa na nona, sem resolver. */
const MOTIF_VARANDA: [number, number][] = [
  [9, 1.5],
  [7, 0.5],
  [4, 2],
  [5, 1],
  [4, 1],
  [2, 3],
];
const c = (name: string, ...notes: number[]): Chord => ({ name, notes });

export const SALAO_ROOMS: Record<SoundZone, Arrangement> = {
  portaria: {
    tonic: 50,
    key: "ré menor",
    meter: 4,
    bpm: 54,
    hold: 1,
    rubato: 0.2,
    chords: [c("Dm9", 0, 3, 7, 10, 14), c("B♭maj7", -4, 0, 3, 7), c("Em7♭5", 2, 5, 8, 12), c("A7♭9", -5, -1, 2, 5, 8)],
    parts: ["piano-balada", "violoncelo"],
    theme: { voice: "piano", notes: MOTIF_MENOR, every: 8 },
  },
  copa: {
    gain: 1.4,
    tonic: 46,
    key: "si bemol maior",
    meter: 4,
    bpm: 72,
    hold: 1,
    rubato: 0.08,
    chords: [c("B♭maj9", 0, 4, 7, 11, 14), c("Gm9", -3, 0, 4, 7, 11), c("Cm9", 2, 5, 9, 12, 16), c("F13", -5, -1, 5, 9)],
    parts: ["piano-comp", "pizz-anda", "escovinha"],
    theme: { voice: "vibrafone", notes: MOTIF_MAIOR, every: 8 },
  },
  varanda: {
    gain: 2.8,
    tonic: 53,
    key: "fá maior (com o si bemol menor emprestado)",
    meter: 4,
    bpm: 60,
    hold: 2,
    rubato: 0.3,
    chords: [c("Fmaj7", 0, 4, 7, 11), c("Am7", 4, 7, 11, 14), c("B♭maj7", 5, 9, 12, 16), c("B♭m6", 5, 8, 12, 14)],
    parts: ["violao"],
    theme: { voice: "piano", notes: MOTIF_VARANDA, every: 4 },
  },
  onibus: {
    gain: 1.5,
    tonic: 45,
    key: "lá menor (valsa no rádio)",
    meter: 3,
    bpm: 96,
    hold: 2,
    rubato: 0.05,
    chords: [c("Am", 0, 3, 7), c("F7", -4, 0, 3, 6), c("Dm6", 5, 8, 12, 14), c("E7♭9", -5, -1, 2, 5, 8)],
    parts: ["piano-valsa", "cordas"],
    theme: { voice: "clarinete", notes: MOTIF_VALSA, every: 8 },
    radio: true,
  },
  saguao: {
    tonic: 49,
    key: "dó sustenido menor (valsa)",
    meter: 3,
    bpm: 84,
    hold: 2,
    rubato: 0.1,
    chords: [c("C♯m9", 0, 3, 7, 10, 14), c("A7", -4, 0, 3, 6), c("F♯m6", 5, 8, 12, 14), c("E°7", 3, 6, 9, 12), c("G♯7♭9", -5, -1, 2, 5, 8)],
    parts: ["piano-valsa", "pizz", "cordas"],
    theme: { voice: "violino", notes: MOTIF_VALSA, every: 10 },
  },
  corredor: {
    gain: 1.5,
    tonic: 48,
    key: "dó menor, cromático",
    meter: 4,
    bpm: 46,
    hold: 1,
    rubato: 0.3,
    chords: [c("C°7", 0, 3, 6, 9), c("B°7", -1, 2, 5, 8), c("Cm(maj7)", 0, 3, 7, 11), c("A♭maj7♯11", -4, 0, 3, 7, 14)],
    parts: ["cordas-tremolo", "coracao", "piano-solto", "violino"],
  },
  leitura: {
    tonic: 53,
    key: "fá menor",
    meter: 4,
    bpm: 58,
    hold: 1,
    rubato: 0.2,
    chords: [c("Fm9", 0, 3, 7, 10, 14), c("D♭maj7", -4, 0, 3, 7), c("B♭m7", 5, 8, 12, 15), c("C7♭9", -5, -1, 2, 5, 8)],
    parts: ["piano-balada", "cordas"],
    theme: { voice: "clarinete", notes: MOTIF_MENOR, every: 8 },
  },
  quarto: {
    gain: 4.5,
    tonic: 52,
    key: "mi menor (caixinha de música)",
    meter: 3,
    bpm: 60,
    hold: 2,
    rubato: 0.3,
    chords: [c("Em(add9)", 0, 3, 7, 14), c("Cmaj7", -4, 0, 3, 7), c("Am6", 5, 8, 12, 14), c("B7♭9", -5, -1, 2, 5, 8)],
    parts: ["piano-solto"],
    theme: { voice: "caixinha", notes: MOTIF_VALSA, every: 4 },
  },
  sacada: {
    gain: 1.8,
    tonic: 52,
    key: "mi lídio",
    meter: 4,
    bpm: 50,
    hold: 2,
    rubato: 0.35,
    chords: [c("Emaj7", 0, 4, 7, 11), c("C♯m9", -3, 0, 4, 7, 11), c("Amaj7♯11", 5, 9, 12, 16, 23), c("B7sus4", -5, 0, 2, 5)],
    parts: ["violino", "piano-solto", "cordas"],
  },
};

/** No silêncio do relógio (suspense) toda sala vira o mesmo trêmulo: um diminuto sobre a tônica. */
export const SUSPENSE_CHORD: Chord = c("°7", 0, 3, 6, 9);

/** Notas em comum (classe de altura) entre dois acordes de tônicas diferentes: a ponte da troca de sala. */
export function commonTones(aTonic: number, a: Chord, bTonic: number, b: Chord): number {
  const pc = (t: number, n: number) => (((t + n) % 12) + 12) % 12;
  const A = new Set(a.notes.map((n) => pc(aTonic, n)));
  return new Set(b.notes.map((n) => pc(bTonic, n)).filter((x) => A.has(x))).size;
}

/** O acorde da sala nova que mais conversa com o que tocava na velha (empate: o primeiro, a tônica). */
export function pivotIndex(from: { tonic: number; chord: Chord } | null, to: Arrangement): number {
  if (!from) return 0;
  let best = 0;
  let score = -1;
  to.chords.forEach((ch, i) => {
    const k = commonTones(from.tonic, from.chord, to.tonic, ch);
    if (k > score) {
      score = k;
      best = i;
    }
  });
  return best;
}

/**
 * A troca de sala quase imperceptível: a sala velha vai para trás da parede (o filtro fecha em `CROSSFADE` s) enquanto
 * a nova abre; a nova entra no pulso da velha, pelo acorde-ponte, e em camadas (`ENTRY`: segundos de vida até cada
 * família tocar). `DWELL`: segundos parado numa zona antes de a trilha trocar (a soleira não fica alternando).
 */
export const ENTRY = { base: 0, comp: 5, theme: 14 } as const;
export const DWELL = 1.2;

/** Momentos do episódio que a trilha marca. */
export type MusicMoment = "apagao" | "suspense" | "fim" | "lembranca";
/** Como cada momento mexe na mistura: `gain` do mestre, `tau` da rampa (s), `cutoff` relativo e `wobble` (fita). */
export const MOMENT_SHAPE: Record<MusicMoment | "normal", { gain: number; tau: number; cutoff: number; wobble: number }> = {
  normal: { gain: 1, tau: 1.5, cutoff: 1, wobble: 1 },
  // o corte do apagão é seco (a luz e o som caem juntos)
  apagao: { gain: 0, tau: 0.03, cutoff: 1, wobble: 1 },
  // as cigarras pararam e a chuva ainda não veio: a sala prende o ar
  suspense: { gain: 0.45, tau: 2.5, cutoff: 0.5, wobble: 1 },
  fim: { gain: 0, tau: 0.6, cutoff: 0.4, wobble: 2 },
  lembranca: { gain: 0.9, tau: 2, cutoff: 0.6, wobble: 4 },
};

/** Cruzamento entre salas (s): bem mais lento que andar de uma porta à outra. */
export const CROSSFADE = 9;

export const midiHz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
