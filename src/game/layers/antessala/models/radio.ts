import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { createAssembly } from "./assemble";
import { drawRadioAtlas, RADIO_CELLS } from "./radio.textures";

/**
 * Rádio de bolso (B12), em código: caixa de baquelite marrom com os cantos gastos, o painel da frente (escala de
 * frequências com a agulha parada, alto-falante em tecido furado, parafusos), duas rodinhas serrilhadas que saltam pela
 * lateral direita, a dobradiça e a antena telescópica de três gomos aberta para cima e para o lado. 10,5 × 6,6 × 3 cm, a
 * antena sobe ~17 cm. Uma chamada de desenho (um atlas), solto (`dynamic`: a B16 o pega, a B21 o faz chiar).
 *
 * Quadro local: origem no centro da base, deitado de costas (o painel olha para +y); o alto do aparelho (a escala e a
 * antena) fica para −z, de modo que quem se senta do lado +z o lê de frente.
 */
export const RADIO = {
  w: 0.105,
  h: 0.03,
  d: 0.066,
  wheel: { r: 0.011, len: 0.007, x: 0.05, y: 0.022, z: [-0.012, 0.012] as const },
  antenna: { len: 0.09, radii: [0.0032, 0.0026, 0.0019] as const, hinge: { x: -0.045, y: 0.032, z: -0.034 }, lean: 0.2, tilt: -0.87 },
} as const;

export type RadioParts = { root: THREE.Group; body: THREE.Mesh };

/** Direção da antena no quadro local (unitária): para cima, para trás (−z) e um pouco para a esquerda. */
export function antennaDirection(): [number, number, number] {
  const { lean, tilt } = RADIO.antenna;
  return [-Math.sin(lean), Math.cos(lean) * Math.cos(tilt), Math.cos(lean) * Math.sin(tilt)];
}

/** Ponta da antena (m, quadro local): a dobradiça mais as três gomos em fila. */
export function antennaTip(): [number, number, number] {
  const { hinge, len, radii } = RADIO.antenna;
  const d = antennaDirection();
  const total = len * radii.length;
  return [hinge.x + d[0] * total, hinge.y + d[1] * total, hinge.z + d[2] * total];
}

export function buildRadio(m: Maker): RadioParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "radio";
  root.userData.dynamic = true;
  const A = createAssembly(T);
  const { w, h, d, wheel, antenna } = RADIO;
  A.add(chamferBox(T, w, h, d, { chamfer: 0.005, seg: 1, uv: { mode: "face" } }), RADIO_CELLS.body, { y: h / 2 });
  // painel da frente: uma lâmina de 1,2 mm que assenta no topo (embute 0,2 mm, sem plano coincidente)
  A.add(chamferBox(T, w - 0.005, 0.0012, d - 0.004, { chamfer: 0, seg: 1, uv: { mode: "face" } }), RADIO_CELLS.face, { y: h + 0.0006 - 0.0002 });
  // rodinhas serrilhadas (oito lados) com o eixo ao longo de z, saltando pela lateral
  for (const z of wheel.z) A.add(new T.CylinderGeometry(wheel.r, wheel.r, wheel.len, 8, 1, false), RADIO_CELLS.metal, { x: wheel.x, y: wheel.y, z, rx: Math.PI / 2 });
  // dobradiça da antena: um cilindro curto com o eixo ao longo de x
  A.add(new T.CylinderGeometry(0.0052, 0.0052, 0.011, 8, 1, false), RADIO_CELLS.metal, { x: antenna.hinge.x, y: antenna.hinge.y, z: antenna.hinge.z, rz: Math.PI / 2 });
  // gomos telescópicos, cada um mais fino, em fila na direção da antena
  const dir = antennaDirection();
  antenna.radii.forEach((r, i) => {
    const mid = antenna.len * i + antenna.len / 2;
    A.add(new T.CylinderGeometry(r, r, antenna.len, 5, 1, true), RADIO_CELLS.metal, {
      x: antenna.hinge.x + dir[0] * mid,
      y: antenna.hinge.y + dir[1] * mid,
      z: antenna.hinge.z + dir[2] * mid,
      rx: antenna.tilt,
      rz: antenna.lean,
    });
  });
  // a bolinha da ponta
  const tip = antennaTip();
  A.add(new T.CylinderGeometry(0.0046, 0.0046, 0.004, 6, 1, false), RADIO_CELLS.metal, { x: tip[0], y: tip[1], z: tip[2], rx: antenna.tilt, rz: antenna.lean });

  const mat = kit.phong({ map: m.tex("radio-atlas", drawRadioAtlas, 128), shininess: 46, specular: 0x3a3226 });
  const body = m.mesh(m.own(A.build()), mat, root, 0, 0, 0, { name: "radio-corpo" });
  return { root, body };
}
