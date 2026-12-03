import { COAT_RACK_AT, VITRINE, WINDOW } from "../places";

/**
 * Onde pousam as peças do lado sul/leste e do parapeito (B13), em MUNDO (x para leste, z para o sul, y para cima). Dados puros,
 * sem three: a cena monta nestas poses, o teste prova que cabem e as tarefas seguintes (B16: examinar o casaco e o chapéu,
 * regar a muda, abrir a vitrine; B20: o estágio da muda) leem daqui. `ry` leva a FRENTE da peça (+z local) ao rumo
 * (sin ry, cos ry) em (x, z).
 */
export type FixturePose = { x: number; y: number; z: number; ry: number };

const center = (a: number, b: number) => (a + b) / 2;

/** Cabideiro (V0.2.3): o poste em `COAT_RACK_AT`; a frente do casaco olha para o oeste (para o estar), de perfil para quem entra. */
export const COAT_AT: FixturePose = { x: COAT_RACK_AT.x, y: 0, z: COAT_RACK_AT.z, ry: COAT_RACK_AT.ry };

/** Vitrine de remédios: encostada na parede leste, o vidro olha para o oeste (para a sala). */
export const VITRINE_SIZE = { w: 0.84, h: 1.82, d: 0.39 } as const;
export const VITRINE_AT: FixturePose = { x: VITRINE.x1 - VITRINE_SIZE.d / 2, y: 0, z: center(VITRINE.z0, VITRINE.z1), ry: -Math.PI / 2 };

/** Folga entre o fundo do vaso/regador e o peitoril (nada coplanar). */
const ON_SILL = WINDOW.sill + 0.001;
/** O parapeito (o granito sai 5 cm da parede para a sala: x de −2,37, a face de dentro do caixilho, a −2,20). A muda e o regador ficam no meio dele. */
export const SILL_X = -2.262;
/** A muda, em vaso, no parapeito, na metade sul do vão; a frente da etiqueta olha para a sala (+x). */
export const SEEDLING_AT: FixturePose = { x: SILL_X, y: ON_SILL, z: -0.62, ry: Math.PI / 2 };
/** O regador ao lado dela, com o bico apontando para a muda (para o sul, +z). */
export const CAN_AT: FixturePose = { x: SILL_X, y: ON_SILL, z: -1.14, ry: 0 };
