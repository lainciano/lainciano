import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGameAudio, soundKey, type AudioBus, type GameAudioEnv } from "./game-audio";

// AudioContext falso: conta nós e guarda os valores que o jogo agendou, sem som de verdade.
class FakeParam {
  value = 0;
  calls: [string, number][] = [];
  setValueAtTime(v: number) {
    this.value = v;
    this.calls.push(["set", v]);
  }
  exponentialRampToValueAtTime(v: number) {
    this.calls.push(["exp", v]);
  }
  linearRampToValueAtTime(v: number) {
    this.calls.push(["lin", v]);
  }
  setTargetAtTime(v: number) {
    this.value = v;
    this.calls.push(["target", v]);
  }
  cancelScheduledValues() {}
}
class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  detune = new FakeParam();
  type = "";
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  started = 0;
  stopped = 0;
  connected: unknown[] = [];
  disconnected = 0;
  connect(n: unknown) {
    this.connected.push(n);
    return n;
  }
  disconnect() {
    this.disconnected += 1;
  }
  start() {
    this.started += 1;
  }
  stop() {
    this.stopped += 1;
  }
}
class FakeCtx {
  currentTime = 0;
  state: "running" | "suspended" = "running";
  made: Record<string, FakeNode[]> = {};
  private make(kind: string) {
    const n = new FakeNode();
    (this.made[kind] ??= []).push(n);
    return n;
  }
  createGain = () => this.make("gain");
  createOscillator = () => this.make("osc");
  createBufferSource = () => this.make("src");
  createBiquadFilter = () => this.make("filter");
  createConvolver = () => this.make("verb");
  sampleRate = 800;
  createBuffer = (_ch: number, len: number) => ({ getChannelData: () => new Float32Array(len) });
  suspend = vi.fn(async () => {
    this.state = "suspended";
  });
  resume = vi.fn(async () => {
    this.state = "running";
  });
  /** Termina todas as vozes (o navegador dispara `onended` quando o som acaba). */
  drain() {
    for (const kind of ["src", "osc"]) for (const n of this.made[kind] ?? []) n.onended?.();
  }
  count(kind: string) {
    return this.made[kind]?.length ?? 0;
  }
}

function setup(initialVolume = 1, overrides = {}, loops = {}) {
  const ctx = new FakeCtx();
  const dest = new FakeNode();
  const state = { on: true };
  const listeners = new Set<() => void>();
  const env: GameAudioEnv = {
    bus: () => (state.on ? ({ ctx, destination: dest } as unknown as AudioBus) : null),
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    noise: () => ({}) as AudioBuffer,
    rand: () => 0.5,
  };
  const audio = createGameAudio(initialVolume, overrides, env, undefined, loops);
  return { ctx, dest, state, listeners, audio, emit: () => listeners.forEach((l) => l()) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createGameAudio · silêncio", () => {
  it("sem barramento (som desligado, modo leitura ou antes do gesto) nada é criado", () => {
    const { ctx, state, audio } = setup();
    state.on = false;
    audio.step("granilite");
    audio.object("madeira", "knock");
    audio.sfx("force");
    audio.flashClick();
    audio.phoneKey("1");
    audio.paper();
    audio.room("calm");
    expect(Object.keys(ctx.made)).toHaveLength(0);
  });

  it("um passo sozinho cria uma saída e vozes; sem barramento antes, o barramento aparece depois", () => {
    const { ctx, state, audio, emit } = setup();
    state.on = false;
    audio.room("calm");
    expect(ctx.count("osc")).toBe(0);
    // o visitante dá o 1º gesto / liga o som: o site avisa e o zumbido nasce
    state.on = true;
    emit();
    expect(ctx.count("osc")).toBeGreaterThan(4);
    audio.step("granilite");
    expect(ctx.count("src")).toBe(1);
  });

  it("sfx desconhecido não toca nada", () => {
    const { ctx, audio } = setup();
    audio.sfx("nao-existe");
    audio.sfx("toString");
    expect(Object.keys(ctx.made)).toHaveLength(0);
  });
});

