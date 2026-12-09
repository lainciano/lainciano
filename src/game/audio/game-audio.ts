import { whiteNoise } from "@/interaction/sound/buffers";
import { soundEngine } from "@/interaction/sound/engine";
import { readingStore } from "@/interaction/reading-mode/store";
import { volumeToGain } from "@/interaction/sound/volume";
import type { SurfaceMaterial } from "../world/surfaces";
import { footstepParams, nextSeed } from "./footsteps";
import { FLASH_CLICK, GAME_SFX, HUM, objectRecipe, PAPER_RUSTLE, phoneKeyRecipe, stepRecipe, type GameBurst, type GameTone, type Recipe } from "./recipes";
import { createMusic, type LoopPlayer, type Music } from "./music";
import { createRainBreath, rainAt, type RainBreath } from "./rain";
import { createRainSound, type RainSound } from "./rainSound";
import { DEFAULT_STYLE, DWELL, type MusicMoment, type MusicStyle } from "./score";
import type { GameAudio, GameSfxName } from "./types";
import { hearingAt, type Hearing, type SoundZone } from "./zones";

/**
 * Áudio do jogo (T13): sons procedurais em WebAudio como PLACEHOLDER dos sons do dono (produtor musical).
 *
 * Regras de silêncio (nenhuma é do jogo, todas vêm do site): sai pelo barramento de ambiência do `soundEngine`, que só
 * existe com o som LIGADO pelo visitante, FORA do modo leitura e DEPOIS do primeiro gesto (o contexto nem nasce
 * antes). Sem barramento, tudo é no-op: não há estado de "mudo" próprio para sair de sincronia. O jogo só ajusta o
 * volume (`settings.volume`, ao vivo) e fica quieto com a aba escondida (`suspend`).
 *
 * PONTOS DE TROCA (para os stems/gravações do dono): (1) `overrides` de `createGameAudio`, um `SoundPlayer` por chave
 * (ver `soundKey`) que substitui a receita procedural daquele som; (2) `buildHum`, o zumbido em laço da sala (troque
 * por um `AudioBufferSourceNode` em laço ligado ao mesmo nó de ganho); (3) as receitas em `recipes.ts`.
 * Tudo é carregado por `import()` junto com a sessão: nada disto entra no JS inicial.
 */

export type AudioBus = { ctx: AudioContext; destination: AudioNode };

/** Tudo o que o áudio pede ao mundo de fora (trocável nos testes). */
export type GameAudioEnv = {
  /** Barramento do site, ou `null` quando o som não deve tocar agora (desligado, leitura, sem gesto). */
  bus(): AudioBus | null;
  /** Avisa quando o site muda de ideia (som liga/desliga, 1º gesto, modo leitura). Devolve o cancelamento. */
  subscribe(fn: () => void): () => void;
  noise(ctx: BaseAudioContext): AudioBuffer;
  rand(): number;
};

/**
 * Um som de uma vez só, tocado em `out`. `at` é o tempo do contexto em que começa. Devolver `false` diz "não toquei"
 * (amostra ainda não carregada ou que falhou): a receita procedural da chave toca no lugar.
 */
export type SoundPlayer = (ctx: AudioContext, out: AudioNode, at: number, scale: number) => void | boolean;

/** Chave de troca de cada som (ver `overrides`): `step:<superfície>`, `object:<material>:<tipo>`, `sfx:<nome>`, `flash-click`, `phone-key:<tecla>`, `paper`. */
export const soundKey = {
  step: (surface: SurfaceMaterial) => `step:${surface}`,
  object: (material: SurfaceMaterial, kind: string) => `object:${material}:${kind}`,
  sfx: (name: string) => `sfx:${name}`,
  flashClick: "flash-click",
  phoneKey: (key: string) => `phone-key:${key}`,
  paper: "paper",
  /** Laços (as `loops` de `createGameAudio`): a trilha de cada sala e o leito da chuva. */
  music: (zone: SoundZone) => `music:${zone}`,
  rain: "rain",
  /** O trovão distante (um `SoundPlayer` nos `overrides`). */
  thunder: "sfx:trovao",
} as const;

export type { LoopPlayer };

