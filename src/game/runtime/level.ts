/**
 * Níveis de qualidade da alta fidelidade e resolução adaptativa (spec do transplante §5). Lógica pura: quem tem o
 * renderer (`render/look.ts`) lê as capacidades e aplica. O nível escolhe o teto de linhas, MSAA, oclusão, brilho e
 * texturas; dentro do nível a escala (0,5 a 1) segura o tempo de quadro.
 */

export type Level = "alto" | "medio" | "baixo";

export const LEVELS: Record<
  Level,
  { maxHeight: number; msaa: 0 | 2 | 4; ao: boolean; bloom: boolean; lanternShadow: 0 | 512 | 1024; texScale: 1 | 0.5; frameMs: readonly [number, number]; fog: 0 | 16 | 28; mirror: 0 | 512 | 1024 }
> = {
  alto: { maxHeight: 1080, msaa: 4, ao: true, bloom: true, lanternShadow: 1024, texScale: 1, frameMs: [12.5, 24], fog: 28, mirror: 1024 },
  medio: { maxHeight: 720, msaa: 2, ao: true, bloom: true, lanternShadow: 512, texScale: 1, frameMs: [12.5, 24], fog: 16, mirror: 512 },
  baixo: { maxHeight: 480, msaa: 0, ao: false, bloom: false, lanternShadow: 0, texScale: 0.5, frameMs: [33, 45], fog: 0, mirror: 0 },
};

export type Caps = { renderer: string; halfFloatTarget: boolean; coarse: boolean; maxSamples: number };

export function isSoftware(renderer: string): boolean {
  return /llvmpipe|swiftshader|software|basic render/i.test(renderer);
}

/** Forçado vence; software, ou sem alvo de meio-float, vai ao baixo; toque, médio; o resto, alto. */
export function pickLevel(caps: Caps, forced: Level | null): { level: Level; software: boolean } {
  const software = isSoftware(caps.renderer);
  if (forced) return { level: forced, software };
  if (software || !caps.halfFloatTarget) return { level: "baixo", software };
  return { level: caps.coarse ? "medio" : "alto", software };
}

export function targetFormat(caps: Caps, level: Level): { halfFloat: boolean; samples: number } {
  return { halfFloat: caps.halfFloatTarget, samples: Math.max(0, Math.min(LEVELS[level].msaa, caps.maxSamples)) };
}

const evenDown = (v: number) => Math.max(2, Math.floor(v / 2) * 2);

/** Altura = min(canvas, teto do nível) × escala; largura pelo aspecto; os dois para baixo ao par, mínimo 2. */
export function targetSize(level: Level, canvasW: number, canvasH: number, scale: number): { width: number; height: number } {
  const h = Math.max(1, canvasH);
  const aspect = Math.max(1, canvasW) / h;
  const height = evenDown(Math.min(h, LEVELS[level].maxHeight) * scale);
  return { width: evenDown(height * aspect), height };
}

export type ScaleState = {
  scale: number;
  sumMs: number;
  frames: number;
  sinceMs: number;
  /** Janelas seguidas abaixo do teto. */
  calm: number;
  /** Tempo restante sem tentar subir, depois de uma tentativa desfeita. */
  holdMs: number;
  /** Escala de antes de uma tentativa de subida em curso (0 = nenhuma). */
  trial: number;
};

export const INITIAL_SCALE: ScaleState = { scale: 1, sumMs: 0, frames: 0, sinceMs: 0, calm: 0, holdMs: 0, trial: 0 };

const WINDOW_MS = 1000;
const PAUSE_MS = 250;
const MIN_SCALE = 0.5;
const DOWN = 0.88;
const UP = 1.06;
const CALM_WINDOWS = 5;
const HOLD_MS = 30_000;

/**
 * Uma amostra de tempo de quadro. A cada segundo: média acima do teto desce (× 0,88, mínimo 0,5). Em tela de 60 Hz o
 * intervalo nunca cai abaixo de 16,7 ms, então subir é por tentativa: 5 janelas calmas seguidas → × 1,06; se a janela
 * seguinte passar do teto, volta e fica 30 s sem tentar. Amostra inválida ou de pausa (> 250 ms) é ignorada.
 */
export function adaptiveScale(s: ScaleState, frameMs: number, range: readonly [number, number]): ScaleState {
  if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > PAUSE_MS) return s;
  const next: ScaleState = { ...s, sumMs: s.sumMs + frameMs, frames: s.frames + 1, sinceMs: s.sinceMs + frameMs, holdMs: Math.max(0, s.holdMs - frameMs) };
  if (next.sinceMs < WINDOW_MS) return next;
  const avg = next.sumMs / next.frames;
  next.sumMs = 0;
  next.frames = 0;
  next.sinceMs = 0;
  const over = avg > range[1];
  if (next.trial > 0) {
    if (over) {
      next.scale = next.trial;
      next.holdMs = HOLD_MS;
    }
    next.trial = 0;
    next.calm = 0;
    return next;
  }
  if (over) {
    next.scale = Math.max(MIN_SCALE, next.scale * DOWN);
    next.calm = 0;
    return next;
  }
  next.calm += 1;
  if (next.calm >= CALM_WINDOWS && next.scale < 1 && next.holdMs === 0) {
    next.trial = next.scale;
    next.scale = Math.min(1, next.scale * UP);
    next.calm = 0;
  }
  return next;
}

export function levelFromSearch(search: string, debug: boolean): Level | null {
  if (!debug) return null;
  const v = new URLSearchParams(search).get("nivel");
  return v === "alto" || v === "medio" || v === "baixo" ? v : null;
}