describe("createGameAudio · sons", () => {
  it("cada som nomeado toca (ruído e/ou tom)", () => {
    const { ctx, audio } = setup();
    for (const name of ["knock", "key", "unlock", "force"]) {
      const before = ctx.count("src") + ctx.count("osc");
      audio.sfx(name);
      expect(ctx.count("src") + ctx.count("osc"), name).toBeGreaterThan(before);
      ctx.drain();
    }
    const before = ctx.count("src");
    for (const play of [() => audio.flashClick(), () => audio.phoneKey("5"), () => audio.paper()]) {
      const n = ctx.count("src");
      play();
      expect(ctx.count("src")).toBeGreaterThan(n);
      ctx.drain();
    }
    expect(ctx.count("src")).toBeGreaterThan(before);
  });

  it("a tábua solta soma o rangido (um oscilador dente de serra a mais que o granilite)", () => {
    const a = setup();
    a.audio.step("granilite");
    const b = setup();
    b.audio.step("tabua-solta");
    expect(b.ctx.count("osc")).toBe(a.ctx.count("osc") + 1);
  });

  it("o limite de vozes segura rajadas (uma voz por som, não por estalo)", () => {
    const one = setup();
    one.audio.step("granilite");
    const parts = one.ctx.count("src") + one.ctx.count("osc");
    const { ctx, audio } = setup();
    for (let i = 0; i < 100; i++) audio.step("granilite");
    expect(ctx.count("src") + ctx.count("osc")).toBeLessThanOrEqual(16 * parts);
  });

  it("a impressora toca inteira (dezenas de estalos contam como um som)", () => {
    const { ctx, audio } = setup();
    audio.sfx("impressora");
    expect(ctx.count("src")).toBeGreaterThan(30);
  });

  it("a troca do dono vence a receita procedural", () => {
    const player = vi.fn();
    const { ctx, audio } = setup(1, { [soundKey.paper]: player });
    audio.paper();
    expect(player).toHaveBeenCalledTimes(1);
    expect(Object.keys(ctx.made).filter((k) => k !== "gain")).toHaveLength(0);
  });

  it("a troca que devolve false (amostra não carregada) cai na receita procedural", () => {
    const player = vi.fn(() => false);
    const { ctx, audio } = setup(1, { [soundKey.paper]: player });
    audio.paper();
    expect(player).toHaveBeenCalledTimes(1);
    expect(ctx.count("src")).toBeGreaterThan(0);
  });

  it("onBus recebe o contexto assim que há barramento (e não antes)", () => {
    const ctx = new FakeCtx();
    const state = { on: false };
    const listeners = new Set<() => void>();
    const env: GameAudioEnv = {
      bus: () => (state.on ? ({ ctx, destination: new FakeNode() } as unknown as AudioBus) : null),
      subscribe: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
      noise: () => ({}) as AudioBuffer,
      rand: () => 0.5,
    };
    const onBus = vi.fn();
    createGameAudio(1, {}, env, onBus);
    expect(onBus).not.toHaveBeenCalled();
    state.on = true;
    listeners.forEach((l) => l());
    expect(onBus).toHaveBeenCalledWith(ctx);
  });
});

describe("createGameAudio · volume", () => {
  it("o volume inicial e o ao vivo chegam ao nó de saída (curva quadrática)", () => {
    const { ctx, dest, audio } = setup(0.5);
    audio.step("madeira");
    const out = ctx.made.gain[0];
    expect(dest.connected).toEqual([]);
    expect(out.connected).toEqual([dest]);
    const half = out.gain.value;
    audio.setVolume(1);
    expect(out.gain.value).toBeGreaterThan(half);
    audio.setVolume(0);
    expect(out.gain.value).toBe(0);
    audio.setVolume(Number.NaN);
    expect(out.gain.value).toBe(0);
    audio.setVolume(7);
    expect(out.gain.value).toBeGreaterThan(half);
  });
});