/** Vozes simultâneas no máximo (o resto é descartado: passos em rajada não empilham). */
const MAX_VOICES = 16;
/**
 * O barramento de ambiência do site atenua (0,35 × volume do site); o jogo compensa para que o passo fique no
 * nível das demais camadas. É o ÚNICO ganho fixo do jogo: o resto vem das receitas.
 */
const GAME_BOOST = 2.4;
const VOLUME_TAU = 0.03;
/** Pausa (R17): quanto sobra do volume (−12 dB) e a rampa. A mistura de pausa completa entra por `pause` (V0.7.1). */
const PAUSE_GAIN = 0.25;
const PAUSE_RAMP = 0.3;
/** Folga para o fade do zumbido terminar antes de dormir o contexto. */
const SUSPEND_AFTER_MS = 450;

const defaultEnv = (): GameAudioEnv => ({
  bus: () => soundEngine.ambienceBus(),
  subscribe: (fn) => {
    const offSound = soundEngine.subscribe(fn);
    const offReading = readingStore.subscribe(fn);
    return () => {
      offSound();
      offReading();
    };
  },
  noise: whiteNoise,
  rand: Math.random,
});

type Hum = { ctx: AudioContext; level: GainNode; lowpass: BiquadFilterNode; subGain: GainNode; nodes: (OscillatorNode | AudioNode)[]; stoppers: OscillatorNode[] };

/** Zumbido da lâmpada: harmônicos de 100 Hz com respiração lenta, mais um sub-grave que só a tensão acorda. */
function buildHum(ctx: AudioContext, out: AudioNode, level: "calm" | "tension"): Hum {
  const t = ctx.currentTime;
  const levelGain = ctx.createGain();
  levelGain.gain.setValueAtTime(0.0001, t);
  levelGain.gain.setTargetAtTime(HUM.level[level], t, HUM.tau);
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.setValueAtTime(HUM.cutoff[level], t);
  const trem = ctx.createGain();
  trem.gain.value = 1;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = HUM.tremolo.rate;
  const depth = ctx.createGain();
  depth.gain.value = HUM.tremolo.depth;
  lfo.connect(depth).connect(trem.gain);
  const stoppers: OscillatorNode[] = [lfo];
  const nodes: AudioNode[] = [levelGain, lowpass, trem, depth];
  for (const partial of HUM.partials) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = partial.freq;
    const g = ctx.createGain();
    g.gain.value = partial.gain / 2.2;
    osc.connect(g).connect(lowpass);
    stoppers.push(osc);
    nodes.push(g);
    osc.start(t);
  }
  // o chiado do reator: serra de 120 Hz, só a faixa aguda
  const buzz = ctx.createOscillator();
  buzz.type = "sawtooth";
  buzz.frequency.value = HUM.buzz.freq;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = HUM.buzz.band;
  band.Q.value = HUM.buzz.q;
  const buzzGain = ctx.createGain();
  buzzGain.gain.value = HUM.buzz.gain / 2.2;
  buzz.connect(band).connect(buzzGain).connect(lowpass);
  buzz.start(t);
  stoppers.push(buzz);
  nodes.push(band, buzzGain);
  const sub = ctx.createOscillator();
  sub.type = "sine";
  sub.frequency.value = HUM.sub.freq;
  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.0001, t);
  subGain.gain.setTargetAtTime(Math.max(0.0001, HUM.sub.gain[level]), t, HUM.tau);
  sub.connect(subGain).connect(trem);
  stoppers.push(sub);
  nodes.push(subGain);
  lowpass.connect(trem);
  trem.connect(levelGain).connect(out);
  lfo.start(t);
  sub.start(t);
  return { ctx, level: levelGain, lowpass, subGain, nodes, stoppers };
}

