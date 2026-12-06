import type { Rgb, RoomLight, V3 } from "../../render/light/spec";
import { CORREDOR, LEITURA, QUARTOS, SACADA, SAGUAO } from "./plan";

/**
 * Luz da ala dos quartos para o assador (spec do Episódio 2 §9). Grupo A: a arandela que pisca perto do 12 (a única
 * acesa no corredor). Grupo B: o luar (as janelas do 9 e do 10, o vidro da piscina no saguão, o céu aberto da sacada).
 * Secundários: 0 o abajur de pé da sala de leitura, 1 o abajur do 12 (já aceso, como se esperasse), 2 a luz âmbar da
 * portaria que entra pela porta do saguão, 3 as luzes de cabeceira do 9, do 10 e do 11.
 */

const K2700: Rgb = [1.47, 0.91, 0.47];
const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
/** Radiância de uma esfera de raio `r` que dá irradiância `e` a `d` metros (E ≈ L·π·r²/d²). */
const bulb = (e: number, d: number, r: number) => (e * d * d) / (Math.PI * r * r);

/** A arandela acesa: parede sul do corredor, um passo antes do 12. */
export const SCONCE_LIT: V3 = [6.2, 1.95, CORREDOR.maxZ - 0.12];
/** Abajur de pé da sala de leitura (ao lado da poltrona, canto sudoeste). */
export const READING_LAMP: V3 = [LEITURA.minX + 0.9, 1.45, LEITURA.maxZ - 0.8];
/** Abajur do 12, no criado-mudo ao lado da cama (parede leste). */
export const LAMP_12: V3 = [QUARTOS["12"].maxX - 0.35, 0.82, QUARTOS["12"].minZ + 2.55];
/** Luzes de cabeceira dos quartos abertos. */
export const BEDSIDE: V3[] = [
  [QUARTOS["9"].minX + 1.85, 0.82, QUARTOS["9"].minZ + 0.35],
  [QUARTOS["10"].minX + 1.85, 0.82, QUARTOS["10"].minZ + 0.35],
  [QUARTOS["11"].minX + 1.85, 0.82, QUARTOS["11"].maxZ - 0.35],
];

const moonSky = (d: V3): Rgb => {
  const k = 0.5 + 0.9 * Math.max(0, d[1]);
  return [0.22 * k, 0.3 * k, 0.55 * k];
};

/** Janela de peitoril 0,9 m e 1,3 m de vão, centrada no quarto, na parede norte (o vale escuro). */
export const NORTH_WINDOW = { sill: 0.9, h: 1.3, w: 1.1 } as const;
const northPortal = (cx: number, z: number): [V3, V3, V3, V3] => {
  const { sill, h, w } = NORTH_WINDOW;
  const zz = z - 0.12;
  return [
    [cx + w / 2, sill, zz],
    [cx - w / 2, sill, zz],
    [cx - w / 2, sill + h, zz],
    [cx + w / 2, sill + h, zz],
  ];
};
/** O vidro da piscina: a parede oeste do saguão, do peitoril 0,5 m até 2,7 m. */
export const POOL_GLASS = { z0: -4.6, z1: -1.4, sill: 0.5, top: 2.7 } as const;
const poolPortal: [V3, V3, V3, V3] = [
  [SAGUAO.minX - 0.12, POOL_GLASS.sill, POOL_GLASS.z0],
  [SAGUAO.minX - 0.12, POOL_GLASS.sill, POOL_GLASS.z1],
  [SAGUAO.minX - 0.12, POOL_GLASS.top, POOL_GLASS.z1],
  [SAGUAO.minX - 0.12, POOL_GLASS.top, POOL_GLASS.z0],
];
const sy0 = 1.0;
const sy1 = 2.7;
const sacadaSky: [V3, V3, V3, V3][] = [
  [[SACADA.minX, sy0, SACADA.maxZ + 0.05], [SACADA.maxX, sy0, SACADA.maxZ + 0.05], [SACADA.maxX, sy1, SACADA.maxZ + 0.05], [SACADA.minX, sy1, SACADA.maxZ + 0.05]],
  [[SACADA.maxX + 0.05, sy0, SACADA.maxZ], [SACADA.maxX + 0.05, sy0, SACADA.minZ], [SACADA.maxX + 0.05, sy1, SACADA.minZ], [SACADA.maxX + 0.05, sy1, SACADA.maxZ]],
];
/** A porta do saguão para a portaria: a luz âmbar entra baixa pelo vão. */
const fromPortaria: [V3, V3, V3, V3] = [
  [0.6, 0.02, SAGUAO.maxZ + 0.02],
  [-0.6, 0.02, SAGUAO.maxZ + 0.02],
  [-0.6, 2.3, SAGUAO.maxZ + 0.02],
  [0.6, 2.3, SAGUAO.maxZ + 0.02],
];

export const ALA_LIGHT: RoomLight = {
  room: "ala",
  main: { A: "arandela", B: "luar" },
  secondary: ["leitura", "abajur-12", "portaria", "cabeceira"],
  secondaryColor: [[1, 0.8, 0.55], [1, 0.76, 0.5], [1, 0.62, 0.3], [1, 0.82, 0.6]],
  emitters: [
    { kind: "sphere", group: "A", center: SCONCE_LIT, radius: 0.04, radiance: scale(K2700, bulb(0.5, 1.2, 0.04)) },
    ...[QUARTOS["9"], QUARTOS["10"]].map((q) => ({ kind: "portal" as const, group: "B" as const, corners: northPortal((q.minX + q.maxX) / 2, q.minZ), sky: moonSky })),
    { kind: "portal", group: "B", corners: poolPortal, sky: moonSky },
    ...sacadaSky.map((corners) => ({ kind: "portal" as const, group: "B" as const, corners, sky: moonSky })),
    { kind: "sphere", group: 0, center: READING_LAMP, radius: 0.05, radiance: scale(K2700, bulb(0.8, 0.75, 0.05)) },
    { kind: "sphere", group: 1, center: LAMP_12, radius: 0.04, radiance: scale(K2700, bulb(0.7, 0.3, 0.04)) },
    { kind: "rect", group: 2, corners: fromPortaria, radiance: [0.9, 0.55, 0.25], twoSided: true },
    ...BEDSIDE.map((center) => ({ kind: "sphere" as const, group: 3 as const, center, radius: 0.035, radiance: scale(K2700, bulb(0.35, 0.3, 0.035)) })),
  ],
  ambient: [0.01, 0.011, 0.014],
};

export const ALA_LIGHT_URL = "/game/ala/sala.light.bin";
