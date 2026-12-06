/**
 * Rótulos de UI que só o jogo usa: moram no chunk lazy do jogo (fora do `copy.ts` e do JS inicial do site).
 * Minúsculas, como o resto da interface do jogo.
 */
export const STRINGS = {
  /** Sentado: o aviso sob a mira (E) e o botão do toque (controles R9). */
  standUp: "levantar",
  /** Celular, na sensibilidade: os botões de um degrau para trás e para a frente (controles R6). */
  less: "diminuir",
  more: "aumentar",
  /** Celular em pé: o convite, uma vez, sem bloquear (controles R5, decisão 4). */
  rotatePhone: "gire o celular para ver mais",
  /** Região viva do leitor de tela (controles R22): o alvo que chega por Q/E ou "lugares", e o que se pega, abre e fecha. */
  target: "alvo",
  hold: "segure",
  /** Rodapé do celular na predefinição "setas, uma mão". */
  arrowKeys: "setas",
  tap: "toque",
  keepFinger: "mantenha o dedo",
  to: "para",
  stored: "guardado",
  opened: "aberto",
  closed: "fechado",
  panelPlaces: "lugares",
  panelPhone: "pausa",
  guestName: "nome",
  guestFace: "retrato",
  guestSign: "assinar",
  guestSigned: "assinado",
  guestErase: "apagar o retrato",
  doorTitle: "grande hotel das águas · reservas",
  doorLine1: "hóspede 0451 · quarto 12",
  doorLine2: "chegada: esta noite",
  doorPlay: "jogar",
  doorSite: "ver o site",
  panelFocus: "painel",
} as const;

/** Linhas dos ajustes do celular que nasceram depois do menu (controles §5.4); as outras descem do servidor. */
export const SETTING_NAMES = {
  motion: "movimento",
  inertia: "inércia da mão",
  touchSensitivity: "sensibilidade do toque",
  invertY: "inverter vertical",
  holdMode: "segurar",
  sprintMode: "andar rápido",
  keyPreset: "teclas",
  bigReticle: "mira maior",
  restore: "restaurar padrão",
  reading: "modo leitura",
} as const;

/** Os valores das escolhas, como o LCD os escreve. */
export const SETTING_VALUES = {
  quality: { auto: "auto", alto: "alto", medio: "médio", baixo: "baixo" },
  motion: { system: "seguir o sistema", full: "completo", reduced: "reduzido" },
  holdMode: { hold: "manter", toggle: "tocar duas vezes" },
  sprintMode: { hold: "segurar", toggle: "alternar" },
  keyPreset: { wasd: "padrão wasd", arrows: "setas, uma mão" },
} as const;

/** O nome de cada item do bolso, como a região viva o diz (as camadas ainda não os têm no catálogo). */
export const ITEM_NAMES: Readonly<Record<string, string>> = {
  cartao: "cartão",
  "chave-corda": "chave de corda",
  mapa: "mapa",
  radio: "rádio",
  regador: "regador",
};
