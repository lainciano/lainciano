import { CROSSFADE, cueFor, ENTRY, midiHz, MOMENT_SHAPE, pivotIndex, SALAO_ROOMS, SUSPENSE_CHORD, type Arrangement, type Chord, type Cue, type MusicMoment, type MusicStyle, type MusicWeather, type ThemeVoice } from "./score";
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

type Scene = {
  key: string;
  gain: GainNode;
  /** O filtro da porta: abre quando a sala chega, fecha quando ela fica para trás da parede. */
  door: BiquadFilterNode;
  into: AudioNode;
  stoppers: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  next: number;
  clock: number;
  bar: number;
  stop?: LoopStop;
  cue: Cue;
  arr: Arrangement;
  /** Segundos em que a cena ainda toca depois de fechada (a frase termina enquanto a sala se afasta). */
  closing: number;
};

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

/** Quanto a trilha entra na mistura do jogo (−4 dB, pedido do dono em 07/12). */
export const MUSIC_TRIM = 0.63;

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
  // o plano da trilha na mistura (dono, 07/12: "a trilha está um pouco alta"): −4 dB fixos, separados do `master` dos momentos
  const trim = ctx.createGain();
  trim.gain.value = MUSIC_TRIM;
  tone.connect(master).connect(trim).connect(out);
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

  /** Envelope de nota longa: sobe em `attack`, segura, solta em `release`. */
  const swell = (at: number, peak: number, attack: number, dur: number, release: number) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.setValueAtTime(peak, at + Math.max(attack, dur));
    g.gain.linearRampToValueAtTime(0, at + Math.max(attack, dur) + release);
    return g;
  };
  /** Vibrato próprio da nota (cents), que só entra depois do ataque, como o arco. */
  const vibrato = (oscs: OscillatorNode[], at: number, end: number, rate: number, cents: number) => {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate * (0.92 + rand() * 0.16);
    const d = ctx.createGain();
    d.gain.setValueAtTime(0, at);
    d.gain.linearRampToValueAtTime(cents, at + 0.7);
    lfo.connect(d);
    for (const o of oscs) d.connect(o.detune);
    lfo.start(at);
    lfo.stop(end);
  };
  /** Cordas (violino, naipe, violoncelo): dois dentes de serra desafinados num passa-baixa de corpo de madeira. */
  const strings = (
    into: AudioNode,
    freq: number,
    at: number,
    dur: number,
    peak: number,
    o: { attack?: number; cutoff?: number; tremolo?: boolean; glideFrom?: number; vib?: number } = {},
  ) => {
    const attack = o.attack ?? 1.2;
    const release = 1.4;
    const end = at + Math.max(attack, dur) + release + 0.1;
    const body = ctx.createBiquadFilter();
    body.type = "lowpass";
    body.frequency.value = o.cutoff ?? 2400;
    body.Q.value = 0.9;
    const e = swell(at, peak, attack, dur, release);
    const oscs = [-9, 8].map((cents) => {
      const osc = detuned(ctx.createOscillator());
      osc.type = "sawtooth";
      osc.detune.value = cents;
      if (o.glideFrom) {
        osc.frequency.setValueAtTime(o.glideFrom, at);
        osc.frequency.exponentialRampToValueAtTime(freq, at + 0.6);
      } else osc.frequency.value = freq;
      osc.connect(body);
      osc.start(at);
      osc.stop(end);
      return osc;
    });
    vibrato(oscs, at, end, 5.3, o.vib ?? 9);
    if (o.tremolo) {
      // trêmulo de arco: o volume pulsa rápido e irregular
      const trem = ctx.createGain();
      trem.gain.value = 0.55;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 9 + rand() * 3;
      const d = ctx.createGain();
      d.gain.value = 0.45;
      lfo.connect(d).connect(trem.gain);
      lfo.start(at);
      lfo.stop(end);
      body.connect(trem).connect(e).connect(into);
    } else body.connect(e).connect(into);
  };
  /** Pizzicato / contrabaixo: corda beliscada, grave e curta. */
  const pluck = (into: AudioNode, freq: number, at: number, peak: number, decay = 0.7) => {
    const o = detuned(ctx.createOscillator());
    o.type = "triangle";
    o.frequency.value = freq;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(freq * 6, at);
    lp.frequency.exponentialRampToValueAtTime(freq * 1.5, at + decay);
    const e = env(at, peak, 0.006, decay);
    o.connect(lp).connect(e).connect(into);
    o.start(at);
    o.stop(at + decay + 0.1);
  };
  /** Violão de náilon: corda dedilhada, brilho que fecha rápido e corpo de madeira. */
  const nylon = (into: AudioNode, freq: number, at: number, peak: number) => {
    const body = ctx.createBiquadFilter();
    body.type = "peaking";
    body.frequency.value = 220;
    body.gain.value = 5;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(Math.min(9000, freq * 9), at);
    lp.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 1.8), at + 0.6);
    const decay = Math.min(3.2, 1.2 + 200 / freq);
    [
      ["sawtooth", 1, 0.45],
      ["triangle", 1, 1],
      ["sine", 2, 0.18],
    ].forEach(([type, ratio, g]) => {
      const o = detuned(ctx.createOscillator());
      o.type = type as OscillatorType;
      o.frequency.value = freq * (ratio as number);
      const e = env(at, peak * (g as number), 0.003, decay);
      o.connect(e).connect(lp);
      o.start(at);
      o.stop(at + decay * 1.6 + 0.1);
    });
    lp.connect(body).connect(into);
  };
  /** Vassourinha na caixa: um sopro de ruído curto. */
  const brush = (into: AudioNode, at: number, peak: number) => {
    const src = ctx.createBufferSource();
    src.buffer = opts.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 3800 + rand() * 1200;
    bp.Q.value = 0.8;
    const e = env(at, peak, 0.035, 0.16 + rand() * 0.08);
    src.connect(bp).connect(e).connect(into);
    src.start(at, rand() * 1.5);
    src.stop(at + 0.35);
  };
  /** Clarinete: onda quadrada (só os harmônicos ímpares) num passa-baixa, com vibrato discreto. */
  const clarinet = (into: AudioNode, freq: number, at: number, dur: number, peak: number) => {
    const o = detuned(ctx.createOscillator());
    o.type = "square";
    o.frequency.value = freq;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1500;
    const e = swell(at, peak, 0.07, dur, 0.18);
    o.connect(lp).connect(e).connect(into);
    const end = at + dur + 0.3;
    vibrato([o], at, end, 4.8, 6);
    o.start(at);
    o.stop(end);
  };
  /** Vibrafone: barra de metal (fundamental e o parcial 4×) com o motor do trêmulo. */
  const vibes = (into: AudioNode, freq: number, at: number, peak: number) => {
    const trem = ctx.createGain();
    trem.gain.value = 0.7;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const d = ctx.createGain();
    d.gain.value = 0.3;
    lfo.connect(d).connect(trem.gain);
    [
      [1, 1, 2.4],
      [4, 0.18, 0.6],
    ].forEach(([ratio, g, dur]) => {
      const o = detuned(ctx.createOscillator());
      o.frequency.value = freq * ratio;
      const e = env(at, peak * g, 0.004, dur);
      o.connect(e).connect(trem);
      o.start(at);
      o.stop(at + dur + 0.1);
    });
    trem.connect(into);
    lfo.start(at);
    lfo.stop(at + 2.6);
  };
  const themeNote = (voice: ThemeVoice, into: AudioNode, midi: number, at: number, dur: number, level: number) => {
    if (voice === "piano") piano(into, midiHz(midi), at, 0.034 * level);
    else if (voice === "violino") strings(into, midiHz(midi), at, dur * 0.95, 0.03 * level, { attack: 0.25, cutoff: 3200, vib: 14 });
    else if (voice === "clarinete") clarinet(into, midiHz(midi - 12), at, dur * 0.9, 0.022 * level);
    else if (voice === "vibrafone") vibes(into, midiHz(midi), at, 0.03 * level);
    else bell(into, midiHz(midi + 12), at, 0.022 * level);
  };

  /** Voicing: o baixo entre Dó1 e Sol2; as vozes de cima dobradas para caber entre Mi3 e Mi5. */
  const bassOf = (a: Arrangement, ch: Chord) => {
    let n = a.tonic + ch.notes[0] - 12;
    while (n > 43) n -= 12;
    while (n < 31) n += 12;
    return n;
  };
  const upperOf = (a: Arrangement, ch: Chord) =>
    ch.notes.map((x) => {
      let n = a.tonic + x + 12;
      while (n > 76) n -= 12;
      while (n < 52) n += 12;
      return n;
    });

  /** Um compasso do arranjo da sala (salão): agenda todas as partes e devolve a duração do compasso. */
  const salaoBar = (s: Scene, into: AudioNode): number => {
    const a = s.arr;
    const L = s.cue.level * (a.gain ?? 1);
    const beat = (60 / a.bpm) * (1 + (rand() - 0.5) * a.rubato * 0.3);
    const barDur = beat * a.meter;
    const at = now() + 0.05;
    const nudge = () => (rand() - 0.5) * a.rubato * 0.08;
    const changed = s.bar % a.hold === 0;
    const span = barDur * a.hold;
    const comp = s.clock >= ENTRY.comp;
    const bar = s.bar;
    s.bar += 1;
    if (moment === "suspense") {
      if (changed) for (const n of upperOf(a, SUSPENSE_CHORD)) strings(into, midiHz(n + 12), at + rand() * 0.4, span, 0.006 * L, { tremolo: true, attack: 2 });
      return barDur;
    }
    const ch = a.chords[Math.floor(bar / a.hold) % a.chords.length];
    const bass = bassOf(a, ch);
    const up = upperOf(a, ch);
    for (const part of a.parts) {
      const isComp = part.startsWith("piano") || part === "escovinha" || part === "violino" || part === "violao";
      if (isComp && !comp) continue;
      switch (part) {
        case "piano-balada": {
          if (!changed && rand() < 0.4) break;
          piano(into, midiHz(bass), at + nudge(), 0.036 * L);
          const roll = 0.07 + rand() * 0.06;
          up.forEach((n, i) => piano(into, midiHz(n), at + 0.04 + i * roll, 0.024 * L));
          if (a.meter === 4) piano(into, midiHz(bass + 7), at + beat * 2 + nudge(), 0.016 * L);
          break;
        }
        case "piano-valsa":
          piano(into, midiHz(bass), at + nudge(), 0.04 * L);
          for (const b of [1, 2]) up.slice(0, 3).forEach((n) => piano(into, midiHz(n), at + beat * b + nudge(), 0.014 * L));
          break;
        case "piano-comp":
          // acordes curtos no 2 e no 4, um pouco atrás do tempo
          for (const b of [1, 3]) up.forEach((n) => piano(into, midiHz(n), at + beat * b + beat * 0.08 + nudge(), 0.015 * L));
          break;
        case "piano-solto":
          if (rand() < 0.6) piano(into, midiHz(rand() < 0.5 ? bass : up[Math.floor(rand() * up.length)] - 12), at + rand() * beat, 0.03 * L);
          break;
        case "cordas":
          if (changed) up.slice(0, 4).forEach((n) => strings(into, midiHz(n), at + rand() * 0.3, span, 0.009 * L, { attack: 1.6, cutoff: 2000 }));
          break;
        case "cordas-tremolo":
          if (changed) up.slice(0, 4).forEach((n) => strings(into, midiHz(n + 12), at + rand() * 0.5, span, 0.006 * L, { tremolo: true, attack: 2.2, cutoff: 3400 }));
          break;
        case "violino":
          if (changed && rand() < 0.6) {
            const n = up[up.length - 1] + (rand() < 0.5 ? 12 : 0);
            strings(into, midiHz(n), at + beat * rand(), span * 0.9, 0.022 * L, { attack: 1.4, cutoff: 3600, vib: 12, glideFrom: rand() < 0.3 ? midiHz(n - 1) : undefined });
          }
          break;
        case "violoncelo":
          if (changed) strings(into, midiHz(bass + 12), at, span, 0.022 * L, { attack: 1.5, cutoff: 900 });
          break;
        case "pizz":
          pluck(into, midiHz(bass), at + nudge(), 0.07 * L);
          break;
        case "pizz-anda": {
          // baixo andando: fundamental, terça ou quinta, quinta, e uma aproximação cromática do próximo acorde
          const next = a.chords[Math.floor((bar + 1) / a.hold) % a.chords.length];
          const nb = bassOf(a, next);
          const walk = [bass, bass + (ch.notes.includes(4) || ch.notes[1] - ch.notes[0] === 4 ? 4 : 3), bass + 7, nb + (rand() < 0.5 ? 1 : -1)];
          walk.forEach((n, i) => pluck(into, midiHz(n), at + beat * i + nudge(), 0.055 * L, 0.45));
          break;
        }
        case "escovinha":
          for (const b of [1, 3]) brush(into, at + beat * b + nudge(), 0.05 * L);
          if (rand() < 0.4) brush(into, at + beat * 2.5, 0.025 * L);
          break;
        case "violao": {
          // polegar no baixo (às vezes atrasado), os dedos escolhem 2 a 5 notas do acorde em lugares soltos do compasso;
          // de vez em quando só um acorde rasgado devagar e o resto deixa soar
          const thumb = changed || rand() < 0.5;
          if (thumb) nylon(into, midiHz(bass), at + (rand() < 0.25 ? beat * 0.5 : 0) + nudge(), 0.05 * L);
          if (rand() < 0.2) {
            up.forEach((n, i) => nylon(into, midiHz(n), at + beat * 0.02 + i * (0.05 + rand() * 0.04), 0.022 * L));
            break;
          }
          const slots = [0.5, 1, 1.5, 2, 2.5, 3, 3.5].filter(() => rand() < 0.5).slice(0, 2 + Math.floor(rand() * 4));
          let prev = -1;
          for (const b of slots) {
            let k = Math.floor(rand() * up.length);
            if (k === prev) k = (k + 1) % up.length;
            prev = k;
            nylon(into, midiHz(up[k]), at + beat * b + nudge(), (0.02 + rand() * 0.012) * L);
          }
          break;
        }
        case "coracao":
          if (rand() < 0.7) {
            const t = at + rand() * beat;
            pluck(into, midiHz(a.tonic - 24), t, 0.09 * L, 0.5);
            pluck(into, midiHz(a.tonic - 24), t + 0.28, 0.06 * L, 0.5);
          }
          break;
      }
    }
    const th = a.theme;
    if (th && s.clock >= ENTRY.theme && bar % th.every === 0 && rand() < 0.8) {
      let t = at + beat * (a.meter - 1); // a frase entra no último tempo (anacruse)
      for (const [n, beats] of th.notes) {
        const d = beats * beat * (1 + (rand() - 0.5) * a.rubato * 0.2);
        themeNote(th.voice, into, a.tonic + 12 + n, t, d, L);
        t += d;
      }
    }
    return barDur;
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
    if (style === "salao") return salaoBar(s, into);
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
    // a porta: a sala chega de trás da parede (o filtro abre devagar, em curva exponencial)
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.exponentialRampToValueAtTime(c.cutoff, t + CROSSFADE * 0.9);
    const s: Scene = { key, gain, door: lp, into: lp, stoppers: [], nodes: [], next: 1.5 + rand() * 2, clock: 0, bar: 0, cue: c, arr: SALAO_ROOMS[z], closing: 0 };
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
    if (style === "salao" && s.arr.radio) {
      // rádio de pilha: só a faixa média passa, e o chiado da estação por baixo
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 380;
      const lo = ctx.createBiquadFilter();
      lo.type = "lowpass";
      lo.frequency.value = 2600;
      hp.connect(lo).connect(into);
      noiseChoir(s, 3500, 0.004, into);
      s.nodes.push(hp, lo);
      into = hp;
    }
    gain.connect(tone);
    s.into = into;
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
      // o tom do salão vazio: só o chiado da fita (o grave agora é do arranjo)
      noiseChoir(s, 5200, 0.005, into);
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
    s.gain.gain.setTargetAtTime(0.0001, t, fade / 3.5);
    // a sala fica para trás da parede: o agudo vai antes do corpo
    s.door.frequency.cancelScheduledValues(t);
    s.door.frequency.setValueAtTime(Math.max(200, s.door.frequency.value), t);
    s.door.frequency.setTargetAtTime(220, t, fade / 4);
    s.stop?.(fade);
    for (const o of s.stoppers) o.stop(t + fade + 0.1);
    setTimeout(() => {
      s.gain.disconnect();
      for (const n of s.nodes) n.disconnect();
    }, (fade + 3) * 1000);
  };

  /** Cenas que saíram e ainda terminam a frase enquanto se afastam. */
  const leaving: Scene[] = [];
  const sync = (fade = CROSSFADE) => {
    if (stopped || !zone) return;
    const key = `${style}:${zone}:${weather === "chuva" ? "chuva" : "seco"}`;
    if (scene?.key === key) return;
    const old = scene;
    scene = buildScene(zone, cueFor(zone, weather), key);
    if (old) {
      closeScene(old, fade);
      old.closing = fade * 0.5;
      leaving.push(old);
      // a nova entra no pulso da velha (no próximo tempo forte dela) e pelo acorde-ponte
      scene.next = Math.max(0.3, old.next - old.clock);
      const oa = old.arr;
      const from = { tonic: oa.tonic, chord: oa.chords[Math.floor(Math.max(0, old.bar - 1) / oa.hold) % oa.chords.length] };
      scene.bar = pivotIndex(from, scene.arr) * scene.arr.hold;
    }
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
      if (stopped || !Number.isFinite(dt)) return;
      const step = Math.max(0, Math.min(dt, 0.5));
      for (let i = leaving.length - 1; i >= 0; i--) {
        const o = leaving[i];
        o.closing -= step;
        o.clock += step;
        if (o.closing <= 0 || o.stop) leaving.splice(i, 1);
        else if (o.clock >= o.next && moment !== "apagao" && moment !== "fim") o.next = o.clock + event(o, o.into);
      }
      const s = scene;
      if (!s) return;
      s.clock += step;
      if (s.clock < s.next) return;
      // sem eventos no apagão e no fim (o mestre está calado, não enche a fila)
      if (moment === "apagao" || moment === "fim") {
        s.next = s.clock + 2;
        return;
      }
      s.next = s.clock + event(s, s.into);
    },
    stop(fade) {
      if (stopped) return;
      stopped = true;
      if (scene) closeScene(scene, fade);
      scene = null;
      leaving.length = 0;
      wow.stop(now() + fade + 0.1);
      setTimeout(() => {
        master.disconnect();
        tone.disconnect();
        wowDepth.disconnect();
      }, (fade + 0.4) * 1000);
    },
  };
}
