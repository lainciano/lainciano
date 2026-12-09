// Som inteiro sintetizado (no molde da antessala-hd); só nasce depois do primeiro gesto.
export function createAudio() {
  let ctx = null;
  let out = null;
  let noise = null;
  let muted = false;
  let wind = null;
  let bed = null;

  const gain = (v, to = out) => {
    const g = ctx.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const filter = (type, f, q, to) => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(to);
    return n;
  };
  const hiss = (to, { loop = false, at = 0, dur = 1, rate = 1 } = {}) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = loop;
    s.playbackRate.value = rate;
    s.connect(to);
    s.start(at || ctx.currentTime, Math.random() * 2);
    if (!loop) s.stop((at || ctx.currentTime) + dur);
    return s;
  };
  const env = (peak, attack, release, at = ctx.currentTime, to = out) => {
    const g = gain(0, to);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + release);
    return g;
  };
  const tone = (f, peak, attack, release, { type = "sine", at = ctx.currentTime, slide } = {}) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + attack + release);
    o.connect(env(peak, attack, release, at));
    o.start(at);
    o.stop(at + attack + release + 0.05);
  };
  const play = (fn) => (...a) => ctx && !muted && ctx.state === "running" && fn(...a);

  return {
    get on() {
      return !!ctx && !muted;
    },
    get muted() {
      return muted;
    },
    start() {
      if (muted) return;
      if (ctx) return ctx.resume();
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        return;
      }
      out = ctx.createGain();
      out.gain.value = 0.0001;
      out.gain.exponentialRampToValueAtTime(0.8, ctx.currentTime + 1.2);
      out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      bed = gain(1);
      // chuva no vidro atrás, abafada; o grave da sala; o vento que entra com a rajada
      hiss(filter("lowpass", 1700, 0.3, filter("highpass", 320, 0.3, gain(0.06, bed))), { loop: true });
      hiss(filter("lowpass", 120, 0.8, gain(0.15, bed)), { loop: true, rate: 0.6 });
      wind = gain(0.0001, bed);
      hiss(filter("bandpass", 420, 1.6, wind), { loop: true, rate: 0.5 });
      // o tubo: zumbido de rede e o apito fino da varredura
      const hum = gain(0.011, bed);
      for (const [f, v] of [[120, 1], [240, 0.3], [360, 0.1]]) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        o.connect(gain(v, hum));
        o.start();
      }
      const whine = ctx.createOscillator();
      whine.frequency.value = 15734;
      whine.connect(gain(0.0012, bed));
      whine.start();
    },
    toggle() {
      muted = !muted;
      if (out) out.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
      return muted;
    },
    // único acréscimo ao artefato: o site fecha o menu, então o som precisa poder encerrar
    close() {
      const c = ctx;
      ctx = out = wind = bed = null;
      muted = true;
      c?.close().catch(() => {});
    },
    gust: (k) => wind && wind.gain.setTargetAtTime(0.004 + k * 0.11, ctx.currentTime, 0.4),
    duck: (k) => bed && bed.gain.setTargetAtTime(k, ctx.currentTime, 0.5),
    // passar por um item: o estalo do fósforo acendendo
    tick: play(() => {
      hiss(filter("bandpass", 3400, 5, env(0.16, 0.001, 0.03)), { dur: 0.08 });
      tone(1480, 0.014, 0.001, 0.05, { type: "square", slide: 990 });
    }),
    select: play(() => {
      hiss(filter("lowpass", 800, 1, env(0.4, 0.003, 0.12)), { dur: 0.25 });
      tone(160, 0.16, 0.003, 0.18, { slide: 80 });
      tone(660, 0.03, 0.005, 0.5, { type: "triangle", at: ctx.currentTime + 0.05 });
      tone(990, 0.02, 0.005, 0.7, { type: "triangle", at: ctx.currentTime + 0.14 });
    }),
    // ligar o tubo: o tranco da desmagnetização e o disco acordando
    boot: play(() => {
      tone(58, 0.3, 0.02, 0.7, { slide: 44 });
      hiss(filter("bandpass", 5200, 3, env(0.03, 0.05, 0.6)), { dur: 0.8 });
      for (let i = 0; i < 16; i++) {
        const at = ctx.currentTime + 0.6 + i * 0.05 + Math.random() * 0.25;
        hiss(filter("bandpass", 2000 + Math.random() * 1800, 8, env(0.05, 0.001, 0.016, at)), { dur: 0.05, at });
      }
    }),
    dive: play(() => {
      const t = ctx.currentTime;
      const f = filter("bandpass", 200, 1.2, env(0.5, 1.2, 0.5));
      f.frequency.exponentialRampToValueAtTime(5200, t + 1.4);
      hiss(f, { dur: 2 });
      tone(60, 0.25, 1.1, 0.5, { slide: 240, type: "sawtooth" });
      tone(1900, 0.05, 1.3, 0.4, { slide: 6200 });
    }),
    pull: play(() => {
      hiss(filter("lowpass", 300, 0.8, env(0.3, 0.8, 2.2)), { dur: 3.2, rate: 0.5 });
      tone(110, 0.12, 0.6, 2.4, { slide: 52 });
    }),
    thunder: play((delay = 1) => {
      const at = ctx.currentTime + delay;
      hiss(filter("lowpass", 160, 0.7, env(0.6, 0.2, 2.8, at)), { dur: 3.2, at, rate: 0.5 });
      hiss(filter("lowpass", 900, 0.5, env(0.12, 0.02, 0.5, at)), { dur: 0.7, at });
    }),
    flutter: play(() => {
      for (let i = 0; i < 7; i++) {
        const at = ctx.currentTime + i * 0.045;
        hiss(filter("bandpass", 900 + Math.random() * 500, 2, env(0.04, 0.004, 0.025, at)), { dur: 0.05, at });
      }
    }),
    tap: play(() => hiss(filter("bandpass", 2600, 6, env(0.05, 0.001, 0.02)), { dur: 0.05 })),
  };
}
