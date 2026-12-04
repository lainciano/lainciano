/**
 * Ações semânticas do jogo (contrato §3): teclado, mouse travado e toque produzem as mesmas ações, e as regras do
 * jogo só leem isto, nunca `KeyboardEvent`.
 *
 * - `move`: contribuição de movimento em eixos de tela (x direita, z para trás: W = z −1). O adaptador soma as
 *   teclas seguradas e manda o vetor já somado; quem recebe trata o último `move` como o estado atual.
 * - `look`: delta em pixels de mouse, ou do dedo já ampliado com `from: "touch"` (a sensibilidade é do controlador, uma
 *   para cada). `turn`: giro pelas teclas, já em radianos (yaw + é esquerda, pitch + é cima), sem sensibilidade.
 * - `interact`: apertar/soltar (ações de segurar).
 * - `run`, `crouch`, `peek`: estado enquanto a tecla é segurada. Em "alternar", `run` com `look` é o Shift que só olha
 *   ("setas, uma mão", o esquerdo) e `undo` avisa que o Shift apertado virou olhar: nenhum dos dois alterna.
 * - `back`: fecha painéis (E, ⌫ ou botão direito; Esc só por tolerância, bíblia 12b.5).
 * - `nav`: só no painel de foco (B18): setas/WASD movem o foco entre as peças (`dx` direita +1, `dy` para cima +1) e, na
 *   peça que trata (as rodas do cadeado), giram. Arrastar no painel de foco manda `rotate` em pixels.
 * - `nav` no celular (V0.0.5): setas/WASD movem a seleção do aparelho (cima/esquerda = item anterior, baixo/direita =
 *   próximo) e Enter (`interact`) confirma, como o toque e o mouse; E e ⌫ voltam.
 * - `rotate`, `zoom`: só no exame (T9). `rotate` é arrasto em pixels (setas mandam passos de 24 px); `zoom` tem o
 *   sinal da roda: negativo aproxima, positivo afasta.
 */
export type Action =
  | { type: "move"; x: number; z: number }
  | { type: "look"; dx: number; dy: number; from?: "touch" }
  | { type: "turn"; yaw: number; pitch: number }
  | { type: "interact"; down: boolean }
  | { type: "cycle" }
  | { type: "places" }
  | { type: "phone" }
  | { type: "run"; on: boolean; look?: boolean; undo?: boolean }
  | { type: "crouch"; on: boolean }
  | { type: "peek"; dir: -1 | 0 | 1 }
  | { type: "flash" }
  | { type: "back" }
  | { type: "read" }
  | { type: "rotate"; dx: number; dy: number }
  | { type: "zoom"; delta: number }
  | { type: "nav"; dx: -1 | 0 | 1; dy: -1 | 0 | 1 };

/** Em que o jogo está: andar, um dos painéis (exame, leitura, celular, foco) ou um menu (lista de lugares). */
export type InputMode = "walk" | "examine" | "read" | "phone" | "menu" | "focus";


export const isPanel = (mode: InputMode): boolean => mode !== "walk";

/**
 * Ação que só SOLTA algo segurado (parar de andar, de correr, de agachar, de espiar, soltar a interação). Chega ao
 * jogador mesmo com um painel aberto: abrir a lista com W segurado não pode deixar o jogador andando sozinho.
 */
export function isRelease(a: Action): boolean {
  switch (a.type) {
    case "move":
      return a.x === 0 && a.z === 0;
    case "run":
    case "crouch":
      return !a.on;
    case "peek":
      return a.dir === 0;
    case "interact":
      return !a.down;
    default:
      return false;
  }
}
