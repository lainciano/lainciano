import type { PoseId } from "../antessala/pieces/vigia/poses";

/**
 * O Vigia no Episódio 1 (spec §6, emendas 1 e 2): o cérebro, sem three. Decide o lugar para onde ele vai (um id do grafo
 * de lugares do hotel), a pose, para onde olha e quando a confiança sobe (os eventos que o redutor do episódio recebe).
 * O rig (`dogRig.ts`) anda até o lugar pelo grafo, só quando está longe da câmera (degrau B do T1).
 *
 * | confiança | onde | o que faz |
 * |---|---|---|
 * | 0 | degraus da varanda | deitado, de olho; com a tigela cheia e a pessoa longe dela, vai beber → `drank` |
 * | 1 | soleira (dentro da porta sul) | sentado; quem senta ou fica quieta 10 s recebe a visita → `near` |
 * | 2 | relógio (dentro) | fica de olho no relógio parado; com o relógio andando e a chuva, chega e confia → `trust` |
 * | 3 | junto da pessoa | segue de lugar em lugar; deita ao lado da cadeira da varanda quando ela senta |
 *
 * "Chamar" (segurar E olhando para ele) manda ir ao lugar do próximo fato não visto e olhar para lá por 20 s; sem
 * confiança ele só vira a cabeça para lá de onde está.
 */

export const DOG_HOME = "varanda-degraus";
const SOLEIRA = "entrada";
const WATCH = "relogio";
const BOWL = "varanda";
/** Lugares longe da tigela (a pessoa não está perto: ele vai beber). */
const NEAR_BOWL = new Set(["varanda", "varanda-cadeira", "varanda-degraus"]);

/** Onde cada fato se vê (para o "chamar"). */
export const FACT_PLACE: Record<string, string> = {
  reserva: "balcao",
  gancho12: "quadro-chaves",
  relogio: "relogio",
  rondas: "balcao",
  gaveta: "atras-balcao",
  "chave12-nao-gira": "porta-norte",
  mestra: "quadro-chaves",
  tigela: "varanda",
  coleira: "",
};

const T = { drink: 5, bowlWait: 3, visit: 10, trustStill: 6, follow: 2, point: 20 } as const;

export type DogSense = {
  dt: number;
  /** Lugar da pessoa (id do grafo) e se está sentada / parada há quantos segundos. */
  player: string;
  sitting: boolean;
  still: number;
  /** Onde o cachorro está (último lugar alcançado) e se chegou ao alvo atual. */
  dogAt: string;
  arrived: boolean;
  trust: 0 | 1 | 2 | 3;
  bowl: boolean;
  clock: boolean;
  rain: boolean;
};

export type DogLook = "player" | "clock" | "fact" | "none";
export type DogPlan = { target: string; pose: PoseId; look: DogLook; bark: boolean; events: ("drank" | "near" | "trust")[] };

export function createDogBrain() {
  let wait = 0;
  let drinking = -1;
  let followFor = 0;
  let pointing: { place: string; left: number } | null = null;
  let pendingBark = false;
  let lastTarget = DOG_HOME;

  const step = (s: DogSense): DogPlan => {
    const events: DogPlan["events"] = [];
    const bark = pendingBark;
    pendingBark = false;
    const plan = (target: string, pose: PoseId, look: DogLook): DogPlan => {
      lastTarget = target;
      return { target, pose, look, bark, events };
    };

    if (pointing) {
      pointing.left -= s.dt;
      if (pointing.left <= 0) pointing = null;
      else if (pointing.place) return plan(pointing.place, "sentado", "fact");
      else return plan(lastTarget, "em-pe", "fact");
    }

    switch (s.trust) {
      case 0: {
        if (drinking >= 0) {
          if (s.dogAt === BOWL && s.arrived) {
            drinking += s.dt;
            if (drinking >= T.drink) {
              drinking = -1;
              events.push("drank");
              return plan(SOLEIRA, "em-pe", "none");
            }
            return plan(BOWL, "bebendo", "none");
          }
          return plan(BOWL, "em-pe", "none");
        }
        if (s.bowl && !NEAR_BOWL.has(s.player)) {
          wait += s.dt;
          if (wait >= T.bowlWait) {
            wait = 0;
            drinking = 0;
            return plan(BOWL, "em-pe", "none");
          }
        } else wait = 0;
        return plan(DOG_HOME, "deitado", "player");
      }
      case 1: {
        if (s.sitting || s.still >= T.visit) {
          wait += s.dt;
          if (s.dogAt === s.player && s.arrived) {
            events.push("near");
            return plan(s.player, "sentado", "player");
          }
          if (s.sitting || wait >= 0) return plan(s.player, "em-pe", "player");
        }
        wait = 0;
        return plan(SOLEIRA, "sentado", "player");
      }
      case 2: {
        if (!(s.clock && s.rain)) return plan(WATCH, "sentado", "clock");
        if (s.dogAt === s.player && s.arrived) {
          if (s.sitting || s.still >= T.trustStill) events.push("trust");
          return plan(s.player, "sentado", "player");
        }
        return plan(s.player, "em-pe", "player");
      }
      case 3: {
        if (s.player !== lastTarget) {
          followFor += s.dt;
          if (followFor < T.follow) return plan(lastTarget, "sentado", "player");
        }
        followFor = 0;
        const lie = s.sitting && s.player === "varanda-cadeira";
        return plan(s.player, lie ? "deitado" : "sentado", "player");
      }
    }
  };

  return {
    step,
    /**
     * "Chamar" (emenda 2). Devolve se ele vai até lá (com confiança) ou só olha. A tigela é dele: depois da chuva ele vai
     * até ela mesmo sem confiar (a condução de 06/12: o Vigia anda até a varanda e mostra a próxima coisa).
     */
    call(fact: string, trust: number): boolean {
      const place = FACT_PLACE[fact] ?? "";
      const goes = (trust >= 1 || fact === "tigela") && place !== "";
      pointing = { place: goes ? place : "", left: T.point };
      return goes;
    },
    bark() {
      pendingBark = true;
    },
  };
}

export type DogBrain = ReturnType<typeof createDogBrain>;
