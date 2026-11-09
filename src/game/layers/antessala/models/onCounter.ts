import { COUNTER } from "../places";
import { GUESTBOOK } from "./guestbook";
import { LETTER } from "./letter.textures";
import { TYPEWRITER } from "./typewriter";

/**
 * Onde cada coisa do balcão pousa (B10), em coordenadas de MUNDO (a sala é centrada na origem; x para leste, z para o
 * sul). Dados puros, sem three: a cena monta nestas poses, o teste prova que as pegadas cabem no tampo e não se
 * sobrepõem, e as tarefas seguintes (B15 o celular, B16 as interações, B19 a caneca morna) leem daqui.
 *
 * O visitante chega pelo lado oeste do balcão e olha para leste: a frente de cada objeto (o teclado da máquina, a
 * página que se lê, a boca da gaveta…) olha para o oeste. `ry` é a rotação em y que leva a frente local (+z) para
 * o oeste (−π/2).
 */
const WEST = -Math.PI / 2;

/** Altura do tampo de fórmica (o topo; o aro de alumínio sobe 2 mm além dele). */
export const TOP = COUNTER.top;

type Pose = { x: number; y: number; z: number; ry: number };

/** Máquina de escrever, sob a lâmpada (x 0,98; z −0,55). */
export const TYPEWRITER_AT: Pose = { x: 1.02, y: TOP, z: -0.55, ry: WEST };
/** Livro de visitas aberto, ao norte da máquina: a página da esquerda de quem lê fica ao norte. */
export const GUESTBOOK_AT: Pose = { x: 0.98, y: TOP, z: -1.1, ry: WEST };
/** Caneca, em cima de um dos anéis de café que o tampo já mostra (a alça aponta para sudoeste, para a mão de quem a pega). */
export const MUG_AT: Pose = { x: 0.85, y: TOP, z: 0.015, ry: (-2 * Math.PI) / 3 };
/** Carta dobrada: o eixo comprido corre de norte a sul, com a base do celular por cima do meio dela. */
export const LETTER_AT: Pose = { x: 1.06, y: TOP, z: 0.06, ry: Math.PI / 2 };
/** Base do celular, em cima da carta (a base fica 0,5 mm acima do topo da carta): a frente (onde o celular encosta) olha para oeste. */
export const PHONE_DOCK: Pose = { x: 1.06, y: TOP + LETTER.lift + LETTER.t + 0.0011 + 0.0005, z: 0.07, ry: WEST };
/**
 * Onde o celular fica quando está na base, no quadro LOCAL da base (+z frente, +y para cima): o centro do aparelho e o
 * quanto ele deita para trás (rad, em x). Medidas do slider (B15): o pé dele encosta no tampo da base, atrás do lábio, e o
 * verso apoia no encosto. A B16 liga o "pegar".
 */
export const PHONE_SEAT = { local: { x: 0, y: 0.0596, z: -0.0114 }, lean: 0.5 } as const;
/** A tomada na parede leste, onde o fio da base termina (posição do centro da placa). */
export const SOCKET_AT = { x: 2.25, y: 0.3, z: -0.06 } as const;

/** Retângulo (x0, x1, z0, z1) que a pegada de cada coisa ocupa em mundo, sem alças nem fios soltos. */
export type Footprint = { id: string; x0: number; x1: number; z0: number; z1: number };

/** Gira a meia-medida (hx, hz) do quadro local pela rotação `ry` e a soma ao centro: o retângulo alinhado aos eixos de mundo. */
function box(id: string, at: Pose, hx: number, hz: number, shift: { x?: number; z?: number } = {}): Footprint {
  const c = Math.cos(at.ry);
  const s = Math.sin(at.ry);
  // um ponto local (lx, lz) vai para (x + lx·cos + lz·sin, z − lx·sin + lz·cos): as meias-medidas viram o envelope
  const ex = Math.abs(hx * c) + Math.abs(hz * s);
  const ez = Math.abs(hx * s) + Math.abs(hz * c);
  const cx = at.x + (shift.x ?? 0) * c + (shift.z ?? 0) * s;
  const cz = at.z - (shift.x ?? 0) * s + (shift.z ?? 0) * c;
  return { id, x0: cx - ex, x1: cx + ex, z0: cz - ez, z1: cz + ez };
}

export const FOOTPRINTS: readonly Footprint[] = [
  // com os botões do rolo e a alavanca, que saem dos lados (±0,25 m)
  box("maquina", TYPEWRITER_AT, 0.25, TYPEWRITER.d / 2),
  box("livro", GUESTBOOK_AT, GUESTBOOK.pw + GUESTBOOK.over, GUESTBOOK.pd / 2 + GUESTBOOK.over),
  box("caneca", MUG_AT, 0.0412 + 0.0095, 0.0412),
  box("carta", LETTER_AT, LETTER.w / 2, LETTER.d / 2),
  box("base", PHONE_DOCK, 0.032, 0.045),
];
