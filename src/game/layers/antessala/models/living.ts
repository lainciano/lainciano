import type * as THREE from "three";
import { buildRug, type Maker, type RugParts, type RugVariantId } from "../../../render/kit";
import { HEATER, RUG, SIDE_TABLE, SOFA } from "../places";
import { drawLivingWood } from "./living.textures";

/**
 * O canto do estar (B12): onde cada peça pousa, em coordenadas de MUNDO (a sala é centrada na origem; x para leste, z para
 * o sul, y para cima), e o que as peças dividem entre si. Dados puros, sem three em tempo de execução: a cena monta nestas
 * poses, o teste prova que cabem nas pegadas e que não se tocam, e as tarefas seguintes (B16: sentar, pegar o rádio, virar
 * o shape, examinar os All Star) leem daqui.
 *
 * Quadro local de cada peça: origem no centro do pé (ou, no shape, no centro da tábua), +y para cima, a FRENTE em +z.
 */
export type LivingPose = { x: number; y: number; z: number; ry: number; rx?: number; rz?: number };

const center = (a: number, b: number) => (a + b) / 2;

/** Espessura do tapete (o topo dele): a mesinha pousa em cima, o resto do estar no granilite. */
export const RUG_PILE = 0.007;
/** Tapete do estar: a caixa é a pegada de `places.ts` (a zona `tapete` do som); o desenho é o `variant`. */
export const RUG_BOX = RUG;
/** Variante em uso (a B16/B20 troca por item). */
export const RUG_VARIANT = "brasa" as const;
/** A lombada: tapete empurrado pela porta, a 30 cm da ponta leste, um pouco torta (longe da mesinha e do sofá). */
export const RUG_RIDGE = { x: RUG.x1 - 0.3, lean: -0.06, width: 0.07, height: 0.014 } as const;

/** O tapete é montado em coordenadas de MUNDO (a grade inteira já está na caixa `RUG_BOX`): pose neutra. */
export const RUG_AT: LivingPose = { x: 0, y: 0, z: 0, ry: 0 };

/** Sofá de courino: encostado na parede oeste, a frente (as almofadas) olha para leste. */
export const SOFA_SIZE = { w: SOFA.z1 - SOFA.z0, d: SOFA.x1 - SOFA.x0, h: 0.9 } as const;
export const SOFA_AT: LivingPose = { x: center(SOFA.x0, SOFA.x1), y: 0, z: center(SOFA.z0, SOFA.z1), ry: Math.PI / 2 };

/** Mesinha: 56 × 44 cm, 47 cm de altura, em cima do tapete. */
export const SIDE_TABLE_SIZE = { w: SIDE_TABLE.x1 - SIDE_TABLE.x0, d: SIDE_TABLE.z1 - SIDE_TABLE.z0, h: 0.47 } as const;
export const SIDE_TABLE_AT: LivingPose = { x: center(SIDE_TABLE.x0, SIDE_TABLE.x1), y: RUG_PILE, z: center(SIDE_TABLE.z0, SIDE_TABLE.z1), ry: 0 };

/** Rádio de bolso deitado sobre o tampo, com a antena para o norte (de quem vem do sofá se lê de frente). */
export const RADIO_AT: LivingPose = { x: -0.95, y: SIDE_TABLE_AT.y + SIDE_TABLE_SIZE.h, z: 0.78, ry: 0.22 };

/** Aquecedor: colado na parede sul (a costa em z = 2,49), a frente com a resistência olha para o norte. */
export const HEATER_SIZE = { w: 0.46, d: 0.32, h: 0.56 } as const;
export const HEATER_AT: LivingPose = { x: center(HEATER.x0, HEATER.x1), y: 0, z: HEATER.z1 - 0.01 - HEATER_SIZE.d / 2, ry: Math.PI };

/**
 * Shape de skate na parede oeste, acima do sofá, na horizontal: 80 × 20 cm, a arte para o quarto e a lixa (com o mapa) para
 * a parede. Quadro de parede: +x à direita de quem olha (norte), +y para cima, +z para a sala. Pendurado em dois pinos.
 */
export const SHAPE_SIZE = { len: 0.8, wid: 0.2, t: 0.007, peg: 0.065 } as const;
export const SHAPE_AT: LivingPose = { x: -2.25 + SHAPE_SIZE.peg + SHAPE_SIZE.t / 2, y: 1.52, z: 1.12, ry: Math.PI / 2 };

/**
 * O par de All Star no canto sudoeste, entre o fim do sofá e o aquecedor: o pé direito de pé, o esquerdo tombado de lado (o
 * cadarço solto, a lingueta caída). `ry` leva a ponta do pé (+z local) para onde aponta; `rz` tomba.
 */
export const SNEAKERS_AT: readonly (LivingPose & { id: "direito" | "esquerdo" })[] = [
  { id: "direito", x: -1.86, y: 0, z: 2.28, ry: Math.PI + 0.35 },
  { id: "esquerdo", x: -1.7, y: 0.053, z: 2.14, ry: 0.42, rz: -Math.PI / 2 },
];

/** Retângulo de cada peça no chão (x0, x1, z0, z1), sem fio nem antena, para o teste das pegadas. */
export type LivingFootprint = { id: string; x0: number; x1: number; z0: number; z1: number };

/* ------------------------------------------------------------------ material de madeira compartilhado (sofá + mesinha) */

const woods = new WeakMap<object, THREE.MeshPhongMaterial>();

/**
 * A madeira do estar (os pés do sofá, a estrutura dele e a mesinha): UM material por kit, então o lote junta as peças
 * numa chamada de desenho só. Nogueira que amarelou (`living.textures.ts`), mais clara que a do Porão.
 */
export function livingWood(m: Maker): THREE.MeshPhongMaterial {
  const cached = woods.get(m.kit);
  if (cached) return cached;
  const mat = m.kit.phong({ map: m.tex("madeira-estar", drawLivingWood, 128), shininess: 30, specular: 0x1a120a });
  woods.set(m.kit, mat);
  return mat;
}

/** O tapete do estar: o do kit (render/kit/rug.ts) com a caixa, a lombada e a variante daqui; a grade fina só em volta da lombada. */
export function buildLivingRug(m: Maker, variant: RugVariantId = RUG_VARIANT): RugParts {
  return buildRug(m, { box: RUG_BOX, variant, pile: RUG_PILE, ridge: RUG_RIDGE, fine: 0.04, coarse: 0.2, fringeStep: 0.2 });
}
