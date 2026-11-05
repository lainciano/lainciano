import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { createAssembly } from "./assemble";
import { drawPlaque, PLAQUE_PLAIN } from "./plaque.textures";
import { PLAQUE } from "./walls";

/**
 * Placa "lainciano · camada 01" (B11), em código: uma chapa de latão escovado de 40 × 12,5 cm e 6 mm com o chanfro
 * gasto, a frase gravada em serifa entre dois filetes (textura própria, ver `plaque.textures.ts`) e quatro parafusos de
 * cabeça baixa (cones de 6 faces) nos furos dos cantos. Uma chamada de desenho, estática (vai para o lote).
 * A mecânica "vira gravura quando você para diante dela" é da B16/B22; aqui só a peça.
 *
 * Quadro local: origem no CENTRO da chapa, o fundo em z = 0, +z para a sala, +x à direita, +y para cima.
 */

export type PlaqueParts = { root: THREE.Group; plate: THREE.Mesh };

export function buildPlaque(m: Maker): PlaqueParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "placa";
  const A = createAssembly(T);
  const full = { u0: 0, u1: 1, v0: 0, v1: 1 };
  A.add(chamferBox(T, PLAQUE.w, PLAQUE.h, PLAQUE.t, { chamfer: 0.0015, seg: 1, uv: { mode: "face" } }), full, { z: PLAQUE.t / 2 });
  // parafusos: leem o trecho liso da chapa
  const plain = { u0: PLAQUE_PLAIN.u0, u1: PLAQUE_PLAIN.u1, v0: PLAQUE_PLAIN.v0, v1: PLAQUE_PLAIN.v1 };
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cone = new T.ConeGeometry(0.0046, 0.003, 6, 1, true);
      cone.rotateX(Math.PI / 2);
      A.add(cone, plain, { x: sx * 0.18, y: sy * 0.045, z: PLAQUE.t + 0.0015 });
    }
  }
  const mat = kit.phong({ map: m.tex("placa", drawPlaque, 256), shininess: 52, specular: 0x4a3c1c });
  const plate = m.mesh(m.own(A.build()), mat, root, 0, 0, 0, { name: "placa-chapa", cast: false });
  return { root, plate };
}
