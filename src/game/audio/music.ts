import { CROSSFADE, cueFor, midiHz, MOMENT_SHAPE, SALAO, type Cue, type MusicMoment, type MusicStyle, type MusicWeather } from "./score";
import type { SoundZone } from "./zones";

/**
 * Motor da trilha por sala (F6, WebAudio puro, PLACEHOLDER dos stems do dono). Cada sala é uma "cena": seus drones,
 * seu reverbo e seus eventos; trocar de sala abre a cena nova e fecha a velha em cruzamento (`CROSSFADE`). Os momentos
 * do episódio mexem só no mestre (`MOMENT_SHAPE`).
 *
 * PONTO DE TROCA: `loop(zona)` devolve o laço do dono para a sala (um `AudioBufferSourceNode` em laço ligado a `out`)
 * e a cena procedural não nasce.
 */
export type LoopStop = (fade: number) => void;
/** Laço do dono numa sala: toca em `out` e devolve como parar; `false` = não tenho (a receita procedural toca). */
export type LoopPlayer = (ctx: AudioContext, out: AudioNode) => LoopStop | false;

export type Music = {
  cue(zone: SoundZone, weather: MusicWeather): void;
  moment(m: MusicMoment | null): void;
  style(s: MusicStyle): void;
  /** Agenda os próximos eventos (chamado por quadro com o tempo de jogo). */
  tick(dt: number): void;
  stop(fade: number): void;
  readonly zone: SoundZone | null;
};

type Scene = { key: string; gain: GainNode; stoppers: AudioScheduledSourceNode[]; nodes: AudioNode[]; next: number; clock: number; bar: number; stop?: LoopStop; cue: Cue };

/** Reverbo de sala: ruído estéreo que decai (cauda `seconds`), gerado uma vez por cena. */
function impulse(ctx: BaseAudioContext, seconds: number, rand: () => number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * Math.max(0.2, seconds)));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (rand() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  return buf;
}

