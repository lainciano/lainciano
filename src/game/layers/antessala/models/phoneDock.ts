import type { KitLit } from "../../../render/materials";
import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { atlasCell, createAssembly, type Cell } from "./assemble";
import { PHONE_DOCK, SOCKET_AT, TOP } from "./onCounter";
import { DOCK_ATLAS, DOCK_CELL, drawDockAtlas, drawDockGlow } from "./phoneDock.textures";

/**
 * Base do celular e o fio (B10): um carregador de mesa de plástico amarelado (base, encosto inclinado onde o aparelho
 * se apoia, lábio e guias laterais, os contatos de metal e o LED âmbar de "carregando"), o fio de borracha que sai pela
 * traseira, atravessa o tampo, passa o aro, desce pela quina do balcão, corre pelo chão e sobe a parede leste até o
 * plugue de uma tomada (placa e plugue). Tudo estático e numa malha só (o lote da cena a junta): o aparelho (B15) pousa
 * em `PHONE_SEAT` e a B16 liga o "pegar".
 *
 * Quadro local: origem no centro da base do carregador, +y para cima, FRENTE (onde o aparelho encosta) = +z. O grupo é
 * posto em `PHONE_DOCK` (mundo) com a rotação que leva a frente para o oeste; o fio é calculado em mundo e trazido
 * para o quadro local, então a peça inteira se move junto.
 */

/** Pontos do fio em mundo: da traseira do carregador, pelo tampo e o aro, descendo até o chão e subindo até a tomada. */
function cablePath(): [number, number, number][] {
  const T = TOP;
  return [
    [1.112, T + 0.016, 0.07],
    [1.135, T + 0.0075, 0.078],
    [1.17, T + 0.0022, 0.092],
    [1.3, T + 0.002, 0.108],
    [1.45, T + 0.002, 0.082],
    [1.6, T + 0.002, 0.088],
    [1.681, T + 0.0052, 0.089],
    [1.699, T - 0.004, 0.09],
    [1.699, T - 0.05, 0.09],
    [1.699, 0.3, 0.092],
    [1.7, 0.03, 0.094],
    [1.725, 0.0045, 0.1],
    [1.85, 0.002, 0.04],
    [2.02, 0.002, -0.03],
    [2.16, 0.0025, -0.06],
    [2.226, 0.05, -0.06],
    [2.236, 0.18, -0.06],
    [2.236, SOCKET_AT.y - 0.017, -0.06],
  ];
}

export type PhoneDockOptions = {
  /** `full`: o fio inteiro, até a tomada na parede; `stub`: só o trecho sobre o tampo (o laboratório mostra a peça de perto). */
  cable?: "full" | "stub";
};

export type PhoneDockParts = {
  root: THREE.Group;
  mesh: THREE.Mesh;
  /** A emissão do LED (o material que está de fato na malha). */
  glow: KitLit;
};

export function buildPhoneDock(m: Maker, o: PhoneDockOptions = {}): PhoneDockParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "base-do-celular";
  const cell = (i: number): Cell => atlasCell(DOCK_ATLAS.cols, DOCK_ATLAS.rows, i, 0.006);
  const A = createAssembly(T);
  const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, chamfer = 0, rot: { rx?: number; ry?: number; rz?: number } = {}) =>
    A.add(chamferBox(T, w, h, d, { chamfer, seg: 1, uv: { mode: "face" } }), cell(c), { x, y, z, ...rot });

  // carregador: base, encosto alto atrás, lábio na frente, duas guias, o conector e o LED
  box(0.064, 0.014, 0.09, DOCK_CELL.plastic, 0, 0.007, 0, 0.003);
  box(0.056, 0.04, 0.03, DOCK_CELL.plastic, 0, 0.034, -0.03, 0.003, { rx: -0.1 });
  box(0.05, 0.007, 0.008, DOCK_CELL.plastic, 0, 0.0175, 0.026, 0.0012);
  for (const s of [-1, 1]) box(0.004, 0.018, 0.052, DOCK_CELL.plastic, s * 0.028, 0.023, 0.002, 0);
  box(0.016, 0.005, 0.009, DOCK_CELL.metal, 0, 0.0165, 0.012, 0);
  box(0.004, 0.0016, 0.004, DOCK_CELL.led, 0.022, 0.0147, 0.037, 0);
  // bucha do fio na traseira
  A.add(new T.CylinderGeometry(0.0042, 0.0046, 0.014, 6, 1, true), cell(DOCK_CELL.rubber), { x: 0, y: 0.012, z: -0.052, rx: Math.PI / 2 });

  // fio: tubo de 4 faces por uma curva suave (centrípeta, sem laços)
  const dock = new T.Vector3(PHONE_DOCK.x, PHONE_DOCK.y, PHONE_DOCK.z);
  const back = new T.Euler(0, -PHONE_DOCK.ry, 0);
  const full = o.cable !== "stub";
  const path = cablePath().filter((_, i) => full || i <= 4);
  const local = path.map(([x, y, z]) => new T.Vector3(x, y, z).sub(dock).applyEuler(back));
  const curve = new T.CatmullRomCurve3(local, false, "centripetal");
  A.add(new T.TubeGeometry(curve, full ? 36 : 12, 0.0017, 4, false), cell(DOCK_CELL.rubber));

  if (full) {
    // tomada: placa fina na parede leste, dois furos escuros em relevo e o plugue com o fio entrando por baixo
    const place = (x: number, y: number, z: number) => new T.Vector3(x, y, z).sub(dock).applyEuler(back);
    const wall = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, chamfer = 0) => {
      const p = place(x, y, z);
      A.add(chamferBox(T, d, h, w, { chamfer, seg: 1, uv: { mode: "face" } }), cell(c), { x: p.x, y: p.y, z: p.z, ry: -PHONE_DOCK.ry });
    };
    wall(0.08, 0.08, 0.008, DOCK_CELL.plastic, SOCKET_AT.x - 0.0045, SOCKET_AT.y, SOCKET_AT.z, 0.0015);
    for (const dz of [-0.012, 0.012]) wall(0.006, 0.014, 0.0012, DOCK_CELL.rubber, SOCKET_AT.x - 0.0086, SOCKET_AT.y + 0.018, SOCKET_AT.z + dz);
    wall(0.034, 0.04, 0.02, DOCK_CELL.rubber, SOCKET_AT.x - 0.018, SOCKET_AT.y, SOCKET_AT.z, 0.003);
  }

  const mat = kit.phong({
    map: m.tex("base-celular", drawDockAtlas, 128),
    shininess: 20,
    specular: 0x2a2822,
    emissive: 0xffffff,
    emissiveMap: m.tex("base-celular-brilho", drawDockGlow, 128),
    emissiveIntensity: 0.9,
  });
  const mesh = m.mesh(m.own(A.build()), mat, root, 0, 0, 0, { name: "base-celular-malha" });
  return { root, mesh, glow: mat };
}
