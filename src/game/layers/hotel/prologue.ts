import { MENSAGENS } from "./texts";

/**
 * O prólogo do Episódio 1 (roteiro + espinha de 05/12): **"04:43"** jogável (a portaria quase escura, o relógio
 * andando, a voz do Vigia gravando na secretária, um latido da escada; às 04:44, o apagão e o título) e **"horas antes"**:
 * o último ônibus da serra (a carta, o mapa, a cordinha; descer depois da ponte, na placa; errar não pune). Linha do
 * tempo pura: os efeitos chegam por `PrologueFx` (a camada liga à cena, à voz e ao fade). Texto em RASCUNHO.
 */

export const PROLOGUE = { place: "centro", lamp: 0.3, voiceAt: 2.5, barkAt: 26, blackout: 44, titleAt: 46.5, beforeAt: 50, busAt: 52.5 } as const;
/** Segundos dentro do ônibus: a ponte passa, a placa passa logo depois; a janela certa para puxar; o fim da linha. */
export const BUS = { seat: "onibus-banco", bridge: 40, sign: 46, window: [40, 62] as const, end: 110 } as const;

export const PROLOGUE_TEXT = {
  title: "Grande Hotel das Águas",
  before: "Horas antes.",
  bridge: "[o ônibus passa sobre uma ponte de ferro]",
  sign: "[uma placa passa na chuva: GRANDE HOTEL DAS ÁGUAS · 2 km]",
  pullOk: "[a cordinha; a campainha do ônibus]",
  late: "O ônibus para mais à frente. Dá para voltar a pé.",
  driver: "Hotel das Águas? Fechou em 2005.",
  end: "Fim da linha.",
} as const;

export type PrologueStage = "prologo" | "onibus" | "jogo";
export type PrologueFx = {
  say(text: string, kind: "speech" | "sound" | "system", label?: string): void;
  fade(v: number, seconds: number): void;
  weather(w: "cigarras" | "silencio" | "chuva"): void;
  travel(place: string): void;
  sfx(name: string): void;
  /** Peso da lâmpada âmbar (1 = normal). */
  lamp(v: number): void;
  bark(): void;
  /** Chegou à varanda; `missed`: desceu no lugar errado (ou ficou até o fim). */
  done(o: { missed: boolean }): void;
};

export function createPrologue(fx: PrologueFx) {
  let stage: PrologueStage = "jogo";
  let t = 0;
  let fired = new Set<string>();
  let leaving: { at: number; missed: boolean } | null = null;
  const once = (id: string, when: boolean, run: () => void) => {
    if (when && !fired.has(id)) {
      fired.add(id);
      run();
    }
  };


  return {
    stage: () => stage,
    /** Hora do relógio no prólogo (de 04:43 a 04:44). */
    clock: () => (stage === "prologo" && t < PROLOGUE.blackout ? "04:43" : "04:44"),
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
      } else {
        fx.travel(BUS.seat);
        fx.weather("chuva");
        fx.fade(1, 1.5);
      }
    },
    /** Puxar a cordinha (só no ônibus, uma vez). */
    pull() {
      if (stage !== "onibus" || leaving) return;
      fx.sfx("campainha");
      fx.say(PROLOGUE_TEXT.pullOk, "sound");
      const right = t >= BUS.window[0] && t <= BUS.window[1];
      if (!right) fx.say(PROLOGUE_TEXT.late, "system");
      fx.say(PROLOGUE_TEXT.driver, "speech", "motorista");
      leaving = { at: t + 4, missed: !right };
    },
    skip() {
      if (stage === "jogo") return;
      stage = "onibus";
      fx.fade(0, 0.3);
      leaving = { at: t, missed: false };
    },
    update(dt: number) {
      if (stage === "jogo") return;
      t += dt;
      if (leaving) {
        if (t >= leaving.at + 1) {
          const { missed } = leaving;
          leaving = null;
          stage = "jogo";
          fx.lamp(1);
          fx.weather("cigarras");
          fx.travel("varanda");
          fx.fade(1, 2);
          fx.done({ missed });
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
        if (t >= PROLOGUE.busAt) {
          stage = "onibus";
          t = 0;
          fired = new Set();
          fx.lamp(1);
          fx.travel(BUS.seat);
          fx.weather("chuva");
          fx.fade(1, 1.5);
        }
        return;
      }
      // no ônibus
      once("ponte", t >= BUS.bridge, () => fx.say(PROLOGUE_TEXT.bridge, "sound"));
      once("placa", t >= BUS.sign, () => fx.say(PROLOGUE_TEXT.sign, "sound"));
      once("fim", t >= BUS.end, () => {
        fx.say(PROLOGUE_TEXT.end, "speech", "motorista");
        fx.say(PROLOGUE_TEXT.driver, "speech", "motorista");
        leaving = { at: t + 3, missed: true };
      });
    },
  };
}

export type Prologue = ReturnType<typeof createPrologue>;
