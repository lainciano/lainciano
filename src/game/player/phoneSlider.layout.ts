import type { PhoneKey } from "./phone";

/**
 * Medidas do slider do dono (B15, tiradas das fotos): duas lâminas de 47 × 96 mm que deslizam 32 mm, 14,4 mm de
 * espessura juntas. Só números: o modelo (`phoneSlider.ts`) e a pintura (`phoneSlider.textures.ts`) leem daqui.
 *
 * Eixos no `root` (os mesmos do flip): x largura, y comprimento (para cima), z espessura (teclado para +z). O `root`
 * fica no centro da lâmina de baixo; a de cima anda em +y ao abrir.
 */
export const SLIDER = {
  w: 0.047,
  h: 0.096,
  radius: 0.0095,
  /** Curso da lâmina (a de cima sobe tanto). */
  travel: 0.032,
  /** Lâmina de cima: z do centro; a face da frente fica em z + t/2. */
  upper: { t: 0.0065, bevel: 0.0011, z: 0.00395 },
  /** Casco da lâmina de baixo (a tampa de trás completa a espessura). */
  lower: { t: 0.0063, bevel: 0.0011, z: -0.0029 },
  /** Tampa de trás solta: escapa da trava de cima (sobe e descola 1 mm na ponta). */
  cover: { w: 0.0444, h: 0.0912, t: 0.0012, radius: 0.0082, tilt: 0.011, slip: 0.0011 },
  /** Mesmas proporções da tela do flip: o LCD de DOM não muda de layout. */
  screen: { w: 0.031, h: 0.039, y: 0.0115 },
  /** Curso da tecla ao afundar. */
  keyTravel: 0.0009,
  /** Altura do tampo das teclas acima da face. */
  keyTop: 0.0011,
  /** Espessura da peça de tecla (metade dela fica enterrada). */
  keyThick: 0.0015,
} as const;

export const UPPER_FRONT = SLIDER.upper.z + SLIDER.upper.t / 2;
export const LOWER_FRONT = SLIDER.lower.z + SLIDER.lower.t / 2;
export const LOWER_BACK = SLIDER.lower.z - SLIDER.lower.t / 2;

/** D-pad redondo, no espaço da lâmina de cima: anel cromado, quatro braços e o botão do meio com o "W". */
export const DPAD = { x: 0, y: -0.03, r0: 0.0052, r1: 0.0088, collar: 0.01, center: 0.0048, half: 0.62 } as const;
/** Onde o polegar encosta para empurrar e puxar a lâmina (no espaço dela): o canto de baixo, à esquerda do D-pad. */
export const THUMB_SPOT = { x: -0.0115, y: -0.0375 } as const;

export type TopKey = { key: PhoneKey; x: number; y: number } & ({ shape: "arc"; a: number } | { shape: "disc" } | { shape: "wing" });
export const WING = { w: 0.0078, h: 0.0048, r: 0.0022 } as const;
const WING_X = 0.0178;
const WING_DY = 0.0058;

/** Teclas da lâmina de cima (sobem com ela). */
export const TOP_KEYS: readonly TopKey[] = [
  { key: "right", x: DPAD.x, y: DPAD.y, shape: "arc", a: 0 },
  { key: "up", x: DPAD.x, y: DPAD.y, shape: "arc", a: Math.PI / 2 },
  { key: "left", x: DPAD.x, y: DPAD.y, shape: "arc", a: Math.PI },
  { key: "down", x: DPAD.x, y: DPAD.y, shape: "arc", a: -Math.PI / 2 },
  { key: "ok", x: DPAD.x, y: DPAD.y, shape: "disc" },
  { key: "softL", x: -WING_X, y: DPAD.y + WING_DY, shape: "wing" },
  { key: "softR", x: WING_X, y: DPAD.y + WING_DY, shape: "wing" },
  { key: "call", x: -WING_X, y: DPAD.y - WING_DY, shape: "wing" },
  { key: "end", x: WING_X, y: DPAD.y - WING_DY, shape: "wing" },
];

/** Teclado numérico (lâmina de baixo): 3 colunas, 4 linhas, no espaço do `root`. */
export const NUM = { w: 0.013, h: 0.005, r: 0.0012, xs: [-0.0142, 0, 0.0142], ys: [-0.024, -0.0298, -0.0356, -0.0414] } as const;
export const NUM_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"] as const satisfies readonly PhoneKey[];
export const LETTERS: Record<string, string> = { "2": "abc", "3": "def", "4": "ghi", "5": "jkl", "6": "mno", "7": "pqrs", "8": "tuv", "9": "wxyz", "0": "-", "*": "+", "#": "a/A", "1": "oo" };

/* ------------------------------------------------ atlas (uv) */

/** Faixa do aro nas duas texturas. */
export const SIDE_U = [0.97, 1] as const;
/** Lâmina de cima: frente inteira, verso (placa de metal) e a célula do D-pad em resolução maior. */
export const BLADE = {
  front: { u: [0, 0.5], v: [0, 1] },
  back: { u: [0.5, 0.97], v: [0.375, 1] },
  dpad: { u: [0.5, 0.875], v: [0, 0.375] },
  /** Raio do D-pad que a célula cobre (a sobra nos cantos é o escuro das laterais das teclas). */
  dpadR: 0.0105,
} as const;
/** Lâmina de baixo: frente em baixa (só aparece até as teclas surgirem), tampos do teclado e a tampa de trás deitada. */
export const BASE = {
  front: { u: [0, 0.5], v: [0.5, 1] },
  caps: { u: [0.5, 0.97], v: [0.5, 1] },
  cover: { u: [0, 0.97], v: [0, 0.5] },
} as const;
