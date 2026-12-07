import type { Rgb, RoomLight, V3 } from "../../render/light/spec";
import { COPA, COPA_COUNTER, COPA_STOVE, VARANDA } from "./annex";
import { COUNTER, HEATER_GLOW, LAMP, ROOM, WINDOW } from "./places";

/**
 * Luz da portaria (a Antessala) na alta fidelidade, para o assador: a lâmpada âmbar pendente sobre o balcão (grupo A),
 * o luar pela janela oeste como portal (grupo B, o frio contra o quente) e a resistência do aquecedor (secundário 0).
 * A troca luar → chuva e os outros secundários (monitor, fluorescente) entram com as peças do hotel.
 */

const K2700: Rgb = [1.47, 0.91, 0.47];
const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const BULB_R = 0.035;
/** Irradiância ≈ 1,2 no tampo do balcão (E ≈ L·π·r²/d²). */
const BULB_L = (1.2 * (LAMP.bulbY - COUNTER.top) ** 2) / (Math.PI * BULB_R * BULB_R);

/** A abertura da janela, um palmo para fora da parede (a grade e o batente fazem sombra). */
const wx = WINDOW.wallX - 0.12;
const windowPortal: [V3, V3, V3, V3] = [
  [wx, WINDOW.sill, WINDOW.z0],
  [wx, WINDOW.sill, WINDOW.z1],
  [wx, WINDOW.top, WINDOW.z1],
  [wx, WINDOW.top, WINDOW.z0],
];
/** Céu de luar: frio, mais claro para cima. */
const moonSky = (d: V3): Rgb => {
  const k = 0.5 + 0.9 * Math.max(0, d[1]);
  return [0.26 * k, 0.34 * k, 0.6 * k];
};

const g = HEATER_GLOW;
const heater: [V3, V3, V3, V3] = [
  [g.x - 0.18, g.y - 0.04, g.z],
  [g.x + 0.18, g.y - 0.04, g.z],
  [g.x + 0.18, g.y + 0.04, g.z],
  [g.x - 0.18, g.y + 0.04, g.z],
];

/** Lâmpada nua no teto da copa (mais fria que a âmbar: 2900 K), irradiância ≈ 0,7 na bancada. */
const COPA_BULB: V3 = [(COPA.minX + COPA.maxX) / 2, COPA.h - 0.3, (COPA.minZ + COPA.maxZ) / 2];
const COPA_L = (0.7 * (COPA_BULB[1] - COPA_COUNTER.top) ** 2) / (Math.PI * 0.03 * 0.03);
/** A boca do fogão da copa: chama azul sob a chaleira (o peso do grupo fica em 0 até acender o café). */
const FLAME: V3 = [COPA_STOVE.burner.x, COPA_STOVE.top + 0.035, COPA_STOVE.burner.z];

/** A varanda é aberta: o céu de luar entra pela frente e pelos lados, acima do guarda-corpo. */
const vy0 = 0.95;
const vy1 = VARANDA.h - 0.02;
const porchSky: [V3, V3, V3, V3][] = [
  [[VARANDA.minX, vy0, VARANDA.maxZ + 0.05], [VARANDA.maxX, vy0, VARANDA.maxZ + 0.05], [VARANDA.maxX, vy1, VARANDA.maxZ + 0.05], [VARANDA.minX, vy1, VARANDA.maxZ + 0.05]],
  [[VARANDA.minX - 0.05, vy0, VARANDA.minZ], [VARANDA.minX - 0.05, vy0, VARANDA.maxZ], [VARANDA.minX - 0.05, vy1, VARANDA.maxZ], [VARANDA.minX - 0.05, vy1, VARANDA.minZ]],
  [[VARANDA.maxX + 0.05, vy0, VARANDA.maxZ], [VARANDA.maxX + 0.05, vy0, VARANDA.minZ], [VARANDA.maxX + 0.05, vy1, VARANDA.minZ], [VARANDA.maxX + 0.05, vy1, VARANDA.maxZ]],
];

export const ANTESSALA_LIGHT: RoomLight = {
  room: "sala",
  main: { A: "lampada", B: "janela" },
  secondary: ["aquecedor", "copa", "fogareiro", null],
  secondaryColor: [[1, 0.32, 0.12], [1, 0.78, 0.52], [0.35, 0.5, 1], [1, 1, 1]],
  emitters: [
    { kind: "sphere", group: "A", center: [LAMP.x, LAMP.bulbY, LAMP.z], radius: BULB_R, radiance: scale(K2700, BULB_L) },
    { kind: "portal", group: "B", corners: windowPortal, sky: moonSky },
    { kind: "rect", group: 0, corners: heater, radiance: [6, 1.9, 0.7], twoSided: true },
    { kind: "sphere", group: 1, center: COPA_BULB, radius: 0.03, radiance: [COPA_L, COPA_L * 0.78, COPA_L * 0.52] },
    { kind: "sphere", group: 2, center: FLAME, radius: 0.035, radiance: [8, 12, 24] },
    ...porchSky.map((corners) => ({ kind: "portal" as const, group: "B" as const, corners, sky: moonSky })),
  ],
  ambient: [0.012, 0.013, 0.016],
};

export const ANTESSALA_LIGHT_URL = "/game/antessala/sala.light.bin";
/** Altura da sala, para quem monta a foto. */
export const ROOM_HEIGHT = ROOM.h;
