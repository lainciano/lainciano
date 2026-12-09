import type { WetFloorSpec } from "../../render/wetFloor";
import { ROOM } from "../antessala/places";

/**
 * O piso molhado da portaria (F1, prova B; os números da `antessala-hd/textures2.js` `floorMask`, mesma planta): o
 * caminho de quem entra pela porta sul até o balcão e até a porta norte, o desvio até o relógio, e a goteira da janela
 * oeste que escorre para dentro da sala (mais uma pinga perto do canto nordeste).
 */
export const HOTEL_FLOOR: WetFloorSpec = {
  rect: { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ },
  walks: [
    { from: [0.05, 2.45], to: [0.25, 0.4], width: 0.34, strength: 0.07 },
    { from: [0.25, 0.4], to: [0.2, -2.4], width: 0.28, strength: 0.07 },
    { from: [0.3, -0.4], to: [0.55, -0.5], width: 0.3, strength: 0.12 },
    { from: [0.1, 1.1], to: [-1.1, 1.3], width: 0.22, strength: 0.05 },
  ],
  puddles: [
    { x: -1.72, z: -0.82, rx: 0.6, ry: 0.44, a: 1 },
    { x: -1.45, z: -0.62, rx: 0.34, ry: 0.22, a: 1 },
    { x: -1.95, z: -1.05, rx: 0.34, ry: 0.46, a: 0.9 },
    { x: -1.2, z: -0.42, rx: 0.15, ry: 0.09, a: 0.85 },
    { x: -1.05, z: -0.3, rx: 0.07, ry: 0.05, a: 0.9 },
    { x: 1.6, z: -2.1, rx: 0.26, ry: 0.16, a: 0.5 },
  ],
  seed: 404,
  // a volta do balcão (`textures2.js` `floorGrime`)
  grime: [
    { from: [0.64, -1.65], to: [0.64, 0.25], n: 60, w: 18, k: 0.5 },
    { from: [0.67, 0.28], to: [1.7, 0.28], n: 40, w: 18, k: 0.5 },
    { from: [1.95, -1.6], to: [1.95, -1.6], n: 36, w: 90, k: 0.55 },
  ],
};