export function createMusic(
  ctx: AudioContext,
  out: AudioNode,
  opts: { style?: MusicStyle; rand?: () => number; noise: AudioBuffer; loop?: (zone: SoundZone) => LoopPlayer | undefined },
): Music {
  const rand = opts.rand ?? Math.random;
  let style: MusicStyle = opts.style ?? "arquivo";
  let zone: SoundZone | null = null;
  let weather: MusicWeather = "cigarras";
  let moment: MusicMoment | null = null;
  let scene: Scene | null = null;
  let stopped = false;

  // mestre: momento (ganho e passa-baixa) e a fita (oscilação de afinação compartilhada pelas vozes)
  const master = ctx.createGain();
  master.gain.value = 1;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 20000;
  tone.connect(master).connect(out);
  const wow = ctx.createOscillator();
  wow.frequency.value = 0.37;
  const wowDepth = ctx.createGain();
  wowDepth.gain.value = 6; // cents
  wow.connect(wowDepth);
  wow.start();

  const now = () => ctx.currentTime;
  const detuned = (osc: OscillatorNode) => {
    wowDepth.connect(osc.detune);
    return osc;
  };

  /** Uma voz que segura (pad): dois dentes de serra desafinados num passa-baixa que respira. */
  const padVoice = (s: Scene, freq: number, gain: number, cutoff: number, into: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = gain;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = cutoff;
    lp.Q.value = 0.7;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05 + rand() * 0.08;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = cutoff * 0.35;
    lfo.connect(lfoDepth).connect(lp.frequency);
    for (const cents of [-7, 6]) {
      const o = detuned(ctx.createOscillator());
      o.type = "sawtooth";
      o.frequency.value = freq;
      o.detune.value = cents;
      o.connect(lp);
      o.start();
      s.stoppers.push(o);
    }
    lp.connect(g).connect(into);
    lfo.start();
    s.stoppers.push(lfo);
    s.nodes.push(g, lp, lfoDepth);
  };

  const sine = (s: Scene, freq: number, gain: number, into: AudioNode) => {
    const o = detuned(ctx.createOscillator());
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    o.connect(g).connect(into);
    o.start();
    s.stoppers.push(o);
    s.nodes.push(g);
  };

  /** Ruído afinado (fita): uma banda estreita de ruído numa nota, que incha e desincha devagar. */
  const noiseChoir = (s: Scene, freq: number, gain: number, into: AudioNode) => {
    const src = ctx.createBufferSource();
    src.buffer = opts.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = 28;
    const g = ctx.createGain();
    g.gain.value = gain;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.03 + rand() * 0.06;
    const depth = ctx.createGain();
    depth.gain.value = gain * 0.8;
    lfo.connect(depth).connect(g.gain);
    src.connect(bp).connect(g).connect(into);
    src.start(now(), rand() * 1.5);
    lfo.start();
    s.stoppers.push(src, lfo);
    s.nodes.push(bp, g, depth);
  };

  // ---- eventos (notas soltas) ----
  const env = (at: number, peak: number, attack: number, dur: number) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + dur);
    return g;
  };
  /** Sino: parciais inarmônicos que decaem (1; 2,76; 5,4). */
  const bell = (into: AudioNode, freq: number, at: number, peak: number) => {
    [
      [1, 1, 3.5],
      [2.76, 0.4, 1.8],
      [5.4, 0.18, 0.9],
    ].forEach(([ratio, g, dur]) => {
      const o = detuned(ctx.createOscillator());
      o.frequency.value = freq * ratio;
      const e = env(at, peak * g, 0.006, dur);
      o.connect(e).connect(into);
      o.start(at);
      o.stop(at + dur + 0.1);
    });
  };
  /** Piano de salão longe: martelo (ruído curto) e parciais harmônicos que decaem rápido no agudo. */
  const piano = (into: AudioNode, freq: number, at: number, peak: number) => {
    [
      [1, 1, 2.6],
      [2, 0.45, 1.6],
      [3, 0.2, 0.9],
      [4, 0.1, 0.6],
    ].forEach(([ratio, g, dur]) => {
      const o = detuned(ctx.createOscillator());
      o.type = ratio === 1 ? "triangle" : "sine";
      o.frequency.value = freq * ratio;
      const e = env(at, peak * g, 0.004, dur * Math.min(1.6, 260 / freq + 0.6));
      o.connect(e).connect(into);
      o.start(at);
      o.stop(at + dur * 1.6 + 0.1);
    });
    const hammer = ctx.createBufferSource();
    hammer.buffer = opts.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.value = freq * 4;
    const e = env(at, peak * 0.15, 0.002, 0.04);
    hammer.connect(hp).connect(e).connect(into);
    hammer.start(at, rand());
    hammer.stop(at + 0.08);
  };
  /** Inchaço ao contrário (fita): a nota cresce do nada e corta seca. */
  const reverseSwell = (into: AudioNode, freq: number, at: number, peak: number) => {
    const o = detuned(ctx.createOscillator());
    o.type = "triangle";
    o.frequency.value = freq;
    const g = ctx.createGain();
    const dur = 2.2 + rand() * 1.5;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), at + dur);
    g.gain.linearRampToValueAtTime(0.0001, at + dur + 0.03);
    o.connect(g).connect(into);
    o.start(at);
    o.stop(at + dur + 0.1);
  };
  /** Pulso de relógio (fita): madeira seca, abafada. */
  const tick = (into: AudioNode, at: number, peak: number) => {
    const src = ctx.createBufferSource();
    src.buffer = opts.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1300 + rand() * 500;
    bp.Q.value = 7;
    const e = env(at, peak, 0.001, 0.05);
    src.connect(bp).connect(e).connect(into);
    src.start(at, rand());
    src.stop(at + 0.1);
  };

  const pickTone = (c: Cue, octave = 1) => c.root + c.chord[Math.floor(rand() * c.chord.length)] + 12 * octave;

  /** O que toca a cada evento da cena, por estilo. Devolve quantos segundos até o próximo. */
  const event = (s: Scene, into: AudioNode): number => {
    const c = s.cue;
    const at = now() + 0.05;
    const gap = 60 / Math.max(0.5, c.density);
    if (style === "arquivo") {
      bell(into, midiHz(pickTone(c, c.root > 58 ? 1 : 2)), at, 0.02 * c.level);
      if (rand() < 0.3) bell(into, midiHz(pickTone(c, 2)), at + 0.8 + rand() * 1.5, 0.012 * c.level);
      return gap * (0.5 + rand());
    }
    if (style === "salao") {
      // um compasso do tema: o acorde quebrado, às vezes a frase por cima
      const bar = SALAO.progression[s.bar % SALAO.progression.length];
      const base = c.root > 58 ? c.root - 12 : c.root;
      const roll = 0.06 + rand() * 0.05;
      bar.forEach((n, i) => piano(into, midiHz(base + n), at + i * roll, (i === 0 ? 0.042 : 0.026) * c.level));
      if (s.bar % 8 >= 4 && rand() < 0.75) {
        const phrase = SALAO.theme;
        const step = SALAO.bar / phrase.length;
        phrase.forEach((n, i) => {
          if (rand() < 0.85) piano(into, midiHz(base + n), at + 0.4 + i * step * (0.9 + rand() * 0.25), 0.034 * c.level);
        });
      }
      s.bar += 1;
      // a sala mais quieta toca menos (o piano para às vezes)
      return SALAO.bar * (rand() < 0.15 + (1 - c.level) * 0.3 ? 2 : 1) * (0.95 + rand() * 0.15);
    }
    // fita: pulsos irregulares e, às vezes, um inchaço ao contrário
    const n = 2 + Math.floor(rand() * 4);
    let t = at;
    for (let i = 0; i < n; i++) {
      tick(into, t, 0.04 * c.level);
      t += 0.42 + rand() * 0.5;
    }
    if (rand() < 0.45) reverseSwell(into, midiHz(pickTone(c, 1)), at + rand() * 2, 0.03 * c.level);
    return gap * (0.4 + rand() * 0.9);
  };

  const buildScene = (z: SoundZone, c: Cue, key: string): Scene => {
    const t = now();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.setTargetAtTime(c.level, t, CROSSFADE / 3);
    const s: Scene = { key, gain, stoppers: [], nodes: [], next: 1.5 + rand() * 2, clock: 0, bar: 0, cue: c };
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = c.cutoff;
    const dry = ctx.createGain();
    dry.gain.value = 1 - c.wet * 0.5;
    const wet = ctx.createGain();
    wet.gain.value = c.wet;
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, c.reverb, rand);
    lp.connect(dry).connect(gain);
    lp.connect(verb).connect(wet).connect(gain);
    s.nodes.push(lp, dry, wet, verb);
    let into: AudioNode = lp;
    if (c.pulse) {
      const trem = ctx.createGain();
      trem.gain.value = 0.75;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = c.pulse;
      const d = ctx.createGain();
      d.gain.value = 0.25;
      lfo.connect(d).connect(trem.gain);
      lfo.start();
      trem.connect(lp);
      s.stoppers.push(lfo);
      s.nodes.push(trem, d);
      into = trem;
    }
    gain.connect(tone);
    (s as Scene & { into: AudioNode }).into = into;
    const custom = opts.loop?.(z)?.(ctx, gain);
    if (custom) {
      s.stop = custom;
      s.next = Infinity;
      return s;
    }
    // os drones da sala
    const root = midiHz(c.root);
    if (style === "arquivo") {
      c.chord.forEach((n) => padVoice(s, midiHz(c.root + n), 0.011, c.cutoff * 0.7, into));
      sine(s, root / 2, 0.02, into);
    } else if (style === "salao") {
      // o tom do salão vazio: um grave quase parado e o chiado da fita
      sine(s, root / 2, 0.012, into);
      noiseChoir(s, 5200, 0.006, into);
    } else {
      c.chord.forEach((n) => noiseChoir(s, midiHz(c.root + n + 12), 0.065, into));
      sine(s, root / 2, 0.016, into);
    }
    return s;
  };

  const closeScene = (s: Scene, fade: number) => {
    const t = now();
    s.gain.gain.cancelScheduledValues(t);
    s.gain.gain.setValueAtTime(Math.max(0.0001, s.gain.gain.value), t);
    s.gain.gain.setTargetAtTime(0.0001, t, fade / 4);
    s.stop?.(fade);
    for (const o of s.stoppers) o.stop(t + fade + 0.1);
    setTimeout(() => {
      s.gain.disconnect();
      for (const n of s.nodes) n.disconnect();
    }, (fade + 0.3) * 1000);
  };

  const sync = (fade = CROSSFADE) => {
    if (stopped || !zone) return;
    const key = `${style}:${zone}:${weather === "chuva" ? "chuva" : "seco"}`;
    if (scene?.key === key) return;
    if (scene) closeScene(scene, fade);
    scene = buildScene(zone, cueFor(zone, weather), key);
  };

  const applyMoment = () => {
    const shape = MOMENT_SHAPE[moment ?? "normal"];
    const t = now();
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
    master.gain.setTargetAtTime(Math.max(0.0001, shape.gain), t, shape.tau);
    tone.frequency.setTargetAtTime(Math.min(20000, 20000 * shape.cutoff), t, shape.tau);
    wowDepth.gain.setTargetAtTime(6 * shape.wobble, t, shape.tau);
  };

  return {
    get zone() {
      return zone;
    },
    cue(z, w) {
      const moved = z !== zone;
      zone = z;
      weather = w;
      // o silêncio das cigarras prende o ar; a chuva (ou a volta delas) solta
      if (w === "silencio" && moment === null) {
        moment = "suspense";
        applyMoment();
      } else if (w !== "silencio" && moment === "suspense") {
        moment = null;
        applyMoment();
      }
      sync(moved ? CROSSFADE : CROSSFADE * 1.5);
    },
    moment(m) {
      if (m === moment) return;
      moment = m;
      applyMoment();
    },
    style(s) {
      if (s === style) return;
      style = s;
      sync(1.5);
    },
    tick(dt) {
      const s = scene;
      if (stopped || !s || !Number.isFinite(dt)) return;
      s.clock += Math.max(0, Math.min(dt, 0.5));
      if (s.clock < s.next) return;
      // sem eventos no apagão e no fim (o mestre está calado, não enche a fila)
      if (moment === "apagao" || moment === "fim") {
        s.next = s.clock + 2;
        return;
      }
      s.next = s.clock + event(s, (s as Scene & { into: AudioNode }).into);
    },
    stop(fade) {
      if (stopped) return;
      stopped = true;
      if (scene) closeScene(scene, fade);
      scene = null;
      wow.stop(now() + fade + 0.1);
      setTimeout(() => {
        master.disconnect();
        tone.disconnect();
        wowDepth.disconnect();
      }, (fade + 0.4) * 1000);
    },
  };
}
