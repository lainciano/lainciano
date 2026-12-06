import type { FogSpec } from "../../render/fog";
import { COUNTER, LAMP, WINDOW } from "../antessala/places";

/**
 * A névoa da portaria (M1, prova B §1.7; `antessala-hd/post.js`): o cone da lâmpada âmbar sobre o balcão (grupo A, com
 * a sombra do balcão) e o luar que entra pela janela oeste cortado pela grade (grupo B). A lanterna é somada pelo quadro.
 */
export const HOTEL_FOG: FogSpec = {
  cones: [
    {
      at: [LAMP.x, LAMP.bulbY, LAMP.z],
      dir: [0, -1, 0],
      outer: 0.95,
      inner: 0.5,
      color: [1, 0.62, 0.3],
      // o peso do grupo A agora é só o rebatimento (M3, `lights.ts` BOUNCE.A = 0,45): a névoa compensa
      power: 3.6,
      group: "A",
      block: { min: [COUNTER.x0, 0, COUNTER.z0], max: [COUNTER.x1, COUNTER.top, COUNTER.z1] },
    },
  ],
  beams: [
    {
      dir: [0.78, -0.42, 0.16],
      plane: { axis: "x", at: WINDOW.wallX + 0.02 },
      rect: [WINDOW.sill, WINDOW.top, WINDOW.z0, WINDOW.z1],
      bars: { spacing: 0.137, width: 0.12 },
      color: [0.42, 0.5, 0.62],
      power: 1.2,
      group: "B",
    },
  ],
  dust: 1,
  // a névoa só aparece onde há luz (o resto da sala fica limpo, como na referência e no porto do tufão)
  ambient: [0.0009, 0.001, 0.0012],
  reach: 5.5,
};

/** De onde se captura o reflexo da portaria: o meio da sala, na altura do olho. */
export const HOTEL_ENV_AT = [0.1, 1.5, 0.2] as const;
