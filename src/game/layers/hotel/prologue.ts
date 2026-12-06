import { MENSAGENS } from "./texts";

/**
 * O prólogo do Episódio 1 (roteiro + espinha de 05/12): **"04:43"** jogável (a portaria quase escura, o relógio
 * andando, a voz do Vigia gravando na secretária, um latido da escada; às 04:44, o apagão e o título) e **"horas antes"**:
 * o último ônibus da serra (a carta, o mapa, a cordinha; descer depois da ponte, na placa; errar não pune). Linha do
 * tempo pura: os efeitos chegam por `PrologueFx` (a camada liga à cena, à voz e ao fade). Texto em RASCUNHO.
 *
 * Achados do dono (06/12) e o que mudou:
 * - "Troca muito abrupta" da portaria para o ônibus: depois do apagão e do título, o som do ônibus chega no escuro
 *   (motor e chuva) ANTES da imagem, e a imagem entra num fade longo (`BUS.fadeIn`).
 * - "Muito tempo no ônibus sem fazer nada": a viagem encurtou (a ponte em `BUS.bridge`) e quem já leu a carta e o mapa
 *   não espera: a ponte vem `BUS.afterRead` s depois da 2ª leitura. A carta escorrega do banco logo no começo (o mundo
 *   aponta para ela) e a camada dá o brilho lento ao que falta ler (`busBeat`).
 * - "Só teleporta para fora": puxada a cordinha, o ônibus encosta, a porta abre e a pessoa ANDA até ela
 *   (`fx.walk`); na porta, um fade curto, os passos na alameda no escuro, e a varanda.
 */

export const PROLOGUE = { place: "centro", lamp: 0.3, voiceAt: 2.5, barkAt: 26, blackout: 44, titleAt: 46.5, beforeAt: 50, engineAt: 51.5, busAt: 54.5 } as const;
/**
 * Segundos dentro do ônibus: a carta escorrega; a ponte passa (ou vem antes, lidas a carta e o mapa); a placa logo
 * depois; a janela certa para puxar; o fim da linha (contados da ponte). `fadeIn`: a imagem entra devagar.
 */
export const BUS = { seat: "onibus-banco", door: "onibus-porta", slide: 2.5, bridge: 24, afterRead: 4, minBridge: 8, sign: 5, window: 24, end: 45, fadeIn: 3.5, stop: 2.5, walkMax: 6 } as const;

export const PROLOGUE_TEXT = {
  title: "Grande Hotel das Águas",
  before: "Horas antes.",
  engine: "[o motor de um ônibus subindo a serra na chuva]",
  slide: "[na curva, a carta escorrega do banco ao lado]",
  bridge: "[o ônibus passa sobre uma ponte de ferro]",
  sign: "[uma placa passa na chuva: GRANDE HOTEL DAS ÁGUAS · 2 km]",
  pullOk: "[a cordinha; a campainha do ônibus]",
  late: "O ônibus para mais à frente. Dá para voltar a pé.",
  driver: "Hotel das Águas? Fechou em 2005.",
  stop: "[o ônibus encosta; a porta abre com um chiado]",
  walk: "[a alameda das palmeiras; os passos na pedra molhada]",
  end: "Fim da linha.",
} as const;

export type PrologueStage = "prologo" | "onibus" | "jogo";
export type PrologueFx = {
  say(text: string, kind: "speech" | "sound" | "system", label?: string): void;
  fade(v: number, seconds: number): void;
  weather(w: "cigarras" | "silencio" | "chuva"): void;
  travel(place: string): void;
  /** Anda até um lugar (o corredor do ônibus); sem quem ande, a camada teleporta. */
  walk?(place: string): void;
  sfx(name: string): void;
  /** Peso da lâmpada âmbar (1 = normal). */
  lamp(v: number): void;
  bark(): void;
  /** Chegou à varanda; `missed`: desceu no lugar errado (ou ficou até o fim). */
  done(o: { missed: boolean }): void;
};

/** O que o ônibus chama com o brilho lento: a carta, depois o mapa, depois (passada a ponte) a cordinha. */
export type BusBeat = "carta" | "mapa" | "cordinha" | null;

