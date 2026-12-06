import type { LoopPlayer, LoopStop } from "./music";
import type { RainProfile } from "./rain";

/**
 * A chuva em WebAudio (F6). Um leito contínuo (tambor no telhado + chiado do céu) passa por um passa-baixa e um ganho
 * que o lugar e o fôlego mexem; por cima, gotas no vidro, pingos de calha e o trovão distante, cada um um evento
 * solto com variação (nada se repete igual). PLACEHOLDER: `loop` (chave `rain`) troca o leito pela gravação do dono,
 * que continua passando pelo filtro do lugar; `thunder` (chave `sfx:trovao` nos `overrides`) troca o trovão.
 */
export type RainSound = {
  /** Aplica o perfil do lugar (`tau` = constante de tempo da troca). */
  place(p: RainProfile & { glassRate: number }, tau: number): void;
  /** Fôlego (fase × habituação). */
  breath(gain: number, tau: number): void;
  thunder(strength: number): void;
  /** Agenda gotas e pingos do próximo passo. */
  tick(dt: number): void;
  stop(fade: number): void;
};

export function createRainSound(
  ctx: AudioContext,
  out: AudioNode,
  noise: AudioBuffer,
  rand: () => number,
  hooks: { loop?: LoopPlayer; thunder?: (ctx: AudioContext, out: AudioNode, at: number, scale: number) => void | boolean } = {},
): RainSound {
  const t0 = ctx.currentTime;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, t0);
  const breathGain = ctx.createGain();
  breathGain.gain.value = 1;
  const wall = ctx.createBiquadFilter();
  wall.type = "lowpass";
  wall.Q.value = 0.5;
  wall.frequency.value = 1200;
  wall.connect(breathGain).connect(level).connect(out);
  const sources: AudioScheduledSourceNode[] = [];
  const nodes: AudioNode[] = [level, breathGain, wall];

  // o leito: tambor (faixa média-grave) + chiado (agudo); um LFO lento e torto faz a chuva ondular
  const roofGain = ctx.createGain();
  const hissGain = ctx.createGain();
  let customStop: LoopStop | false = hooks.loop ? hooks.loop(ctx, wall) : false;
  if (!customStop) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const roof = ctx.createBiquadFilter();
    roof.type = "bandpass";
    roof.frequency.value = 800;
    roof.Q.value = 0.45;
    const hiss = ctx.createBiquadFilter();
    hiss.type = "highpass";
    hiss.frequency.value = 4800;
    src.connect(roof).connect(roofGain).connect(wall);
    src.connect(hiss).connect(hissGain).connect(wall);
    // ondulação: dois LFOs lentos de períodos primos entre si (o leito nunca volta ao mesmo ponto)
    for (const [rate, depth] of [
      [0.071, 0.18],
      [0.23, 0.08],
    ]) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate * (0.85 + rand() * 0.3);
      const d = ctx.createGain();
      d.gain.value = depth;
      lfo.connect(d).connect(breathGain.gain);
      lfo.start(t0);
      sources.push(lfo);
      nodes.push(d);
    }
    src.start(t0, rand() * 1.5);
    sources.push(src);
    nodes.push(roof, hiss, roofGain, hissGain);
  }

  let glassRate = 0;
  let splashRate = 0;
  let thunderAmount = 0;
  let thunderCutoff = 300;
  let dead = false;

  const drop = (at: number, freq: number, peak: number, dur: number, q: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), at + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    // gotas e pingos não passam pela parede: estão do lado de cá do vidro (ou na poça ao pé)
    src.connect(bp).connect(g).connect(level);
    src.start(at, rand() * 1.5);
    src.stop(at + dur + 0.02);
  };

  return {
    place(p, tau) {
      const t = ctx.currentTime;
      level.gain.setTargetAtTime(Math.max(0.0001, p.level), t, tau);
      wall.frequency.setTargetAtTime(p.cutoff, t, tau);
      roofGain.gain.setTargetAtTime(p.roof, t, tau);
      hissGain.gain.setTargetAtTime(p.hiss, t, tau);
      glassRate = p.glassRate;
      splashRate = p.splash;
      thunderAmount = p.thunder;
      thunderCutoff = p.thunderCutoff;
    },
    breath(gain, tau) {
      // o LFO soma em cima deste valor-base
      breathGain.gain.setTargetAtTime(gain, ctx.currentTime, tau);
    },
    thunder(strength) {
      if (dead || thunderAmount <= 0) return;
      const at = ctx.currentTime + 0.05;
      const scale = strength * thunderAmount;
      if (hooks.thunder && hooks.thunder(ctx, level, at, scale) !== false) return;
      // estrondo longe: ruído grave que sobe devagar, rola e some; um estalo antes, só ao ar livre
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(thunderCutoff * 1.4, at);
      lp.frequency.exponentialRampToValueAtTime(Math.max(60, thunderCutoff * 0.35), at + 6);
      lp.Q.value = 0.9;
      const g = ctx.createGain();
      const dur = 4.5 + rand() * 3;
      const peak = 0.6 * scale;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), at + 0.6 + rand() * 0.6);
      // o rolar: dois sopros a mais
      g.gain.setTargetAtTime(peak * 0.45, at + 1.4, 0.4);
      g.gain.setTargetAtTime(peak * 0.7, at + 2.2 + rand(), 0.3);
      g.gain.setTargetAtTime(0.0001, at + 3, dur / 4);
      src.connect(lp).connect(g).connect(level);
      src.start(at, rand() * 1.5);
      src.stop(at + dur + 1.5);
    },
    tick(dt) {
      if (dead || !Number.isFinite(dt) || dt <= 0) return;
      const step = Math.min(dt, 0.25);
      const at = ctx.currentTime + 0.03;
      // Poisson aproximado: a chance de uma gota neste passo
      if (glassRate > 0 && rand() < glassRate * step) drop(at + rand() * step, 2600 + rand() * 2600, 0.05 + rand() * 0.05, 0.03 + rand() * 0.03, 8);
      if (splashRate > 0 && rand() < splashRate * step) drop(at + rand() * step, 500 + rand() * 900, 0.1 + rand() * 0.1, 0.06 + rand() * 0.08, 2.5);
    },
    stop(fade) {
      if (dead) return;
      dead = true;
      const t = ctx.currentTime;
      level.gain.cancelScheduledValues(t);
      level.gain.setValueAtTime(Math.max(0.0001, level.gain.value), t);
      level.gain.exponentialRampToValueAtTime(0.0001, t + fade);
      if (customStop) customStop(fade);
      customStop = false;
      for (const s of sources) s.stop(t + fade + 0.05);
      setTimeout(() => {
        for (const n of nodes) n.disconnect();
      }, (fade + 0.2) * 1000);
    },
  };
}