type WeatherState = "cigarras" | "silencio" | "chuva";
/** Quanto das cigarras passa em cada zona (lá fora inteiras; nos quartos quase nada). */
const CICADA_EXPOSURE: Record<SoundZone, number> = { varanda: 1, sacada: 1, portaria: 0.3, onibus: 0.2, copa: 0.25, saguao: 0.18, corredor: 0.12, leitura: 0.2, quarto: 0.1 };
/** Dentro de casa as paredes comem o agudo dos grilos (eles ficam lá fora); ao ar livre passam inteiros. */
const cricketCutoff = (zone: SoundZone) => (zone === "varanda" || zone === "sacada" ? 12000 : 2600);
/** Sem mapa de som (a sala cinza): a chuva de uma sala fechada, sem trilha. */
const NEUTRAL: Hearing = { zone: "portaria", window: 0, open: 0 };
type WeatherLoop = { ctx: AudioContext; state: WeatherState; level: GainNode; wall: BiquadFilterNode; sources: AudioScheduledSourceNode[]; nodes: AudioNode[] };
/** Nível de cada laço (antes do volume do jogo): as cigarras ficam baixas; a chuva enche a sala. */
const WEATHER_LEVEL: Record<WeatherState, number> = { cigarras: 0.015, silencio: 0, chuva: 0.07 };

/**
 * Os grilos (troca do dono em 07/12: "troca cigarras por grilos"; o estado segue chamado `cigarras` na API). Cada grilo
 * canta em chilros de 3 a 5 pulsos de ~20 ms numa nota aguda própria; três por perto e alguns longe, com períodos que
 * não batem entre si, num laço de 13,7 s gerado uma vez por contexto (nada de ruído picotado).
 */
const CRICKET_LOOP = 13.7;
const cricketCache = new WeakMap<BaseAudioContext, AudioBuffer>();
export function cricketBuffer(ctx: BaseAudioContext, rand: () => number = Math.random): AudioBuffer {
  const cached = cricketCache.get(ctx);
  if (cached) return cached;
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.floor(sr * CRICKET_LOOP), sr);
  const d = buf.getChannelData(0);
  const crickets = [
    { f: 4450, period: 0.47, pulses: 4, rate: 31, gain: 0.5 },
    { f: 4980, period: 0.61, pulses: 3, rate: 36, gain: 0.32 },
    { f: 4120, period: 0.83, pulses: 5, rate: 27, gain: 0.26 },
    { f: 5300, period: 0.39, pulses: 3, rate: 40, gain: 0.12 },
    { f: 3900, period: 1.13, pulses: 4, rate: 29, gain: 0.1 },
  ];
  for (const c of crickets) {
    let t = rand() * c.period;
    while (t < CRICKET_LOOP - 0.3) {
      // o chilro às vezes falha ou atrasa (grilo de verdade não é metrônomo)
      if (rand() > 0.12) {
        const amp = c.gain * (0.75 + rand() * 0.25);
        for (let p = 0; p < c.pulses; p++) {
          const p0 = Math.floor((t + p / c.rate) * sr);
          const len = Math.floor(0.019 * sr);
          for (let k = 0; k < len && p0 + k < d.length; k++) {
            const env = Math.sin((Math.PI * k) / len);
            d[p0 + k] += amp * env * env * Math.sin((2 * Math.PI * c.f * k) / sr);
          }
        }
      }
      t += c.period * (0.92 + rand() * 0.16);
    }
  }
  // fecha o laço sem clique
  const fade = Math.floor(sr * 0.02);
  for (let k = 0; k < fade; k++) {
    d[k] *= k / fade;
    d[d.length - 1 - k] *= k / fade;
  }
  cricketCache.set(ctx, buf);
  return buf;
}

/** O tempo lá fora em laço (T5d, PLACEHOLDER procedural; PONTO DE TROCA: o dono grava e troca pelo laço dele). */
function buildWeather(ctx: AudioContext, out: AudioNode, _noise: AudioBuffer, state: "cigarras", rand: () => number = Math.random): WeatherLoop {
  const t = ctx.currentTime;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, t);
  level.gain.setTargetAtTime(Math.max(0.0001, WEATHER_LEVEL[state]), t, 0.8);
  const wall = ctx.createBiquadFilter();
  wall.type = "lowpass";
  wall.frequency.value = 2600;
  wall.Q.value = 0.5;
  wall.connect(level).connect(out);
  const src = ctx.createBufferSource();
  src.buffer = cricketBuffer(ctx, rand);
  src.loop = true;
  // a noite respira devagar (o coro chega e recua)
  const slow = ctx.createOscillator();
  slow.frequency.value = 0.07;
  const slowDepth = ctx.createGain();
  slowDepth.gain.value = 0.25;
  slow.connect(slowDepth).connect(level.gain);
  src.connect(wall);
  const sources: AudioScheduledSourceNode[] = [src, slow];
  src.start(t, rand() * CRICKET_LOOP);
  slow.start(t);
  return { ctx, state, level, wall, sources, nodes: [level, wall, slowDepth] };
}

