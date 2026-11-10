import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { drawRelicFace, drawRelicMetal } from "./relic.textures";

/**
 * Relíquia memento mori (B18), em código: um medalhão de bronze escurecido (6,4 cm de diâmetro, 8 mm de espessura, borda
 * chanfrada) com o sigilo gravado na face e uma argola de pendurar. Fica de pé no compartimento do relógio, encostado no
 * fundo. `setClean(false)` troca a face pela trincada (a saída forçada). Duas chamadas de desenho (disco e argola).
 * Quadro local: origem no centro do disco, frente para +z.
 */

export const RELIC = { r: 0.032, t: 0.008, loop: 0.0085 } as const;

export type RelicParts = { root: THREE.Group; disc: THREE.Mesh; setClean(clean: boolean): void };

export function buildRelic(m: Maker): RelicParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "reliquia";
  const metal = kit.phong({ map: m.tex("reliquia-metal", drawRelicMetal, 64), shininess: 55, specular: 0x4a3a20 });
  const clean = kit.phong({ map: m.tex("reliquia-face", drawRelicFace(false), 128), shininess: 55, specular: 0x4a3a20 });
  const cracked = kit.phong({ map: m.tex("reliquia-trincada", drawRelicFace(true), 128), shininess: 55, specular: 0x4a3a20 });
  // disco: lado, tampa da frente (a face), tampa de trás; deitado no eixo y, girado para a frente olhar +z
  const geo = new T.CylinderGeometry(RELIC.r, RELIC.r * 0.97, RELIC.t, 20, 1, false);
  geo.rotateX(Math.PI / 2);
  const disc = m.mesh(geo, [metal, clean, metal], root, 0, 0, 0, { name: "reliquia-disco", cast: false });
  const loop = new T.TorusGeometry(RELIC.loop, 0.0022, 5, 10);
  m.mesh(loop, metal, root, 0, RELIC.r + RELIC.loop * 0.8, 0, { name: "reliquia-argola", cast: false });
  return {
    root,
    disc,
    setClean(isClean) {
      (disc.material as THREE.Material[])[1] = isClean ? clean : cracked;
    },
  };
}
