import type { ItemInfo } from "./layers/types";

/**
 * Catálogo GLOBAL de itens do celular (B16): o nome e a descrição de cada item que o save pode guardar, de qualquer camada.
 * O celular (`runtime/phone.ts`) lê daqui; a camada ainda pode acrescentar (ou trocar) os dela em `catalog.items`.
 * Textos RASCUNHO: dono aprova. Nomes em minúsculas (rótulo de interface).
 */
export const ITEMS: Record<string, ItemInfo> = {
  // a única coisa roxa da sala (barra de arte, item 5)
  cartao: { name: "cartão de reconhecimento", desc: "Plástico roxo, o canto gasto. Estava no bolso do casaco." },
  radio: { name: "rádio de bolso", desc: "Pequeno, com antena. Chia de leve." },
  mapa: { name: "mapa", desc: "A planta de um prédio comprido, a lápis, no verso de um shape." },
  "chave-de-corda": { name: "chave de corda", desc: "Latão, com a haste curta. Serve para um relógio." },
  regador: { name: "regador", desc: "Zinco, leve. Ainda tem um pouco de água." },
};
