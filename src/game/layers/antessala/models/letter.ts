import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { drawLetterFold, LETTER } from "./letter.textures";
import { bentSheet } from "./sheet";

/**
 * Carta de boas-vindas dobrada em três (B10): um envelope de papel, não uma caixa: a folha tem a espessura de três
 * camadas, a barriga levemente arqueada de quem foi dobrada e esquecida, a dobra de um lado e as camadas soltas do
 * outro. 21 × 9,9 cm, ~1,3 mm no meio. Uma chamada de desenho.
 *
 * Quadro local: origem no centro da carta, a base a 1 mm acima de y = 0 (a folga que evita a coplanaridade com o tampo e
 * deixa a sombra encostar sem acne), a dobra em +z, as camadas soltas em −z. O grupo é `dynamic`; o celular
 * (B15/B16) pousa por cima e a B16 liga o `hiddenBy`.
 */
export type LetterParts = { root: THREE.Group; paper: THREE.Mesh };

export function buildLetter(m: Maker): LetterParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "carta";
  root.userData.dynamic = true;
  const { w, d, t, lift } = LETTER;
  const half = d / 2;
  // arqueada: as pontas encostam no tampo (1 mm), o meio sobe 1,1 mm
  const y = (k: number) => lift + t / 2 + 0.0011 * (1 - (k / half) ** 2);
  const profile: [number, number][] = [-half, -half * 0.5, 0, half * 0.5, half].map((z) => [z, y(z)]);
  const geo = bentSheet(T, { profile, width: w, thickness: t, along: "z", plain: [0.5, 0.5] });
  const mat = kit.phong({ map: m.tex("carta", drawLetterFold, 128), shininess: 6, specular: 0x14120e });
  const paper = m.mesh(m.own(geo), mat, root, 0, 0, 0, { name: "carta-papel" });
  return { root, paper };
}
