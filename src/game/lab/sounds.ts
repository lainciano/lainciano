import { footstepParams } from "../audio/footsteps";
import { soundKey } from "../audio/game-audio";
import { STEP_SAMPLE_KEYS } from "../audio/samples";
import { FLASH_CLICK, GAME_SFX, objectRecipe, PAPER_RUSTLE, stepRecipe, type Recipe } from "../audio/recipes";
import type { GameAudio, GameSfxName } from "../audio/types";
import type { SurfaceMaterial } from "../world/surfaces";

/**
 * Catálogo dos sons do jogo para a mesa de sons do laboratório (V0.1.4). Dados puros: chave de troca (`soundKey`) →
 * origem e categoria. Passos com amostra CC0 (`audio/samples.ts`) aparecem como "arquivo"; o resto é receita procedural; a V0.7.1 passa a ler o registro novo por camada. `phone-key:*`
 * fica fora (a chave é aberta: uma por tecla do celular, sem lista fechada).
 */

export type SoundOrigin = "receita" | "arquivo";
export type SoundCategory = "passo" | "objeto" | "puzzle" | "interface" | "papel";
export type SoundEntry = { origin: SoundOrigin; category: SoundCategory };

/** Um registro por superfície/material: o compilador cobra se `SurfaceMaterial` ganhar um valor novo. */
const SURFACE_SET: Record<SurfaceMaterial, true> = {
  granilite: true,
  tapete: true,
  madeira: true,
  "tabua-solta": true,
  metal: true,
  papel: true,
  vidro: true,
  tecido: true,
  ceramica: true,
};
const SURFACES = Object.keys(SURFACE_SET) as SurfaceMaterial[];
const OBJECT_KINDS = ["pick", "drop", "knock"] as const;
const SFX_NAMES = Object.keys(GAME_SFX) as GameSfxName[];

function build(overrides: ReadonlySet<string>): Record<string, SoundEntry> {
  const out: Record<string, SoundEntry> = {};
  const add = (key: string, category: SoundCategory) => {
    out[key] = { origin: overrides.has(key) ? "arquivo" : "receita", category };
  };
  for (const s of SURFACES) add(soundKey.step(s), "passo");
  for (const m of SURFACES) for (const k of OBJECT_KINDS) add(soundKey.object(m, k), "objeto");
  for (const n of SFX_NAMES) add(soundKey.sfx(n), "puzzle");
  add(soundKey.flashClick, "interface");
  add(soundKey.paper, "papel");
  return out;
}

export const SOUND_CATALOG: Readonly<Record<string, SoundEntry>> = build(new Set(STEP_SAMPLE_KEYS));
export const SOUND_KEYS: readonly string[] = Object.keys(SOUND_CATALOG);

/** Receita da chave (a de passo usa a tomada 0). */
function recipeOf(key: string): Recipe {
  const [kind, a, b] = key.split(":");
  if (kind === "step") return stepRecipe(footstepParams(a as SurfaceMaterial, 0));
  if (kind === "object") return objectRecipe(a as SurfaceMaterial, b as (typeof OBJECT_KINDS)[number]);
  if (kind === "sfx") return GAME_SFX[a as GameSfxName];
  if (key === soundKey.paper) return PAPER_RUSTLE;
  return FLASH_CLICK;
}

/** Maior ganho de pico entre os tons e estalos da receita (antes do volume do jogo). */
export function soundGain(key: string): number {
  const r = recipeOf(key);
  return Math.max(0, ...(r.tones ?? []).map((t) => t.gain), ...(r.bursts ?? []).map((b) => b.gain));
}

/** Toca a chave pelo áudio do jogo (o mesmo caminho do jogo; sem barramento não sai nada). */
export function playSound(audio: GameAudio, key: string): void {
  const [kind, a, b] = key.split(":");
  if (kind === "step") audio.step(a as SurfaceMaterial, 1);
  else if (kind === "object") audio.object(a as SurfaceMaterial, b as (typeof OBJECT_KINDS)[number]);
  else if (kind === "sfx") audio.sfx(a);
  else if (key === soundKey.paper) audio.paper();
  else if (key === soundKey.flashClick) audio.flashClick();
}

/** dBFS de uma amplitude linear (0 → −Infinity, limitado a −120 para exibir). */
export function toDb(peak: number): number {
  return peak > 1e-6 ? 20 * Math.log10(peak) : -120;
}
