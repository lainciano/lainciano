import type { LoopPlayer, LoopStop } from "./music";
import type { RainMix } from "./rain";

/**
 * A chuva em WebAudio (F6). UMA chuva (o mesmo ruído) por dois caminhos que a mistura do lugar (`RainMix`) dosa:
 * FORA, larga (lavado de banda cheia + chiado do céu) com gotículas nas folhas e pingos soltos; DENTRO, a mesma chuva
 * atrás das paredes (passa-baixa que o fundo da casa fecha) com o corpo de madeira do telhado e o tamborilar grave.
 * Por cima, gotas no vidro e o trovão distante. Dois LFOs tortos e o fôlego fazem a chuva ondular, sem laço igual.
 * PLACEHOLDER: `loop` (chave `rain`) troca o leito pela gravação do dono, que passa pelos MESMOS dois caminhos;
 * `thunder` (chave `sfx:trovao` nos `overrides`) troca o trovão.
 */
export type RainSound = {
  /** Aplica a mistura do lugar (`tau` = constante de tempo da troca). */
  place(m: RainMix, tau: number): void;
  /** Fôlego (fase × habituação). */
  breath(gain: number, tau: number): void;
  thunder(strength: number): void;
  /** Agenda gotas, pingos e batidas do próximo passo. */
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
  breathGain.connect(level).connect(out);
  const sources: AudioScheduledSourceNode[] = [];
  const nodes: AudioNode[] = [level, breathGain];
  const node = <T extends AudioNode>(n: T): T => {
    nodes.push(n);
    return n;
  };
  const biquad = (type: BiquadFilterType, freq: number, q = 0.7, gain = 0) => {
    const f = node(ctx.createBiquadFilter());
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.gain.value = gain;
    return f;
  };

  // o leito: um só, que entra nos dois caminhos
  const bed = node(ctx.createGain());
  // FORA: lavado de banda cheia (um pouco escuro, como chuva longe no mato) + chiado do céu perto
  const outBus = node(ctx.createGain());
  outBus.gain.value = 0.0001;
  const wash = biquad("lowpass", 6500, 0.5);
  const washTilt = biquad("lowshelf", 300, 0.7, -6);
  const washGain = node(ctx.createGain());
  washGain.gain.value = 0.55;
  bed.connect(wash).connect(washTilt).connect(washGain).connect(outBus);
  const sky = biquad("highpass", 3200, 0.5);
  const skyGain = node(ctx.createGain());
  skyGain.gain.value = 0.3;
  bed.connect(sky).connect(skyGain).connect(outBus);
  outBus.connect(breathGain);
  // DENTRO: a parede fecha o agudo; a madeira do telhado ressoa no grave-médio
  const inBus = node(ctx.createGain());
  inBus.gain.value = 0.0001;
  const muffle = biquad("lowpass", 900, 0.5);
  const wood = biquad("peaking", 290, 1.1, 7);
  const roomLow = biquad("lowshelf", 140, 0.7, 3);
  // o que bate no telhado entra antes da parede (é abafado junto)
  const roofIn = node(ctx.createGain());
  bed.connect(muffle);
  roofIn.connect(muffle);
  muffle.connect(wood).connect(roomLow).connect(inBus).connect(breathGain);

  // gotas no vidro e trovão: do lado de cá, no nível de antes (o leito é que se divide)
  const glassBus = node(ctx.createGain());
  glassBus.gain.value = 0.035;
  glassBus.connect(level);
  const thunderBus = node(ctx.createGain());
  thunderBus.gain.value = 0.06;
  thunderBus.connect(level);

  let customStop: LoopStop | false = hooks.loop ? hooks.loop(ctx, bed) : false;
  if (!customStop) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.connect(bed);
    src.start(t0, rand() * 1.5);
    sources.push(src);
  }
  // ondulação: dois LFOs lentos de períodos primos entre si (a chuva nunca volta ao mesmo ponto)
  for (const [rate, depth] of [
    [0.071, 0.18],
    [0.23, 0.08],
  ]) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate * (0.85 + rand() * 0.3);
    const d = node(ctx.createGain());
    d.gain.value = depth;
    lfo.connect(d).connect(breathGain.gain);
    lfo.start(t0);
    sources.push(lfo);
  }

  let glassRate = 0;
  let patterRate = 0;
  let detailRate = 0;
  let dripRate = 0;
  let thunderAmount = 0;
  let thunderCutoff = 300;
  let dead = false;

  /** Um evento curto de ruído filtrado (gota, pingo, batida) para `into`. */
  const hit = (into: AudioNode, at: number, freq: number, peak: number, dur: number, q: number) => {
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
    src.connect(bp).connect(g).connect(into);
    src.start(at, rand() * 1.5);
    src.stop(at + dur + 0.02);
  };
  /** Quantos eventos de taxa `rate`/s cabem em `step` s (sem perder os que passam de 1 por passo). */
  const count = (rate: number, step: number) => {
    const n = rate * step;
    return Math.floor(n) + (rand() < n - Math.floor(n) ? 1 : 0);
  };

  return {
    place(m, tau) {
      const t = ctx.currentTime;
      // o nível geral fica fixo; quem anda é a mistura dos dois caminhos
      level.gain.setTargetAtTime(1, t, tau);
      outBus.gain.setTargetAtTime(Math.max(0.0001, m.outside), t, tau);
      inBus.gain.setTargetAtTime(Math.max(0.0001, m.inside), t, tau);
      muffle.frequency.setTargetAtTime(m.muffle, t, tau);
      glassRate = m.glassRate;
      patterRate = m.patter;
      detailRate = m.detail;
      dripRate = m.drips;
      thunderAmount = m.thunder;
      thunderCutoff = m.thunderCutoff;
    },
    breath(gain, tau) {
      // o LFO soma em cima deste valor-base
      breathGain.gain.setTargetAtTime(gain, ctx.currentTime, tau);
    },
    thunder(strength) {
      if (dead || thunderAmount <= 0) return;
      const at = ctx.currentTime + 0.05;
      const scale = strength * thunderAmount;
      if (hooks.thunder && hooks.thunder(ctx, thunderBus, at, scale) !== false) return;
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
      src.connect(lp).connect(g).connect(thunderBus);
      src.start(at, rand() * 1.5);
      src.stop(at + dur + 1.5);
    },
    tick(dt) {
      if (dead || !Number.isFinite(dt) || dt <= 0) return;
      const step = Math.min(dt, 0.25);
      const at = ctx.currentTime + 0.03;
      const when = () => at + rand() * step;
      // FORA: gotículas nas folhas (agudas, curtíssimas) e pingos grossos que caem delas
      for (let i = count(detailRate, step); i > 0; i--) hit(outBus, when(), 2600 + rand() * 6000, 0.25 + rand() * 0.35, 0.008 + rand() * 0.014, 1.4);
      for (let i = count(dripRate, step); i > 0; i--) hit(outBus, when(), 700 + rand() * 1500, 0.9 + rand() * 0.8, 0.05 + rand() * 0.07, 7);
      // DENTRO: o tamborilar no telhado de madeira (batidas graves, passam pela parede)
      for (let i = count(patterRate, step); i > 0; i--) hit(roofIn, when(), 170 + rand() * 380, 0.9 + rand() * 1.1, 0.05 + rand() * 0.08, 2.4);
      // gotas no vidro: do lado de cá, nítidas
      for (let i = count(glassRate, step); i > 0; i--) hit(glassBus, when(), 2600 + rand() * 2600, 0.05 + rand() * 0.05, 0.03 + rand() * 0.03, 8);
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
