import type * as THREE from "three";
import { buildVitrine, type Maker, type VitrineParts } from "../../../render/kit";
import { createAssembly, type Cell } from "./assemble";
import { chamferBox } from "../../../render/shapes";
import { CABINET_CELLS, drawCabinetAtlas } from "./vitrine.textures";
import { VITRINE_SIZE } from "./fixtures";

/**
 * A vitrine antiga de remédios do prédio (B13), da Antessala: o armário do kit (`render/kit/vitrine.ts`, esmalte que amarelou, duas
 * portas de vidro sujo) com frascos de farmácia nas prateleiras e, no meio da prateleira do olho, a relíquia do Limiar exposta
 * (uma pedra de rio com a lua crescente riscada, num pedestal de feltro vinho, inclinada para quem olha).
 * 84 × 182 × 39 cm. Três chamadas de desenho: a caixa, o conteúdo e o vidro.
 *
 * Quadro local (o do kit): origem no centro da pegada; +y para cima; a frente (o vidro) = +z. Estática (vai para o lote).
 */
export type AntessalaVitrineParts = VitrineParts & { contents: THREE.Mesh; relic: { x: number; y: number; z: number } };

/** Frasco: perfil de revolução de 5 lados (corpo, ombro, gargalo, boca). */
function bottle(T: typeof THREE, r: number, h: number, neck: number, neckH: number): THREE.BufferGeometry {
  const body = h - neckH;
  return new T.LatheGeometry(
    [
      new T.Vector2(r, 0),
      new T.Vector2(r, body),
      new T.Vector2(neck, body + 0.03),
      new T.Vector2(neck, h),
    ],
    5,
  );
}

export function buildAntessalaVitrine(m: Maker): AntessalaVitrineParts {
  const { T, kit } = m;
  // o kit põe o grupo num pai; aqui o pai é um suporte solto, e o `root` sai dele sem pai (a cena o põe onde quer)
  const parts = buildVitrine(m, new T.Group(), { ...VITRINE_SIZE, shelves: 3, doors: 2, base: 0.62, variant: "esmalte", seed: 5301 });
  parts.root.removeFromParent();
  const A = createAssembly(T);
  const C = CABINET_CELLS;
  const cell = (c: keyof typeof C): Cell => C[c];
  const { shelfTops: S } = parts.interior;
  const zFront = 0.055; // as fileiras da frente (o vão tem ~34 cm de fundo)
  const put = (kind: "amber" | "cobalt" | "green", x: number, shelf: number, z: number, r: number, h: number, neck = 0.011) =>
    A.add(bottle(T, r, h, neck, h * 0.3), cell(kind), { x, y: S[shelf], z });
  // prateleira de baixo: três frascos grandes de xarope (âmbar) e um verde, de pé, em fila
  put("amber", -0.27, 0, zFront, 0.036, 0.2);
  put("amber", -0.17, 0, zFront - 0.02, 0.034, 0.18);
  put("green", 0.22, 0, zFront, 0.03, 0.17);
  // a seguinte: cobalto, mais baixos, e uma caixa de papelão deitada
  put("cobalt", -0.28, 1, zFront, 0.028, 0.13);
  put("cobalt", 0.27, 1, zFront - 0.01, 0.026, 0.12, 0.009);
  A.add(chamferBox(T, 0.13, 0.07, 0.09, { chamfer: 0, seg: 1, uv: { mode: "face" } }), cell("box"), { x: 0.14, y: S[1] + 0.035, z: 0.0, ry: 0.2 });
  // a do olho: a relíquia no meio, entre um frasco de cada lado
  put("amber", -0.3, 2, zFront - 0.02, 0.024, 0.11, 0.008);
  put("green", 0.3, 2, zFront - 0.02, 0.024, 0.11, 0.008);
  // pedestal de feltro (um bloco baixo) e a pedra, de pé, inclinada para trás
  A.add(chamferBox(T, 0.12, 0.05, 0.08, { chamfer: 0, seg: 1, uv: { mode: "face" } }), cell("felt"), { x: 0, y: S[2] + 0.025, z: 0.03 });
  const stone = new T.CylinderGeometry(0.046, 0.05, 0.02, 8, 1, false);
  stone.rotateX(Math.PI / 2 - 0.34);
  A.add(stone, cell("stone"), { x: 0, y: S[2] + 0.05 + 0.047, z: 0.035 });
  // a de cima: uma lata e duas caixas empilhadas
  A.add(new T.CylinderGeometry(0.04, 0.04, 0.09, 8, 1, false), cell("tin"), { x: -0.2, y: S[3] + 0.045, z: 0.02 });
  A.add(chamferBox(T, 0.15, 0.06, 0.1, { chamfer: 0, seg: 1, uv: { mode: "face" } }), cell("box"), { x: 0.16, y: S[3] + 0.03, z: 0.02, ry: -0.15 });
  const mat = kit.phong({ map: m.tex("vitrine-conteudo", drawCabinetAtlas, 256), shininess: 40, specular: 0x302c24 });
  const contents = m.mesh(m.own(A.build()), mat, parts.root, 0, 0, 0, { name: "vitrine-conteudo" });
  return { ...parts, contents, relic: { x: 0, y: S[2] + 0.097, z: 0.035 } };
}