describe("createGameAudio · zumbido da sala", () => {
  it("room(calm) liga o zumbido baixo; room(tension) sobe o nível sem recriar", () => {
    const { ctx, audio } = setup();
    audio.room("calm");
    const oscs = ctx.count("osc");
    const level = ctx.made.gain.find((g) => g.gain.calls.some(([k]) => k === "target"))!;
    const calm = level.gain.value;
    expect(calm).toBeLessThan(0.02);
    audio.room("tension");
    expect(ctx.count("osc")).toBe(oscs);
    expect(level.gain.value).toBeGreaterThan(calm);
  });

  it("weather: cigarras e chuva são laços próprios; silêncio para o laço; sem barramento nada nasce", () => {
    const { ctx, state, audio, emit } = setup();
    audio.weather("cigarras");
    const srcs = ctx.count("src");
    expect(srcs).toBe(1);
    // os grilos: um laço gerado e a respiração lenta
    expect(ctx.count("osc")).toBe(1);
    audio.weather("silencio");
    expect(ctx.made.src.every((o) => o.stopped >= 1)).toBe(true);
    audio.weather("chuva");
    expect(ctx.count("src")).toBe(2);
    state.on = false;
    emit();
    expect(ctx.made.src.every((o) => o.stopped >= 1)).toBe(true);
    state.on = true;
    emit();
    expect(ctx.count("src")).toBe(3);
  });

  it("som desligado no site some o zumbido (fade) e ligar de novo o traz de volta", () => {
    const { ctx, state, audio, emit } = setup();
    audio.room("calm");
    const oscs = ctx.count("osc");
    state.on = false;
    emit();
    expect(ctx.made.osc.every((o) => o.stopped >= 1)).toBe(true);
    state.on = true;
    emit();
    expect(ctx.count("osc")).toBe(oscs * 2);
  });

  it("suspend: zumbido sai, tudo mudo e o contexto dorme; resume acorda e volta", async () => {
    const { ctx, audio } = setup();
    audio.room("calm");
    audio.suspend();
    audio.step("granilite");
    expect(ctx.count("src")).toBe(0);
    vi.advanceTimersByTime(500);
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    audio.resume();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.count("osc")).toBeGreaterThan(10); // zumbido novo
    audio.step("granilite");
    expect(ctx.count("src")).toBe(1);
  });

  it("suspend e resume rápidos (< 450 ms) não dormem o contexto", () => {
    const { ctx, audio } = setup();
    audio.step("granilite");
    audio.suspend();
    audio.resume();
    vi.advanceTimersByTime(1000);
    expect(ctx.suspend).not.toHaveBeenCalled();
  });

  it("dispose é idempotente, para o zumbido, solta a escuta e silencia tudo", () => {
    const { ctx, listeners, audio } = setup();
    audio.room("calm");
    audio.dispose();
    audio.dispose();
    expect(listeners.size).toBe(0);
    expect(ctx.made.osc.every((o) => o.stopped >= 1)).toBe(true);
    const n = ctx.count("src");
    audio.step("granilite");
    audio.room("tension");
    expect(ctx.count("src")).toBe(n);
    vi.advanceTimersByTime(1000);
    expect(ctx.made.gain.some((g) => g.disconnected > 0)).toBe(true);
  });
});

describe("pausa (R17)", () => {
  it("pause(true) abaixa o volume numa rampa de 0,3 s; pause(false) devolve", () => {
    const { audio, ctx } = setup(1);
    audio.flashClick();
    const out = ctx.made.gain[0].gain;
    const full = out.value;
    const ramps: [number, number][] = [];
    out.linearRampToValueAtTime = ((v: number, at: number) => void ramps.push([v, at])) as never;
    ctx.currentTime = 2;
    audio.pause(true);
    expect(ramps.at(-1)?.[0]).toBeCloseTo(full * 0.25);
    expect(ramps.at(-1)?.[1]).toBeCloseTo(2.3);
    ctx.currentTime = 5;
    audio.pause(false);
    expect(ramps.at(-1)?.[0]).toBeCloseTo(full);
    expect(ramps.at(-1)?.[1]).toBeCloseTo(5.3);
  });
});

