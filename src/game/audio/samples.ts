import type { SurfaceMaterial } from "../world/surfaces";
import type { SoundPlayer } from "./game-audio";

/**
 * Passos reais (V0.0.6): amostras CC0 de terceiros (créditos em `CREDITS-AUDIO.md`) para granilite, tapete, madeira e
 * metal, ligadas ao ponto de troca `overrides` (`step:<superfície>`). Sem amostra (cerâmica, vidro, papel, tecido, tábua
 * solta) ou com a amostra ainda não decodificada/falha, o jogador devolve `false` e a receita procedural toca.
 *
 * Carga tardia: nada é buscado antes de existir barramento de áudio (som ligado, fora do modo leitura, depois do 1º
 * gesto), então não pesa no 1º quadro nem cria áudio com o som do site desligado. `fetch` + `decodeAudioData`, cache
 * por contexto, falha = silêncio de erro e fallback.
 */

/** Quantas tomadas existem em `public/game/audio/steps/<superfície>-<n>.<ext>` (n de 1 a N). */
export const STEP_SAMPLE_TAKES: Partial<Record<SurfaceMaterial, number>> = {
  granilite: 4,
  tapete: 4,
  madeira: 4,
  metal: 4,
};

/**
 * Ganho por superfície (as amostras estão normalizadas a −3 dBFS, então isto é o nível relativo da bíblia §11: tapete
 * ~10 dB abaixo do granilite). Equivale ao ganho de pico das receitas procedurais ÷ 0,7.
 */
export const STEP_SAMPLE_LEVEL: Partial<Record<SurfaceMaterial, number>> = {
  granilite: 0.31,
  tapete: 0.1,
  madeira: 0.28,
  metal: 0.28,
};

/** Chaves de troca (`soundKey.step`) que têm amostra: a mesa de sons mostra origem "arquivo" nelas. */
export const STEP_SAMPLE_KEYS: readonly string[] = (Object.keys(STEP_SAMPLE_TAKES) as SurfaceMaterial[]).map((s) => `step:${s}`);

/** Variação por passo (bíblia R7): ±3 % de altura, ±1,5 dB; nada além disso. */
export const SAMPLE_PITCH = 0.03;
export const SAMPLE_GAIN_DB = 1.5;
/** Passos de amostra soando ao mesmo tempo no máximo (rajada não empilha). */
const MAX_SAMPLE_VOICES = 4;

export type SampleFormat = "ogg" | "m4a";

export function stepSampleUrl(surface: SurfaceMaterial, take: number, format: SampleFormat, base = "/game/audio/steps"): string {
  return `${base}/${surface}-${take}.${format}`;
}

/** Sorteia uma tomada em [0, count) diferente de `prev` (-1 = nenhuma ainda). `rand` em [0, 1). */
export function pickTake(count: number, prev: number, rand: number): number {
  if (count <= 1) return 0;
  if (prev < 0 || prev >= count) return Math.min(count - 1, Math.floor(rand * count));
  const jump = 1 + Math.min(count - 2, Math.floor(rand * (count - 1)));
  return (prev + jump) % count;
}

/** Altura (taxa de reprodução) e ganho para um passo, com `r1`, `r2` em [0, 1). */
export function variation(r1: number, r2: number): { rate: number; gain: number } {
  const rate = 1 + (r1 * 2 - 1) * SAMPLE_PITCH;
  const gain = 10 ** (((r2 * 2 - 1) * SAMPLE_GAIN_DB) / 20);
  return { rate, gain };
}

export type SampleEnv = {
  fetchBytes(url: string): Promise<ArrayBuffer>;
  /** Ogg Opus decodifica aqui? Senão usa AAC (Safari antigo). */
  canOgg(): boolean;
  rand(): number;
};

const defaultEnv = (): SampleEnv => ({
  fetchBytes: async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.arrayBuffer();
  },
  canOgg: () => {
    try {
      return document.createElement("audio").canPlayType('audio/ogg; codecs="opus"') !== "";
    } catch {
      return false;
    }
  },
  rand: Math.random,
});

export type StepSampleBank = {
  /** `SoundPlayer`s por chave `step:<superfície>` para o `overrides` de `createGameAudio`. */
  overrides: Record<string, SoundPlayer>;
  /** Começa a carregar para o contexto (idempotente; uma vez por contexto). */
  warm(ctx: AudioContext): void;
  /** Tomadas já decodificadas da superfície (para teste e diagnóstico). */
  ready(surface: SurfaceMaterial): number;
  dispose(): void;
};

export function createStepSampleBank(env: SampleEnv = defaultEnv(), base?: string): StepSampleBank {
  let ctxLoaded: AudioContext | null = null;
  let generation = 0;
  let disposed = false;
  let active = 0;
  const buffers = new Map<SurfaceMaterial, (AudioBuffer | null)[]>();
  const lastTake = new Map<SurfaceMaterial, number>();

  const load = async (ctx: AudioContext, gen: number) => {
    const format: SampleFormat = env.canOgg() ? "ogg" : "m4a";
    for (const surface of Object.keys(STEP_SAMPLE_TAKES) as SurfaceMaterial[]) {
      const count = STEP_SAMPLE_TAKES[surface] ?? 0;
      const slots: (AudioBuffer | null)[] = Array.from({ length: count }, () => null);
      buffers.set(surface, slots);
      await Promise.all(
        slots.map(async (_, i) => {
          try {
            const bytes = await env.fetchBytes(stepSampleUrl(surface, i + 1, format, base));
            const decoded = await ctx.decodeAudioData(bytes);
            if (gen === generation && !disposed) slots[i] = decoded;
          } catch {
            // arquivo ausente ou formato que o aparelho não decodifica: essa tomada simplesmente não existe
          }
        }),
      );
    }
  };

  const warm = (ctx: AudioContext) => {
    if (disposed || ctxLoaded === ctx) return;
    ctxLoaded = ctx;
    generation += 1;
    buffers.clear();
    lastTake.clear();
    void load(ctx, generation);
  };

  const ready = (surface: SurfaceMaterial) => (buffers.get(surface) ?? []).filter(Boolean).length;

  const playerFor =
    (surface: SurfaceMaterial): SoundPlayer =>
    (ctx, out, at, scale) => {
      warm(ctx);
      const slots = buffers.get(surface);
      const loaded = slots ? slots.flatMap((b, i) => (b ? [i] : [])) : [];
      if (loaded.length === 0 || active >= MAX_SAMPLE_VOICES) return loaded.length === 0 ? false : undefined;
      const prevIdx = lastTake.get(surface) ?? -1;
      const prevPos = loaded.indexOf(prevIdx);
      const pos = pickTake(loaded.length, prevPos, env.rand());
      const idx = loaded[pos];
      lastTake.set(surface, idx);
      const buffer = slots?.[idx];
      if (!buffer) return false;
      const v = variation(env.rand(), env.rand());
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = v.rate;
      const g = ctx.createGain();
      g.gain.value = (STEP_SAMPLE_LEVEL[surface] ?? 0.2) * v.gain * Math.max(0, scale);
      src.connect(g).connect(out);
      active += 1;
      src.onended = () => {
        active -= 1;
        g.disconnect();
      };
      src.start(at);
      return undefined;
    };

  const overrides: Record<string, SoundPlayer> = {};
  for (const surface of Object.keys(STEP_SAMPLE_TAKES) as SurfaceMaterial[]) overrides[`step:${surface}`] = playerFor(surface);

  return {
    overrides,
    warm,
    ready,
    dispose() {
      disposed = true;
      buffers.clear();
      ctxLoaded = null;
    },
  };
}
