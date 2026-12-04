import type { Settings } from "./schema";

/**
 * Padrões dos ajustes, fora do `schema.ts` para o menu do celular ("restaurar padrão", chunk da casca) lê-los sem
 * puxar o zod. O schema os reexporta.
 */
export const DEFAULT_SETTINGS: Settings = {
  // 95° na horizontal de 16:9 (R5)
  fov: 63.1,
  bob: true,
  scares: true,
  subtitles: true,
  quality: "auto",
  sensitivity: 1,
  volume: 1,
  touchSensitivity: 1,
  bigReticle: false,
  holdMode: "hold",
  keyPreset: "wasd",
  motion: "system",
  inertia: true,
  invertY: false,
  sprintMode: "hold",
};
