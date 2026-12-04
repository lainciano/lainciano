import { isRelease, type Action, type InputMode } from "../input/actions";

/**
 * A pausa única da sessão (controles R17). O mundo da camada para (atualização das camadas, rotas, relógio de pistas,
 * fila de legendas, áudio baixo) com a aba escondida (o celular bloqueado chega assim) ou "pausado" (o mouse caiu
 * andando). Um painel aberto pelo teclado com o mouse solto é a pessoa de volta: o mundo anda enquanto ele está no
 * topo (as mãos precisam abrir o celular) e para de novo se ela volta a andar sem travar o mouse. O tempo parado sai
 * do relógio do mundo: voltar retoma do mesmo quadro. Lógica pura.
 */
export type PauseGate = {
  setHidden(on: boolean): void;
  /** "Pausado": o mouse caiu sem pedir (ou voltou, `false`). */
  setUnlocked(on: boolean): void;
  frozen(): boolean;
  /**
   * A ação pode agir agora? Com o mundo parado só passam soltar e abrir um painel (celular, lugares): o resto cai ali
   * mesmo, nada fica guardado para a volta. Vale no instante, sem esperar o quadro (o painel acabou de fechar).
   */
  admits(a: Action): boolean;
  /** Um quadro do loop: o passo e o tempo do mundo, ou `null` se ele está parado. */
  frame(dt: number, t: number): { dt: number; t: number } | null;
};

export function createPauseGate(mode: () => InputMode, onChange: (frozen: boolean) => void): PauseGate {
  let hidden = false;
  let unlocked = false;
  let frozen = false;
  let skipped = 0;
  const sync = () => {
    const next = hidden || (unlocked && mode() === "walk");
    if (next !== frozen) {
      frozen = next;
      onChange(next);
    }
    return next;
  };
  return {
    setHidden(on) {
      hidden = on;
      sync();
    },
    setUnlocked(on) {
      unlocked = on;
      sync();
    },
    frozen: () => frozen,
    admits: (a) => !sync() || isRelease(a) || a.type === "phone" || a.type === "places",
    frame(dt, t) {
      if (!sync()) return { dt, t: t - skipped };
      skipped += dt;
      return null;
    },
  };
}

/**
 * O aviso "pausado" esconde as falas, então só vai à tela com o mundo de fato parado (e a fila de falas segurada): com
 * um painel aberto pelo teclado ele sai, e nenhuma fala corre ou expira invisível.
 */
export const pauseNotice = (unlocked: boolean, frozen: boolean): boolean => unlocked && frozen;

type LetGo = { interaction: () => { cancelHold(): void } | null; player: () => { stopRun(): void } | null };

/** Larga o que ficaria ligado sozinho: o segurar em andamento ("tocar duas vezes") e a corrida alternada. */
export const letGo = (d: LetGo) => {
  d.interaction()?.cancelHold();
  d.player()?.stopRun();
};

/**
 * O que acompanha o mundo parar e voltar: o som baixa, a casca segura as falas e cai o que estava ligado (na volta cai
 * também o que foi começado com o mundo parado).
 */
export const worldFreeze = (d: { audio: { pause(on: boolean): void }; hold(on: boolean): void } & LetGo) => (frozen: boolean) => {
  d.audio.pause(frozen);
  d.hold(frozen);
  letGo(d);
};
