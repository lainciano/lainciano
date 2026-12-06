import type { SoundZone } from "./zones";

/**
 * A chuva por lugar (F6, pedido do dono em 06/12: "a chuva incomoda depois de um tempo"). Dados e relógio PUROS:
 * `game-audio.ts` só traduz o perfil e o fôlego em nós WebAudio.
 *
 * Perfil = como a chuva chega ao ouvido em cada zona: `level` (quanto passa), `cutoff` (parede abafa o agudo),
 * `roof` (o tambor no telhado/teto, grave), `hiss` (o chiado aberto do céu), `glass` (gotas no vidro por segundo,
 * multiplicado pela proximidade da janela), `splash` (pingos grossos de calha e poça perto, por segundo) e `thunder`
 * (quanto do trovão distante passa).
 */
export type RainProfile = { level: number; cutoff: number; roof: number; hiss: number; glass: number; splash: number; thunder: number; thunderCutoff: number };

export const RAIN_PROFILE: Record<SoundZone, RainProfile> = {
  // aberta: o céu inteiro, calha e poça perto
  varanda: { level: 0.085, cutoff: 9000, roof: 0.55, hiss: 0.6, glass: 0, splash: 2.4, thunder: 1, thunderCutoff: 900 },
  sacada: { level: 0.075, cutoff: 8000, roof: 0.45, hiss: 0.55, glass: 0, splash: 1.6, thunder: 1, thunderCutoff: 800 },
  // abafada atrás da parede; perto da janela abre e as gotas batem no vidro
  portaria: { level: 0.03, cutoff: 1300, roof: 0.9, hiss: 0.08, glass: 5, splash: 0, thunder: 0.6, thunderCutoff: 380 },
  onibus: { level: 0.045, cutoff: 2200, roof: 1, hiss: 0.15, glass: 6, splash: 0, thunder: 0.5, thunderCutoff: 400 },
  // mais longe
  copa: { level: 0.018, cutoff: 900, roof: 1, hiss: 0.04, glass: 3, splash: 0, thunder: 0.45, thunderCutoff: 320 },
  saguao: { level: 0.016, cutoff: 800, roof: 1, hiss: 0.03, glass: 0, splash: 0, thunder: 0.4, thunderCutoff: 300 },
  corredor: { level: 0.012, cutoff: 650, roof: 1, hiss: 0.02, glass: 0, splash: 0, thunder: 0.35, thunderCutoff: 260 },
  leitura: { level: 0.014, cutoff: 750, roof: 1, hiss: 0.03, glass: 2.5, splash: 0, thunder: 0.4, thunderCutoff: 300 },
  // quase só um rumor
  quarto: { level: 0.007, cutoff: 420, roof: 1, hiss: 0, glass: 1.2, splash: 0, thunder: 0.3, thunderCutoff: 220 },
};

/** Perto da janela o vidro deixa passar mais e mais agudo (portaria, copa, quartos). */
export function rainAt(zone: SoundZone, window: number): RainProfile & { glassRate: number } {
  const p = RAIN_PROFILE[zone];
  const w = Math.max(0, Math.min(1, window));
  return { ...p, level: p.level * (1 + w * 0.8), cutoff: p.cutoff * (1 + w * 1.2), glassRate: p.glass * w * w };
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
