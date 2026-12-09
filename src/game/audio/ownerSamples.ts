import type { SoundPlayer } from "./game-audio";
import { pickTake, variation, type SampleEnv, type SampleFormat } from "./samples";

/**
 * Gravações do DONO (07/12/2026): o teclado, a chave na porta, a porta trancada ("knock"), o tilintar da chave e a
 * gaveta, gravados por ele ("<nome> - pernoite"), cortados em tomadas e normalizados a −3 dBFS em `public/game/audio/{teclado,chave,porta,chaveiro,gaveta}/`. Ligadas pelo mesmo
 * ponto de troca dos passos (`overrides`): sem amostra decodificada, o jogador devolve `false` e a receita procedural
 * toca. Carga tardia como a dos passos: nada é buscado antes de existir barramento de áudio.
 */
export const OWNER_SETS = {
  tecla: { dir: "teclado", takes: ["tecla-1", "tecla-2", "tecla-3", "tecla-4", "tecla-5", "tecla-6", "tecla-7", "tecla-8"] },
  teclaForte: { dir: "teclado", takes: ["tecla-forte-1", "tecla-forte-2", "tecla-forte-3"] },
  chaveEntra: { dir: "chave", takes: ["entra"] },
  chaveGira: { dir: "chave", takes: ["gira-1", "gira-2"] },
  chaveSai: { dir: "chave", takes: ["sai"] },
  // 07/12, 2ª leva: a porta trancada, o tilintar da chave e a gaveta abrindo
  knock: { dir: "porta", takes: ["knock-1", "knock-2"] },
  tilintar: { dir: "chaveiro", takes: ["tilintar-1"] },
  gaveta: { dir: "gaveta", takes: ["abre-1", "abre-2"] },
} as const;
export type OwnerSet = keyof typeof OWNER_SETS;

/** Nível de cada conjunto (as tomadas estão a −3 dBFS; isto é o plano no jogo, como `STEP_SAMPLE_LEVEL`). */
export const OWNER_LEVEL: Record<OwnerSet, number> = { tecla: 0.1, teclaForte: 0.14, chaveEntra: 0.22, chaveGira: 0.26, chaveSai: 0.12, knock: 0.2, tilintar: 0.1, gaveta: 0.17 };

/** Teclas que batem mais forte (enter, espaço, voltar): a tomada forte. */
const STRONG_KEY = /ok|enter|espaco|space|voltar|back/i;
/** A chave entra e, ~1,7 s depois, gira (ou, sem girar, sai). */
export const KEY_TURN_AT = 1.7;
export const KEY_OUT_AT = 1.9;
const MAX_VOICES = 4;

export function ownerSampleUrl(dir: string, take: string, format: SampleFormat, base = "/game/audio"): string {
  return `${base}/${dir}/${take}.${format}`;
}

