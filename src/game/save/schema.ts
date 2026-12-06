// `zod/mini` (mesmo pacote zod 4, API funcional): menos código no chunk do jogo. O save só usa `success`, nunca a mensagem.
import * as z from "zod/mini";
import { DEFAULT_SETTINGS } from "./defaults";

/** Camadas do jogo. A T7 reaproveita este tipo (hoje só as duas da Fase 1A). */
/** `hotel`: o térreo do Episódio 1 em alta fidelidade (T3+); `antessala` é a sala da 1B (saiu no T4; o id fica para saves v2 já gravados). */
export type LayerId = "cinza" | "antessala" | "hotel" | "ala";

/** v2 (T4): o hotel do Episódio 1 e a qualidade por nível. O tipo continua `SaveV1` no código (nome histórico). */
export const SAVE_VERSION = 2;

const settingsSchema = z.object({
  /** Vertical em graus (os ajustes falam no horizontal de 16:9, ver runtime/fov.ts). V0.3.3: o piso baixou de 55 a 50. */
  fov: z.number().check(z.minimum(50), z.maximum(80)),
  bob: z.boolean(),
  scares: z.boolean(),
  subtitles: z.boolean(),
  quality: z.union([z.literal("auto"), z.literal("alto"), z.literal("medio"), z.literal("baixo")]),
  sensitivity: z.number().check(z.positive()),
  /** T11: volume do jogo (0..1). Saves de antes dele não o têm: entra 1. */
  volume: z._default(z.number().check(z.minimum(0), z.maximum(1)), 1),
  /** V0.3.2: sensibilidade própria do toque (controles R8). Saves de antes dela não a têm: entra 1. */
  touchSensitivity: z._default(z.number().check(z.minimum(0.5), z.maximum(2)), 1),
  /** V0.3.4: "mira maior" (6 px a 0,7, sempre à vista). Saves de antes dela não a têm: entra desligada. */
  bigReticle: z._default(z.boolean(), false),
  /** V0.3.6a: "segurar: manter / tocar duas vezes" (controles R24). Saves de antes dele não o têm: entra "manter". */
  holdMode: z._default(z.enum(["hold", "toggle"]), "hold"),
  /** V0.3.6a: predefinição de teclas, "padrão WASD" ou "setas, uma mão" (controles §5.4). */
  keyPreset: z._default(z.enum(["wasd", "arrows"]), "wasd"),
  /** V0.3.6b: "movimento: seguir o sistema / completo / reduzido" (controles §5.4); ver runtime/motion.ts. */
  motion: z._default(z.enum(["system", "full", "reduced"]), "system"),
  /** V0.3.6b: inércia da mão ao virar (T14); com o balanço desligado ou movimento reduzido ela já é zero. */
  inertia: z._default(z.boolean(), true),
  /** V0.3.6b: inverte o eixo vertical do olhar por mouse e toque (as teclas não mudam). */
  invertY: z._default(z.boolean(), false),
  /** V0.3.6b: "andar rápido: segurar / alternar" (controles R24). */
  sprintMode: z._default(z.enum(["hold", "toggle"]), "hold"),
});

export type Settings = z.infer<typeof settingsSchema>;

export { DEFAULT_SETTINGS };

// Sem `.strict()`: campos extras são ignorados para tolerar versões futuras da mesma major.
const saveV1Schema = z.object({
  version: z.literal(SAVE_VERSION),
  layer: z.enum(["cinza", "antessala", "hotel", "ala"]),
  place: z.nullable(z.string()),
  items: z.array(z.string()),
  flags: z.record(z.string(), z.boolean()),
  puzzles: z.record(z.string(), z.unknown()),
  cartaoUsado: z.optional(z.boolean()),
  /** Aditivo (Episódio 2, E0): a noite do ciclo; ausente = 1. */
  night: z.optional(z.number().check(z.int(), z.gte(1))),
  relics: z.array(z.object({ id: z.string(), clean: z.boolean(), via: z.optional(z.enum(["puzzle", "forced", "smash"])) })),
  settings: settingsSchema,
  startedAt: z.number(),
  playMs: z.number().check(z.nonnegative()),
});

export type SaveV1 = {
  version: 2;
  layer: LayerId;
  place: string | null;
  items: string[];
  flags: Record<string, boolean>;
  puzzles: Record<string, unknown>;
  /** Aditivo (V0.3): saves antigos não o têm; ausente lê falso. */
  cartaoUsado?: boolean;
  /** Aditivo (Episódio 2, E0): a noite do ciclo; ausente = 1 (ver `save/nights.ts`). */
  night?: number;
  relics: { id: string; clean: boolean; via?: "puzzle" | "forced" | "smash" }[];
  settings: Settings;
  startedAt: number;
  playMs: number;
};

export function initialSave(now: number): SaveV1 {
  return {
    version: SAVE_VERSION,
    // T4: o jogo começa no hotel, na varanda (a sala cinza é só debug, `?debug=1&camada=cinza`).
    layer: "hotel",
    place: "varanda",
    items: [],
    flags: {},
    puzzles: {},
    relics: [],
    settings: { ...DEFAULT_SETTINGS },
    startedAt: now,
    playMs: 0,
  };
}

/** O save cumpre o schema? Barato (uma passada de zod): `SaveApi.patch` o usa antes de gravar. */
export function isValidSave(candidate: unknown): boolean {
  return saveV1Schema.safeParse(candidate).success;
}

/**
 * Sobe versões antigas uma a uma; o que não se reconhece passa intacto e o schema decide.
 * v1 → v2 (T4): os ajustes ficam (a qualidade em linhas do PSX vira "auto") e as relíquias também; a camada, o lugar,
 * os itens, as flags e os puzzles zeram (a história da sala mudou) e o jogo nasce no hotel, na varanda.
 */
export function migrate(data: unknown): unknown {
  const d = data as { version?: unknown; settings?: Record<string, unknown> } | null;
  if (!d || typeof d !== "object" || d.version !== 1) return data;
  const settings = { ...(d.settings ?? {}) };
  if (typeof settings.quality === "number") settings.quality = "auto";
  return { ...d, version: 2, layer: "hotel", place: "varanda", items: [], flags: {}, puzzles: {}, settings };
}

/** Ausente → inicial. Inválido ou de versão desconhecida → inicial, e `broken` carrega o texto original para ser guardado. */
export function parseSave(raw: string | null, now: number): { save: SaveV1; broken: string | null } {
  if (raw === null) return { save: initialSave(now), broken: null };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { save: initialSave(now), broken: raw };
  }
  const parsed = saveV1Schema.safeParse(migrate(data));
  if (!parsed.success) return { save: initialSave(now), broken: raw };
  return { save: parsed.data, broken: null };
}
