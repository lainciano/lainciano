import type * as THREE from "three";
import type { HdKit } from "../../../render/hdKit";
import type { Maker } from "../../../render/kit";
import type { Draw } from "../../../render/paint";

/**
 * O maço com o último cigarro (spec do episódio §7, D10): mole, amassado, a tampa aberta, um cigarro só. Mora no bolso
 * do casaco do cabideiro e só aparece na mão de quem o tira (T5). O cigarro é peça própria: é ele que se acende.
 */

const drawPack: Draw = (g, w, h) => {
  g.fillStyle = "#e8e2d4";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#8a1a16";
  g.fillRect(0, 0, w, h * 0.3);
  g.fillStyle = "#e8e2d4";
  g.font = `bold ${h * 0.12}px Georgia, serif`;
  g.textAlign = "center";
  g.fillText("SERRANO", w / 2, h * 0.2);
  g.fillStyle = "#2a2622";
  g.font = `${h * 0.05}px Arial, sans-serif`;
  g.fillText("O MINISTÉRIO DA SAÚDE ADVERTE", w / 2, h * 0.86);
  // vincos do amassado
  g.strokeStyle = "rgba(60,50,40,0.35)";
  g.lineWidth = w * 0.01;
  g.beginPath();
  g.moveTo(w * 0.1, h * 0.55);
  g.lineTo(w * 0.55, h * 0.48);
  g.lineTo(w * 0.92, h * 0.62);
  g.stroke();
};

export type PackParts = { root: THREE.Group; cigarette: THREE.Group };

export function buildPack(m: Maker, kit: HdKit): PackParts {
  const { T } = m;
  const root = new T.Group();
  root.name = "maco";
  const paper = kit.surface("hotel:maco", { roughness: 0.75, baked: false });
  paper.map = kit.paint("hotel:maco", drawPack, 256, "color");
  const body = m.box(0.055, 0.075, 0.022, paper, root, 0, 0.0375, 0, { chamfer: 0.002 });
  body.rotation.z = 0.04;
  body.scale.set(1, 1, 0.85);
  const lid = m.box(0.055, 0.02, 0.022, paper, root, 0, 0.085, -0.012, { chamfer: 0.002 });
  lid.rotation.x = -1.1;
  const cigarette = new T.Group();
  cigarette.name = "cigarro";
  m.mesh(new T.CylinderGeometry(0.0038, 0.0038, 0.058, 10), kit.surface("hotel:cigarro-papel", { color: 0xf2efe6, roughness: 0.8, baked: false }), cigarette, 0, 0.029, 0, {});
  m.mesh(new T.CylinderGeometry(0.0039, 0.0039, 0.022, 10), kit.surface("hotel:cigarro-filtro", { color: 0xc79a5a, roughness: 0.85, baked: false }), cigarette, 0, 0.069, 0, {});
  cigarette.position.set(0.012, 0.04, 0);
  cigarette.rotation.z = -0.08;
  root.add(cigarette);
  root.visible = false;
  return { root, cigarette };
}