export type OwnerSampleBank = {
  /** Players para o `overrides` de `createGameAudio`: `phone-key:*`, `sfx:knock|key|gaveta` e `sfx:chave-porta` / `sfx:chave-nao-gira`. */
  overrides: Record<string, SoundPlayer>;
  warm(ctx: AudioContext): void;
  ready(set: OwnerSet): number;
  dispose(): void;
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

/** Junta bancos de `overrides` (o primeiro que tiver a chave vence): os passos CC0 e as gravações do dono. */
export function combineOverrides(...banks: Record<string, SoundPlayer>[]): Record<string, SoundPlayer> {
  return new Proxy({} as Record<string, SoundPlayer>, {
    get(_t, prop) {
      if (typeof prop !== "string") return undefined;
      for (const b of banks) {
        const p = b[prop];
        if (p) return p;
      }
      return undefined;
    },
  });
}

export function createOwnerSampleBank(env: SampleEnv = defaultEnv(), base?: string): OwnerSampleBank {
  let ctxLoaded: AudioContext | null = null;
  let generation = 0;
  let disposed = false;
  let active = 0;
  const buffers = new Map<OwnerSet, (AudioBuffer | null)[]>();
  const last = new Map<OwnerSet, number>();

  const load = async (ctx: AudioContext, gen: number) => {
    const format: SampleFormat = env.canOgg() ? "ogg" : "m4a";
    await Promise.all(
      (Object.keys(OWNER_SETS) as OwnerSet[]).map(async (set) => {
        const { dir, takes } = OWNER_SETS[set];
        const slots: (AudioBuffer | null)[] = takes.map(() => null);
        buffers.set(set, slots);
        await Promise.all(
          takes.map(async (take, i) => {
            try {
              const decoded = await ctx.decodeAudioData(await env.fetchBytes(ownerSampleUrl(dir, take, format, base)));
              if (gen === generation && !disposed) slots[i] = decoded;
            } catch {
              // tomada ausente ou que o aparelho não decodifica: simplesmente não existe
            }
          }),
        );
      }),
    );
  };

  const warm = (ctx: AudioContext) => {
    if (disposed || ctxLoaded === ctx) return;
    ctxLoaded = ctx;
    generation += 1;
    buffers.clear();
    last.clear();
    void load(ctx, generation);
  };

  const ready = (set: OwnerSet) => (buffers.get(set) ?? []).filter(Boolean).length;

  /** Toca uma tomada de `set` em `at`; `false` se nada do conjunto está pronto. */
  const shot = (ctx: AudioContext, out: AudioNode, set: OwnerSet, at: number, scale: number): boolean => {
    const slots = buffers.get(set) ?? [];
    const loaded = slots.flatMap((b, i) => (b ? [i] : []));
    if (loaded.length === 0) return false;
    if (active >= MAX_VOICES) return true;
    const pos = pickTake(loaded.length, loaded.indexOf(last.get(set) ?? -1), env.rand());
    const idx = loaded[pos];
    last.set(set, idx);
    const v = variation(env.rand(), env.rand());
    const src = ctx.createBufferSource();
    src.buffer = slots[idx];
    src.playbackRate.value = v.rate;
    const g = ctx.createGain();
    g.gain.value = OWNER_LEVEL[set] * v.gain * Math.max(0, scale);
    src.connect(g).connect(out);
    active += 1;
    src.onended = () => {
      active -= 1;
      g.disconnect();
    };
    src.start(at);
    return true;
  };

  const single = (ctx: AudioContext, out: AudioNode, set: OwnerSet, at: number, scale: number) => {
    warm(ctx);
    return shot(ctx, out, set, at, scale) ? undefined : false;
  };

  const overrides: Record<string, SoundPlayer> = {
    "phone-key:*": (ctx, out, at, scale) => {
      warm(ctx);
      return shot(ctx, out, STRONG_KEY.test(lastKey) ? "teclaForte" : "tecla", at, scale) ? undefined : false;
    },
    // um som, uma tomada sorteada: a porta trancada, a chave que tilinta, a gaveta que abre
    "sfx:knock": (ctx, out, at, scale) => single(ctx, out, "knock", at, scale),
    "sfx:key": (ctx, out, at, scale) => single(ctx, out, "tilintar", at, scale),
    "sfx:gaveta": (ctx, out, at, scale) => single(ctx, out, "gaveta", at, scale),
    "sfx:chave-porta": (ctx, out, at, scale) => {
      warm(ctx);
      if (ready("chaveEntra") === 0 || ready("chaveGira") === 0) return false;
      shot(ctx, out, "chaveEntra", at, scale);
      shot(ctx, out, "chaveGira", at + KEY_TURN_AT, scale);
      return undefined;
    },
    "sfx:chave-nao-gira": (ctx, out, at, scale) => {
      warm(ctx);
      if (ready("chaveEntra") === 0 || ready("chaveSai") === 0) return false;
      shot(ctx, out, "chaveEntra", at, scale);
      shot(ctx, out, "chaveSai", at + KEY_OUT_AT, scale);
      return undefined;
    },
  };
  let lastKey = "";

  return {
    overrides: new Proxy(overrides, {
      get(target, prop: string) {
        // `phone-key:<tecla>`: todas as teclas usam o mesmo jogador (a tecla decide se a tomada é forte)
        if (typeof prop === "string" && prop.startsWith("phone-key:")) {
          lastKey = prop;
          return target["phone-key:*"];
        }
        return target[prop];
      },
    }),
    warm,
    ready,
    dispose() {
      disposed = true;
      buffers.clear();
      ctxLoaded = null;
    },
  };
}
