import type { SoundZone } from "./zones";

/**
 * A chuva por lugar (F6). Dados e relógio PUROS: `rainSound.ts` só traduz a mistura e o fôlego em nós WebAudio.
 *
 * É UMA chuva só (pedido do dono em 07/12, com duas gravações de referência: "dentro de algum lugar", uma cabana de
 * madeira, e "fora", uma trilha no mato): o mesmo leito ouvido por dois caminhos. FORA é larga, com o detalhe fino das
 * gotas nas folhas e pingos soltos; DENTRO é a mesma chuva abafada pelas paredes, com o tamborilar grave no telhado.
 * `open` (0 dentro, 1 ao ar livre) mistura os dois e muda andando: perto da porta para fora a chuva de fora entra,
 * perto do vidro as gotas batem nele, e quanto mais fundo na casa (`depth`), mais abafada e baixa.
 */
export type RainPlace = {
  /** 0 colado à fachada, 1 no fundo da casa (abafa e abaixa o caminho de dentro). */
  depth: number;
  /** Gotas no vidro por segundo, com o ouvido encostado na janela. */
  glass: number;
  /** Quanto do trovão passa. */
  thunder: number;
};

export const RAIN_PLACE: Record<SoundZone, RainPlace> = {
  varanda: { depth: 0, glass: 0, thunder: 1 },
  sacada: { depth: 0, glass: 0, thunder: 1 },
  portaria: { depth: 0.25, glass: 5, thunder: 0.75 },
  onibus: { depth: 0.1, glass: 6, thunder: 0.5 },
  copa: { depth: 0.45, glass: 3, thunder: 0.55 },
  saguao: { depth: 0.55, glass: 0, thunder: 0.5 },
  leitura: { depth: 0.55, glass: 2.5, thunder: 0.5 },
  corredor: { depth: 0.7, glass: 0, thunder: 0.45 },
  quarto: { depth: 0.8, glass: 1.2, thunder: 0.4 },
};

/** Como a chuva chega ao ouvido agora (o que `rainSound` aplica). */
export type RainMix = {
  /** Ganho do caminho de fora (o céu aberto). */
  outside: number;
  /** Ganho do caminho de dentro (a mesma chuva através da casa). */
  inside: number;
  /** Corte do passa-baixa do caminho de dentro (Hz). */
  muffle: number;
  /** Batidas no telhado de madeira por segundo (dentro). */
  patter: number;
  /** Gotículas nas folhas por segundo (fora). */
  detail: number;
  /** Pingos grossos que caem das folhas e da calha por segundo (fora). */
  drips: number;
  /** Gotas no vidro por segundo. */
  glassRate: number;
  thunder: number;
  thunderCutoff: number;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const OUTSIDE_LEVEL = 0.085;
const INSIDE_LEVEL = 0.045;

/** A mistura da chuva na zona `zone`, com `window` (perto do vidro) e `open` (quanto do lado de fora chega). */
export function rainAt(zone: SoundZone, window: number, open: number): RainMix {
  const p = RAIN_PLACE[zone];
  const w = clamp01(window);
  const o = clamp01(open);
  const inner = 1 - p.depth;
  return {
    outside: OUTSIDE_LEVEL * o,
    inside: (1 - o) * (INSIDE_LEVEL * Math.pow(inner, 1.4) + 0.004),
    muffle: (260 + 1500 * Math.pow(inner, 1.5)) * (1 + 0.7 * w),
    patter: 16 * (1 - o) * Math.pow(inner, 0.8),
    detail: 34 * o,
    drips: 3.2 * o,
    glassRate: p.glass * w * w * (1 - o),
    thunder: p.thunder,
    thunderCutoff: 260 + 640 * o + 160 * inner,
  };
}

/** As fases do fôlego da chuva (nada de laço igual): calma, chuva, rajada. */
export type RainPhase = "calma" | "chuva" | "rajada";
const PHASE: Record<RainPhase, { gain: [number, number]; dur: [number, number] }> = {
  calma: { gain: [0.4, 0.6], dur: [18, 40] },
  chuva: { gain: [0.8, 1], dur: [25, 55] },
  rajada: { gain: [1.15, 1.35], dur: [5, 12] },
};
/** Que fase vem depois (a rajada sempre volta para a chuva; a calma é seguida de chuva ou rajada). */
const NEXT: Record<RainPhase, [RainPhase, number][]> = {
  calma: [["chuva", 0.8], ["rajada", 0.2]],
  chuva: [["calma", 0.45], ["rajada", 0.4], ["chuva", 0.15]],
  rajada: [["chuva", 1]],
};
/** Trovão distante: um a cada 40–110 s, nunca na calma (a calma é o respiro). */
const THUNDER_GAP: [number, number] = [40, 110];
/**
 * Habituação: no mesmo lugar e sem nada acontecer, a chuva vai para o fundo (até −5 dB em 3 min). Troca de zona ou
 * trovão traz de volta. É o que impede o "fica chato" do laço.
 */
export const HABITUATION = { floor: 0.56, tau: 120 } as const;

export type RainBreath = {
  readonly phase: RainPhase;
  /** Multiplicador do nível agora (fase × habituação). */
  readonly gain: number;
  /** Anda `dt` segundos; devolve a força do trovão quando ele cai neste passo. */
  tick(dt: number): { thunder: number | null; phaseChanged: boolean };
  /** O ouvido mudou de zona: a chuva volta ao primeiro plano. */
  moved(): void;
};

const lerp = (r: [number, number], k: number) => r[0] + (r[1] - r[0]) * k;

export function createRainBreath(rand: () => number = Math.random): RainBreath {
  let phase: RainPhase = "chuva";
  let left = lerp(PHASE.chuva.dur, rand());
  let phaseGain = lerp(PHASE.chuva.gain, rand());
  let untilThunder = lerp(THUNDER_GAP, rand()) * 0.5; // o 1º vem mais cedo (a chuva acabou de chegar)
  let sameFor = 0;
  const habit = () => HABITUATION.floor + (1 - HABITUATION.floor) * Math.exp(-sameFor / HABITUATION.tau);
  const pick = (): RainPhase => {
    let r = rand();
    for (const [p, w] of NEXT[phase]) {
      r -= w;
      if (r <= 0) return p;
    }
    return NEXT[phase][0][0];
  };
  return {
    get phase() {
      return phase;
    },
    get gain() {
      return phaseGain * habit();
    },
    tick(dt) {
      const step = Math.max(0, Math.min(1, Number.isFinite(dt) ? dt : 0));
      sameFor += step;
      left -= step;
      let phaseChanged = false;
      if (left <= 0) {
        phase = pick();
        left = lerp(PHASE[phase].dur, rand());
        phaseGain = lerp(PHASE[phase].gain, rand());
        phaseChanged = true;
      }
      let thunder: number | null = null;
      untilThunder -= step;
      if (untilThunder <= 0) {
        untilThunder = lerp(THUNDER_GAP, rand());
        if (phase !== "calma") {
          thunder = 0.5 + rand() * 0.5;
          sameFor = Math.min(sameFor, 30); // o trovão acorda o ouvido
        }
      }
      return { thunder, phaseChanged };
    },
    moved() {
      sameFor = 0;
    },
  };
}