describe("createGameAudio · chuva por lugar e trilha por sala (F6)", () => {
  it("camada sem mapa de som (cinza) não nasce trilha; no hotel nasce a cena da sala", () => {
    const { ctx, audio } = setup();
    audio.listen("cinza", 0, 0, 0.016);
    expect(ctx.count("verb")).toBe(0);
    audio.listen("hotel", 0, 0, 0.016);
    expect(ctx.count("verb")).toBe(1);
    // andar dentro da mesma sala não recria nada
    audio.listen("hotel", 0.5, 0.4, 0.016);
    expect(ctx.count("verb")).toBe(1);
  });

  it("trocar de sala: a soleira não troca; ficando, a nova abre e a velha vai para trás da parede", () => {
    const { ctx, audio } = setup();
    audio.listen("hotel", 0, 0, 0.016);
    // um pé na copa e volta: nada muda
    for (let i = 0; i < 30; i++) audio.listen("hotel", 3.4, 1, 0.016);
    audio.listen("hotel", 0, 0, 0.016);
    expect(ctx.count("verb")).toBe(1);
    // ficar na copa mais que a espera troca a trilha
    for (let i = 0; i < 100; i++) audio.listen("hotel", 3.4, 1, 0.016);
    expect(ctx.count("verb")).toBe(2);
    const closed = ctx.made.filter.filter((f) => f.frequency.calls.some((c) => c[0] === "target" && c[1] === 220));
    expect(closed.length).toBe(1);
  });

  it("a chuva é mais alta na varanda que no quarto da ala e muda ao andar", () => {
    const level = (layer: string, x: number, z: number) => {
      const { ctx, audio } = setup();
      audio.listen(layer, x, z, 0.016);
      audio.weather("chuva");
      // o nível do leito é o 1º ganho criado pela chuva depois da trilha: o maior alvo de "target" entre eles
      const targets = ctx.made.gain.flatMap((g) => g.gain.calls.filter((c) => c[0] === "target").map((c) => c[1]));
      return Math.max(...targets.filter((v) => v < 0.2));
    };
    expect(level("hotel", 0, 3.6)).toBeGreaterThan(level("ala", 1, -9) * 5);
  });

  it("chuva → silêncio é o apagão: a trilha cai seca; a chuva de volta a solta", () => {
    const { ctx, audio } = setup();
    audio.listen("hotel", 0, 0, 0.016);
    audio.weather("chuva");
    // a saída da trilha passa pelo ajuste de plano (MUSIC_TRIM); o mestre dos momentos fica logo antes dele
    const trim = ctx.made.gain.find((g) => g.connected.includes(ctx.made.gain[0]))!;
    const master = ctx.made.gain.find((g) => g.connected.includes(trim))!;
    audio.weather("silencio");
    expect(master.gain.calls.at(-1)).toEqual(["target", 0.0001]);
    audio.weather("chuva");
    expect(master.gain.calls.at(-1)).toEqual(["target", 1]);
  });

  it("o laço do dono para a sala substitui a cena procedural", () => {
    const stop = vi.fn();
    const loop = vi.fn(() => stop);
    const { ctx, audio } = setup(1, {}, { [soundKey.music("portaria")]: loop });
    audio.listen("hotel", 0, 0, 0.016);
    expect(loop).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 100; i++) audio.listen("hotel", 3.4, 1, 0.016);
    expect(stop).toHaveBeenCalled();
    expect(ctx.count("verb")).toBe(2);
  });

  it("os eventos da sala andam com o tempo de jogo e param no fim (04:44)", () => {
    const { ctx, audio } = setup();
    audio.listen("hotel", 0, 0, 0.016);
    const before = ctx.count("osc");
    for (let i = 0; i < 400; i++) audio.listen("hotel", 0, 0, 0.1);
    const during = ctx.count("osc");
    expect(during).toBeGreaterThan(before);
    audio.moment("fim");
    for (let i = 0; i < 400; i++) audio.listen("hotel", 0, 0, 0.1);
    expect(ctx.count("osc")).toBe(during);
  });

  it("o trovão avisa quem escuta (F1: o relâmpago vem junto); cancelado, não avisa mais", () => {
    const { audio } = setup();
    const heard: number[] = [];
    const off = audio.onThunder?.((s) => heard.push(s));
    audio.listen("hotel", 0, 0, 0.016);
    audio.weather("chuva");
    for (let i = 0; i < 3000; i++) audio.listen("hotel", 0, 0, 0.1);
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.every((s) => s > 0 && s <= 1)).toBe(true);
    off?.();
    const n = heard.length;
    for (let i = 0; i < 3000; i++) audio.listen("hotel", 0, 0, 0.1);
    expect(heard.length).toBe(n);
  });

  it("dispose solta a chuva e a trilha; suspensão some com elas e o resume as traz", () => {
    const { ctx, audio } = setup();
    audio.listen("hotel", 0, 3.6, 0.016);
    audio.weather("chuva");
    audio.suspend();
    expect(ctx.made.src.every((o) => o.stopped >= 1)).toBe(true);
    const verbs = ctx.count("verb");
    audio.resume();
    expect(ctx.count("verb")).toBe(verbs + 1);
    audio.dispose();
    expect(ctx.made.osc.every((o) => o.stopped >= 1)).toBe(true);
  });
});
