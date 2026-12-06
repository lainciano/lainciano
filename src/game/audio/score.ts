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
export const DEFAULT_STYLE: MusicStyle = "arquivo";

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

/** O tema do salão (`salao`): progressão menor de quatro acordes e uma frase curta por cima, em semitons. */
export const SALAO = {
  progression: [
    [0, 3, 7, 10, 14],
    [-4, 0, 3, 7],
    [2, 5, 8, 12],
    [-5, -1, 2, 5, 8],
  ],
  theme: [19, 22, 20, 19, 15, 14],
  /** Segundos por acorde (rubato em cima disso). */
  bar: 4.6,
} as const;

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

/** Cruzamento entre salas (s): suave, mais lento que andar de uma porta à outra. */
export const CROSSFADE = 3.5;

export const midiHz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
