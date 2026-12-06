import type { PostApi } from "../layers/types";
import type { PostMode } from "./engine";

/**
 * O `ctx.post` das camadas (B16): modo, falha e fade do pós sem acesso direto ao engine. Guarda o que mudou para o
 * `reset()` (que o carregador chama quando a camada sai) devolver tudo ao padrão: modo 1, fade 1, sem rampa em curso (o modo não faz nada desde o T4).
 * O fade com duração é uma rampa linear que o `tick(dt)` da sessão anda a cada quadro.
 */
export type PostEngine = { setPostMode(m: PostMode): void; setFade(v: number): void; glitch(seconds: number, strength: number): void };
export type PostControl = PostApi & { tick(dt: number): void };

export const POST_DEFAULT_MODE: PostMode = 1;

export function createPostControl(engine: PostEngine): PostControl {
  let fade = 1;
  let ramp: { from: number; to: number; t: number; dur: number } | null = null;
  const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);
  return {
    mode: (m) => engine.setPostMode(m),
    glitch: (s, seconds) => engine.glitch(seconds, clamp01(s)),
    fade(v, seconds) {
      const to = clamp01(v);
      if (!(seconds > 0)) {
        ramp = null;
        fade = to;
        engine.setFade(fade);
        return;
      }
      ramp = { from: fade, to, t: 0, dur: seconds };
    },
    reset() {
      ramp = null;
      fade = 1;
      engine.setPostMode(POST_DEFAULT_MODE);
      engine.setFade(1);
    },
    tick(dt) {
      if (!ramp) return;
      ramp.t = Math.min(ramp.dur, ramp.t + dt);
      fade = ramp.from + (ramp.to - ramp.from) * (ramp.t / ramp.dur);
      engine.setFade(fade);
      if (ramp.t >= ramp.dur) ramp = null;
    },
  };
}