export function createPrologue(fx: PrologueFx) {
  let stage: PrologueStage = "jogo";
  let t = 0;
  let fired = new Set<string>();
  let read = new Set<string>();
  let bridgeAt: number = BUS.bridge;
  /** Descendo: `stopAt` o ônibus para e a pessoa anda; `fadeAt` escurece; `arriveAt` a varanda. */
  let leaving: { stopAt: number; fadeAt: number; arriveAt: number; missed: boolean; walking: boolean } | null = null;
  const once = (id: string, when: boolean, run: () => void) => {
    if (when && !fired.has(id)) {
      fired.add(id);
      run();
    }
  };
  const leave = (at: number, missed: boolean) => {
    leaving = { stopAt: at, fadeAt: at + BUS.walkMax, arriveAt: at + BUS.walkMax + 2.6, missed, walking: false };
  };
  const enterBus = (fadeIn: number) => {
    stage = "onibus";
    t = 0;
    fired = new Set();
    read = new Set();
    bridgeAt = BUS.bridge;
    fx.lamp(1);
    fx.travel(BUS.seat);
    fx.weather("chuva");
    fx.fade(1, fadeIn);
  };

  return {
    stage: () => stage,
    /** Hora do relógio no prólogo (de 04:43 a 04:44). */
    clock: () => (stage === "prologo" && t < PROLOGUE.blackout ? "04:43" : "04:44"),
    /** Segundos do ônibus em que a ponte passa (muda depois de ler a carta e o mapa). */
    bridgeAt: () => bridgeAt,
    /** O ponto que o ônibus chama (o brilho lento da camada). */
    busBeat(): BusBeat {
      if (stage !== "onibus" || leaving) return null;
      if (!read.has("carta")) return "carta";
      if (!read.has("mapa")) return "mapa";
      return t >= bridgeAt ? "cordinha" : null;
    },
    start(from: Exclude<PrologueStage, "jogo"> = "prologo") {
      stage = from;
      t = 0;
      fired = new Set();
      leaving = null;
      if (from === "prologo") {
        fx.lamp(PROLOGUE.lamp);
        // a portaria às 04:43, no meio da sala (o save novo nasceria na varanda)
        fx.travel(PROLOGUE.place);
        fx.weather("chuva");
      } else enterBus(BUS.fadeIn);
    },
    /** A carta ou o mapa lidos no ônibus: lidos os dois, a ponte não demora. */
    read(id: "carta" | "mapa") {
      if (stage !== "onibus") return;
      read.add(id);
      if (read.has("carta") && read.has("mapa")) bridgeAt = Math.min(bridgeAt, Math.max(BUS.minBridge, t + BUS.afterRead));
    },
    /** Puxar a cordinha (só no ônibus, uma vez). */
    pull() {
      if (stage !== "onibus" || leaving) return;
      fx.sfx("campainha");
      fx.say(PROLOGUE_TEXT.pullOk, "sound");
      const right = t >= bridgeAt && t <= bridgeAt + BUS.window;
      if (!right) fx.say(PROLOGUE_TEXT.late, "system");
      fx.say(PROLOGUE_TEXT.driver, "speech", "motorista");
      leave(t + BUS.stop, !right);
    },
    /** A pessoa chegou à porta do ônibus (a camada avisa quando a caminhada termina): o fade começa já. */
    atDoor() {
      if (leaving?.walking && t < leaving.fadeAt) {
        leaving.fadeAt = t;
        leaving.arriveAt = t + 2.6;
      }
    },
    skip() {
      if (stage === "jogo") return;
      stage = "onibus";
      fx.fade(0, 0.3);
      leaving = { stopAt: t, fadeAt: t, arriveAt: t + 0.6, missed: false, walking: true };
      fired.add("parou");
      fired.add("escuro");
    },
    update(dt: number) {
      if (stage === "jogo") return;
      t += dt;
      if (leaving) {
        const l = leaving;
        once("parou", t >= l.stopAt, () => {
          fx.sfx("onibus-freio");
          fx.sfx("onibus-porta");
          fx.say(PROLOGUE_TEXT.stop, "sound");
          l.walking = true;
          if (fx.walk) fx.walk(BUS.door);
          else {
            l.fadeAt = t;
            l.arriveAt = t + 2.6;
          }
        });
        once("escuro", l.walking && t >= l.fadeAt, () => {
          fx.fade(0, 1.2);
          fx.say(PROLOGUE_TEXT.walk, "sound");
        });
        if (t >= l.arriveAt && fired.has("escuro")) {
          leaving = null;
          stage = "jogo";
          fx.lamp(1);
          fx.weather("cigarras");
          fx.travel("varanda");
          fx.fade(1, 2.5);
          fx.done({ missed: l.missed });
        }
        return;
      }
      if (stage === "prologo") {
        once("voz", t >= PROLOGUE.voiceAt, () => fx.say(MENSAGENS[MENSAGENS.length - 1].text, "speech", "secretária"));
        once("latido", t >= PROLOGUE.barkAt, () => fx.bark());
        once("apagao", t >= PROLOGUE.blackout, () => {
          fx.fade(0, 0.15);
          fx.weather("silencio");
          fx.lamp(0);
        });
        once("titulo", t >= PROLOGUE.titleAt, () => fx.say(PROLOGUE_TEXT.title, "system"));
        once("antes", t >= PROLOGUE.beforeAt, () => fx.say(PROLOGUE_TEXT.before, "system"));
        // a ponte de som: o ônibus se ouve no escuro antes de se ver
        once("motor", t >= PROLOGUE.engineAt, () => {
          fx.weather("chuva");
          fx.sfx("onibus-motor");
          fx.say(PROLOGUE_TEXT.engine, "sound");
        });
        if (t >= PROLOGUE.busAt) enterBus(BUS.fadeIn);
        return;
      }
      // no ônibus
      once("carta", t >= BUS.slide, () => fx.say(PROLOGUE_TEXT.slide, "sound"));
      once("ponte", t >= bridgeAt, () => fx.say(PROLOGUE_TEXT.bridge, "sound"));
      once("placa", t >= bridgeAt + BUS.sign, () => fx.say(PROLOGUE_TEXT.sign, "sound"));
      once("fim", t >= bridgeAt + BUS.end, () => {
        fx.say(PROLOGUE_TEXT.end, "speech", "motorista");
        fx.say(PROLOGUE_TEXT.driver, "speech", "motorista");
        leave(t + BUS.stop, true);
      });
    },
  };
}

export type Prologue = ReturnType<typeof createPrologue>;