function stopWeather(w: WeatherLoop, fade: number) {
  const t = w.ctx.currentTime;
  w.level.gain.cancelScheduledValues(t);
  w.level.gain.setValueAtTime(Math.max(0.0001, w.level.gain.value), t);
  w.level.gain.exponentialRampToValueAtTime(0.0001, t + fade);
  for (const s of w.sources) s.stop(t + fade + 0.05);
  w.sources[0].onended = () => {
    for (const n of w.nodes) n.disconnect();
  };
}

export function createGameAudio(
  initialVolume = 1,
  overrides: Partial<Record<string, SoundPlayer>> = {},
  env: GameAudioEnv = defaultEnv(),
  /** Chamado quando há barramento (e a cada mudança dele): ponto para carregar amostras sem criar áudio antes da hora. */
  onBus?: (ctx: AudioContext) => void,
  /** Laços do dono no lugar dos procedurais: `music:<zona>` (trilha de cada sala) e `rain` (o leito da chuva). */
  loops: Partial<Record<string, LoopPlayer>> = {},
  style: MusicStyle = DEFAULT_STYLE,
): GameAudio {
  let volume = Math.min(1, Math.max(0, Number.isFinite(initialVolume) ? initialVolume : 1));
  let level: "calm" | "tension" = "calm";
  let inRoom = false;
  let suspended = false;
  let disposed = false;
  let voices = 0;
  let seed = 0;
  let built: { ctx: AudioContext; out: GainNode } | null = null;
  let hum: Hum | null = null;
  let weatherState: WeatherState = "silencio";
  let weather: WeatherLoop | null = null;
  let ctxSuspendedByUs: AudioContext | null = null;
  let hearing: Hearing | null = null;
  let rain: { ctx: AudioContext; sound: RainSound; breath: RainBreath } | null = null;
  let music: { ctx: AudioContext; m: Music } | null = null;
  let moment: MusicMoment | null = null;
  /** Quem quer saber do trovão (F1: o relâmpago da camada). */
  const thunderListeners = new Set<(strength: number) => void>();
  /** O fôlego da chuva se reaplica a cada segundo (a habituação anda devagar). */
  let breathClock = 0;
  /** Segundos na zona nova antes de aceitar a troca (a soleira não fica alternando). */
  let pendingFor = 0;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;

  let hushed = false;
  let paused = false;
  const target = () => volumeToGain(volume) * GAME_BOOST * (hushed ? 0.45 : 1) * (paused ? PAUSE_GAIN : 1);

  /** Nó de saída do jogo no barramento atual (recriado só se o contexto mudar). */
  const graph = (bus: AudioBus): GainNode => {
    if (built && built.ctx === bus.ctx) return built.out;
    built?.out.disconnect();
    const out = bus.ctx.createGain();
    out.gain.value = target();
    out.connect(bus.destination);
    built = { ctx: bus.ctx, out };
    return out;
  };

  const playTone = (ctx: AudioContext, out: AudioNode, at: number, t: GameTone, scale: number): [AudioScheduledSourceNode, number] => {
    const start = at + (t.delay ?? 0);
    const osc = ctx.createOscillator();
    const env_ = ctx.createGain();
    osc.type = t.type;
    osc.frequency.setValueAtTime(t.freq, start);
    if (t.glideTo) osc.frequency.exponentialRampToValueAtTime(t.glideTo, start + t.dur);
    env_.gain.setValueAtTime(t.gain * scale, start);
    env_.gain.exponentialRampToValueAtTime(0.0001, start + t.dur);
    if (t.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = t.lowpass;
      osc.connect(lp).connect(env_);
    } else osc.connect(env_);
    env_.connect(out);
    osc.start(start);
    osc.stop(start + t.dur + 0.02);
    return [osc, start + t.dur];
  };

  const playBurst = (ctx: AudioContext, out: AudioNode, at: number, b: GameBurst, scale: number): [AudioScheduledSourceNode, number] => {
    const start = at + (b.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = env.noise(ctx);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = b.filter;
    filter.frequency.setValueAtTime(b.freq, start);
    if (b.glideTo) filter.frequency.exponentialRampToValueAtTime(b.glideTo, start + b.dur);
    if (b.q !== undefined) filter.Q.value = b.q;
    const g = ctx.createGain();
    const peak = b.gain * scale;
    if (b.attack && b.attack > 0.002) {
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), start + b.attack);
    } else g.gain.setValueAtTime(peak, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + b.dur);
    src.connect(filter).connect(g).connect(out);
    // cada estalo começa num ponto diferente do ruído (dois passos nunca saem idênticos)
    src.start(start, env.rand() * 1.5);
    src.stop(start + b.dur + 0.02);
    return [src, start + b.dur];
  };

  const procedural =
    (recipe: Recipe): SoundPlayer =>
    (ctx, out, at, scale) => {
      // uma voz por som (a impressora tem dezenas de estalos e conta como um só)
      if (voices >= MAX_VOICES) return;
      const parts = [...(recipe.tones ?? []).map((t) => playTone(ctx, out, at, t, scale)), ...(recipe.bursts ?? []).map((b) => playBurst(ctx, out, at, b, scale))];
      const last = parts.reduce<[AudioScheduledSourceNode, number] | null>((m, p) => (!m || p[1] > m[1] ? p : m), null);
      if (!last) return;
      voices += 1;
      last[0].onended = () => {
        voices -= 1;
      };
    };

  /** Toca `key` (a troca do dono, se houver; senão a receita procedural). Sem barramento, não faz nada. */
  const play = (key: string, recipe: () => Recipe, scale = 1) => {
    if (disposed || suspended) return;
    const bus = env.bus();
    if (!bus) return;
    const out = graph(bus);
    const custom = overrides[key];
    if (custom && custom(bus.ctx, out, bus.ctx.currentTime, scale) !== false) return;
    procedural(recipe())(bus.ctx, out, bus.ctx.currentTime, scale);
  };

  const stopHum = (h: Hum, fade: number) => {
    const t = h.ctx.currentTime;
    h.level.gain.cancelScheduledValues(t);
    h.level.gain.setValueAtTime(Math.max(0.0001, h.level.gain.value), t);
    h.level.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    const stopAt = t + fade + 0.05;
    for (const osc of h.stoppers) osc.stop(stopAt);
    h.stoppers[0].onended = () => {
      for (const n of h.nodes) n.disconnect();
      h.level.disconnect();
    };
  };

  /** Reavalia o zumbido: toca só dentro da sala, com barramento, sem suspensão. */
  const syncHum = () => {
    if (disposed) return;
    const bus = !suspended && inRoom ? env.bus() : null;
    if (!bus) {
      if (hum) {
        stopHum(hum, 0.4);
        hum = null;
      }
      return;
    }
    const out = graph(bus);
    if (hum && hum.ctx !== bus.ctx) {
      stopHum(hum, 0.1);
      hum = null;
    }
    if (!hum) {
      hum = buildHum(bus.ctx, out, level);
      return;
    }
    const t = bus.ctx.currentTime;
    hum.level.gain.setTargetAtTime(HUM.level[level], t, HUM.tau);
    hum.lowpass.frequency.setTargetAtTime(HUM.cutoff[level], t, HUM.tau);
    hum.subGain.gain.setTargetAtTime(Math.max(0.0001, HUM.sub.gain[level]), t, HUM.tau);
  };

  const heard = () => hearing ?? NEUTRAL;
  const cicadaLevel = () => Math.max(0.0001, WEATHER_LEVEL.cigarras * CICADA_EXPOSURE[heard().zone]);

  /** Reavalia o tempo lá fora: cigarras em laço, a chuva por lugar (`rainSound`); nada no silêncio. */
  const syncWeather = () => {
    if (disposed) return;
    const bus = !suspended && weatherState !== "silencio" ? env.bus() : null;
    const wantCicadas = bus && weatherState === "cigarras" ? bus : null;
    const wantRain = bus && weatherState === "chuva" ? bus : null;
    if (weather && (!wantCicadas || weather.ctx !== wantCicadas.ctx)) {
      stopWeather(weather, weatherState === "silencio" ? 0.15 : 1.2);
      weather = null;
    }
    if (wantCicadas && !weather) {
      weather = buildWeather(wantCicadas.ctx, graph(wantCicadas), env.noise(wantCicadas.ctx), "cigarras", env.rand);
      weather.level.gain.setTargetAtTime(cicadaLevel(), wantCicadas.ctx.currentTime, 0.8);
      weather.wall.frequency.setValueAtTime(cricketCutoff(heard().zone), wantCicadas.ctx.currentTime);
    }
    if (rain && (!wantRain || rain.ctx !== wantRain.ctx)) {
      // o apagão (o silêncio logo depois da chuva) corta seco; o resto sai devagar
      rain.sound.stop(weatherState === "silencio" ? 0.12 : 1.5);
      rain = null;
    }
    if (wantRain && !rain) {
      const breath = createRainBreath(env.rand);
      const sound = createRainSound(wantRain.ctx, graph(wantRain), env.noise(wantRain.ctx), env.rand, { loop: loops[soundKey.rain], thunder: overrides[soundKey.thunder] });
      sound.breath(breath.gain, 0.05);
      sound.place(rainAt(heard().zone, heard().window, heard().open), 0.8);
      rain = { ctx: wantRain.ctx, sound, breath };
    }
  };

  /** A trilha da sala: nasce com barramento e zona conhecida (camadas com mapa de som), some na suspensão. */
  const syncMusic = () => {
    if (disposed) return;
    const bus = !suspended && hearing ? env.bus() : null;
    if (music && (!bus || music.ctx !== bus.ctx)) {
      music.m.stop(0.4);
      music = null;
    }
    if (!bus || !hearing) return;
    if (!music) {
      const m = createMusic(bus.ctx, graph(bus), { style, rand: env.rand, noise: env.noise(bus.ctx), loop: (z) => loops[soundKey.music(z)] });
      m.moment(moment);
      music = { ctx: bus.ctx, m };
    }
    music.m.cue(hearing.zone, weatherState);
  };

  const setMoment = (next: MusicMoment | null) => {
    moment = next;
    music?.m.moment(next);
    if (rain) {
      // no fim (04:44) a chuva cai junto com a luz; a lembrança a deixa mais longe
      const g = next === "fim" ? 0.0001 : next === "lembranca" ? rain.breath.gain * 0.6 : rain.breath.gain;
      rain.sound.breath(g, next === "fim" ? 0.05 : 1.5);
    }
  };

  const onSite = () => {
    syncHum();
    syncWeather();
    syncMusic();
    if (!disposed && onBus) {
      const bus = env.bus();
      if (bus) onBus(bus.ctx);
    }
  };
  const unsubscribe = env.subscribe(onSite);
  if (onBus) {
    const bus = env.bus();
    if (bus) onBus(bus.ctx);
  }

  return {
    step(surface, scale = 1) {
      seed = nextSeed(seed, env.rand());
      play(soundKey.step(surface), () => stepRecipe(footstepParams(surface, seed), scale), scale);
    },
    object(material, kind) {
      play(soundKey.object(material, kind), () => objectRecipe(material, kind));
    },
    room(next) {
      level = next;
      inRoom = true;
      syncHum();
    },
    weather(next) {
      if (next === weatherState) return;
      const before = weatherState;
      weatherState = next;
      // o apagão do prólogo: a chuva some de uma vez e a trilha cai junto; o que vier depois a traz de volta
      if (before === "chuva" && next === "silencio") setMoment("apagao");
      else if (moment === "apagao" && next !== "silencio") setMoment(null);
      syncWeather();
      syncMusic();
    },
    listen(layer, x, z, dt) {
      if (disposed) return;
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.25)) : 0;
      let next = hearingAt(layer, x, z);
      if (next && hearing && next.zone !== hearing.zone) {
        pendingFor += step;
        if (pendingFor < DWELL) next = hearing;
      } else pendingFor = 0;
      if (next && hearing && next.zone !== hearing.zone) pendingFor = 0;
      const zoneChanged = next?.zone !== hearing?.zone;
      const windowMoved = !!next && !!hearing && (Math.abs(next.window - hearing.window) > 0.04 || Math.abs(next.open - hearing.open) > 0.03);
      if (zoneChanged || windowMoved || (!next) !== (!hearing)) {
        hearing = next;
        if (rain) {
          if (zoneChanged) rain.breath.moved();
          rain.sound.place(rainAt(heard().zone, heard().window, heard().open), zoneChanged ? 1.2 : 0.4);
        }
        if (weather && zoneChanged) {
          weather.level.gain.setTargetAtTime(cicadaLevel(), weather.ctx.currentTime, 1.2);
          weather.wall.frequency.setTargetAtTime(cricketCutoff(heard().zone), weather.ctx.currentTime, 1.2);
        }
        if (zoneChanged) syncMusic();
      }
      if (rain && step > 0 && !suspended) {
        const r = rain.breath.tick(step);
        breathClock += step;
        if (r.phaseChanged || breathClock >= 1) {
          // a fase muda devagar (4 s); a habituação, mais ainda
          rain.sound.breath(rain.breath.gain, r.phaseChanged ? 4 : 3);
          breathClock = 0;
        }
        if (r.thunder !== null) {
          rain.sound.thunder(r.thunder);
          for (const fn of thunderListeners) fn(r.thunder);
        }
        rain.sound.tick(step);
      }
      if (music && step > 0 && !suspended) music.m.tick(step);
    },
    moment: setMoment,
    sfx(name) {
      if (!Object.hasOwn(GAME_SFX, name)) return;
      play(soundKey.sfx(name), () => GAME_SFX[name as GameSfxName]);
    },
    flashClick() {
      play(soundKey.flashClick, () => FLASH_CLICK);
    },
    phoneKey(key) {
      play(soundKey.phoneKey(key), () => phoneKeyRecipe(key));
    },
    paper() {
      play(soundKey.paper, () => PAPER_RUSTLE);
    },
    hush(on) {
      hushed = on;
      if (built) built.out.gain.setTargetAtTime(target(), built.ctx.currentTime, VOLUME_TAU);
    },
    setVolume(next) {
      volume = Math.min(1, Math.max(0, Number.isFinite(next) ? next : volume));
      if (built) built.out.gain.setTargetAtTime(target(), built.ctx.currentTime, VOLUME_TAU);
    },
    pause(on) {
      if (disposed || on === paused) return;
      paused = on;
      if (!built) return;
      const { gain } = built.out;
      const t = built.ctx.currentTime;
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(gain.value, t);
      gain.linearRampToValueAtTime(target(), t + PAUSE_RAMP);
    },
    suspend() {
      if (disposed || suspended) return;
      suspended = true;
      syncHum(); // sem barramento consultado: o zumbido sai em fade
      syncWeather();
      syncMusic();
      // aba escondida: o contexto compartilhado dorme depois do fade do zumbido (o site o acorda no próximo som,
      // ver `ensure` do engine)
      const ctx = built?.ctx;
      if (ctx) {
        suspendTimer = setTimeout(() => {
          if (!suspended || disposed || ctx.state !== "running") return;
          ctxSuspendedByUs = ctx;
          void ctx.suspend();
        }, SUSPEND_AFTER_MS);
      }
    },
    resume() {
      if (disposed || !suspended) return;
      suspended = false;
      clearTimeout(suspendTimer);
      if (ctxSuspendedByUs) {
        void ctxSuspendedByUs.resume();
        ctxSuspendedByUs = null;
      }
      syncHum();
      syncWeather();
      syncMusic();
    },
    onThunder(listener) {
      thunderListeners.add(listener);
      return () => thunderListeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      thunderListeners.clear();
      unsubscribe();
      clearTimeout(suspendTimer);
      if (hum) stopHum(hum, 0.3);
      hum = null;
      if (weather) stopWeather(weather, 0.3);
      weather = null;
      if (rain) rain.sound.stop(0.3);
      rain = null;
      if (music) music.m.stop(0.3);
      music = null;
      if (ctxSuspendedByUs) void ctxSuspendedByUs.resume();
      ctxSuspendedByUs = null;
      // o fade do zumbido e a cauda dos sons em curso terminam antes de soltar o nó de saída
      const last = built?.out;
      built = null;
      if (last) setTimeout(() => last.disconnect(), 600);
    },
  };
}
