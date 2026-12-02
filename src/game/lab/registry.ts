import type * as THREE from "three";
import type { Maker } from "../render/kit";

/**
 * Registro do laboratório de modelos (só debug, B2). Cada modelo declara o orçamento (`budget`: triângulos e
 * chamadas de desenho) e, se a ficha da peça traz, o tamanho esperado em cm (`size`). O índice é dado puro (sem
 * `three`): o e2e itera este objeto e confere cada modelo contra o próprio orçamento, então o teste cresce
 * sozinho a cada modelo novo. Os construtores moram em módulos por grupo (`groups/`), carregados por `import()`
 * só quando um modelo do grupo é pedido.
 *
 * Orçamento = valor medido de verdade + folga pequena (nunca estimado). `goal` é a meta global do plano para a
 * peça (mãos+lanterna ≤ 8 chamadas / ≤ 4000 triângulos; celular ≤ 4 / ≤ 3500): quando o medido passa dela, o
 * painel mostra a meta em vermelho e o `budget` guarda o medido (a regressão não passa dele).
 */
export type V3 = [number, number, number];
export type LabBudget = { triangles: number; calls: number };
export type LabGroup = "cinza" | "jogador" | "antessala";
/** `place`: id do lugar da sala (`ANTESSALA_PLACES`) onde a peça mora; só rótulo do visualizador (a vista "sala" não a põe lá). */
export type LabMeta = { label: string; group: LabGroup; budget: LabBudget; goal?: LabBudget; size?: V3; place?: string };

/** Constrói o modelo na origem (o laboratório o centraliza). Descarte extra pelo `userData.labDispose`. */
export type LabBuild = (m: Maker) => THREE.Object3D;

export const LAB_MODELS = {
  mesa: { label: "mesa de escrever", group: "cinza", budget: { triangles: 1300, calls: 33 }, size: [120, 76, 68] },
  caderno: { label: "caderno preto", group: "cinza", budget: { triangles: 190, calls: 21 } },
  lapis: { label: "lápis", group: "cinza", budget: { triangles: 170, calls: 5 } },
  armario: { label: "armário", group: "cinza", budget: { triangles: 3560, calls: 126 } },
  porta: { label: "porta", group: "cinza", budget: { triangles: 2210, calls: 43 } },
  tapete: { label: "tapete", group: "cinza", budget: { triangles: 1760, calls: 7 } },
  lampada: { label: "luminária pendente", group: "cinza", budget: { triangles: 720, calls: 6 } },
  maos: { label: "mão da lanterna (a esquerda só sai com o celular)", group: "jogador", budget: { triangles: 1900, calls: 5 }, goal: { triangles: 4000, calls: 8 } },
  "celular-fechado": { label: "celular slider (fechado)", group: "jogador", budget: { triangles: 1940, calls: 3 }, goal: { triangles: 3500, calls: 4 } },
  "celular-aberto": { label: "celular slider (aberto)", group: "jogador", budget: { triangles: 2440, calls: 4 }, goal: { triangles: 3500, calls: 4 } },
  // O flip da T11 segue como prova do motor (`?celular=flip`): fora da meta, é o orçamento que ele já tinha.
  "celular-flip": { label: "celular flip (aberto, prova do motor)", group: "jogador", budget: { triangles: 4270, calls: 4 } },
  // Casca da Antessala (B8), sem o lote: na sala o estático vira uma malha por material (o número da sala é outro).
  // O vidro aramado é transparente dos dois lados: o three o desenha em duas passadas (+1 chamada por vidro).
  fluorescente: { label: "fluorescente apagada", group: "antessala", budget: { triangles: 450, calls: 5 }, size: [126, 9, 20] },
  "porta-norte": { label: "porta norte (dupla, vidro aramado)", group: "antessala", budget: { triangles: 2280, calls: 17 }, place: "porta-norte" },
  "porta-sul": { label: "porta do pátio (vidro e grade)", group: "antessala", budget: { triangles: 2620, calls: 59 } },
  janela: { label: "janela basculante com grade", group: "antessala", budget: { triangles: 1290, calls: 37 }, place: "janela" },
  "porao-vao": { label: "vão do Porão (batente)", group: "antessala", budget: { triangles: 820, calls: 7 } },
  // Balcão (B9): o estático sai em 4 malhas (uma por material); a gaveta e o cadeado são soltos (`dynamic`). O cadeado
  // desenha 470 triângulos (as rodas são um InstancedMesh: 40 por roda, 4 instâncias; o painel conta a geometria uma vez).
  balcao: { label: "balcão de recepção em L", group: "antessala", budget: { triangles: 1150, calls: 4 }, size: [102, 100, 190], place: "balcao" },
  "balcao-gaveta": { label: "gaveta do balcão (fechada)", group: "antessala", budget: { triangles: 520, calls: 2 }, place: "atras-balcao" },
  cadeado: { label: "cadeado de 4 rodas", group: "antessala", budget: { triangles: 480, calls: 2 }, place: "balcao" },
  // Sobre o balcão (B10). As teclas da máquina são um InstancedMesh: o painel conta a geometria UMA vez (24 triângulos),
  // a GPU desenha 44 cópias; o `budget` é o que a GPU desenha de verdade (`live`, o que o e2e confere).
  livro: { label: "livro de visitas aberto", group: "antessala", budget: { triangles: 270, calls: 2 }, size: [38.4, 1.8, 32.4], place: "balcao" },
  caneca: { label: "caneca com café", group: "antessala", budget: { triangles: 250, calls: 2 }, size: [10.9, 9.7, 8.2], place: "balcao" },
  carta: { label: "carta dobrada", group: "antessala", budget: { triangles: 40, calls: 1 }, size: [21, 0.2, 9.9], place: "balcao" },
  "base-celular": { label: "base do celular (com o início do fio)", group: "antessala", budget: { triangles: 300, calls: 1 } },
  maquina: { label: "máquina de escrever (corpo, 44 teclas, folha)", group: "antessala", budget: { triangles: 1960, calls: 3 }, size: [41.7, 27, 29.4], place: "balcao" },
  // Paredes (B11): relógio de pêndulo (corpo, mostrador, pêndulo e portinhola), quadro de cortiça, placa, leitor de cartão e a
  // folha do Porão (moldura, painel do sigilo, ferragem). Valores medidos no laboratório (a GPU desenha o que o painel conta): relógio 848/4, quadro 304/2, placa 68/1, leitor 208/2, porta 536/3.
  relogio: { label: "relógio de parede de pêndulo", group: "antessala", budget: { triangles: 870, calls: 4 }, size: [36, 93.4, 12.4], place: "relogio" },
  // Puzzle opcional (B18): a relíquia do relógio (disco chanfrado + argola) e o que a gaveta guarda (chave de corda, bilhete).
  reliquia: { label: "relíquia memento mori", group: "antessala", budget: { triangles: 260, calls: 2 }, size: [6.4, 8.2, 0.8] },
  "gaveta-conteudo": { label: "chave de corda e bilhete (da gaveta)", group: "antessala", budget: { triangles: 260, calls: 2 } },
  quadro: { label: "quadro de cortiça com barbante", group: "antessala", budget: { triangles: 320, calls: 2 }, size: [80, 60, 3.2], place: "quadro" },
  placa: { label: "placa lainciano · camada 01", group: "antessala", budget: { triangles: 80, calls: 1 }, size: [40, 12.5, 0.9] },
  leitor: { label: "leitor de cartão (LED)", group: "antessala", budget: { triangles: 220, calls: 2 } },
  "porta-porao": { label: "folha da porta do Porão", group: "antessala", budget: { triangles: 550, calls: 3 }, size: [71.6, 192.4, 5.8], place: "porta-porao" },
  // O canto do estar (B12). Valores medidos no laboratório (a GPU desenha o que o painel conta; no lote da sala o sofá e a mesinha
  // dividem a madeira, então a sala gasta menos chamadas que a soma daqui). O tapete tem 7 malhas soltas (topo, 4 laterais, 2
  // franjas) que viram 3 no lote. Brief: sofá+manta ≤ 3000/3, mesinha ≤ 400/1, rádio ≤ 400/2, aquecedor ≤ 600/2, shape ≤ 300/2, par ≤ 1200/2.
  sofa: { label: "sofá de courino com a manta de crochê", group: "antessala", budget: { triangles: 1330, calls: 3 }, size: [172, 93.2, 84.6], place: "sofa" },
  mesinha: { label: "mesinha de canto", group: "antessala", budget: { triangles: 255, calls: 1 }, size: [56, 47.4, 44] },
  radio: { label: "rádio de bolso (com a antena aberta)", group: "antessala", budget: { triangles: 210, calls: 1 } },
  aquecedor: { label: "aquecedor elétrico antigo", group: "antessala", budget: { triangles: 425, calls: 2 }, size: [46, 60.8, 33.4] },
  shape: { label: "shape de skate (com os pinos)", group: "antessala", budget: { triangles: 250, calls: 2 }, size: [80, 20, 7.1] },
  "all-star": { label: "par de All Star (um com o cadarço solto)", group: "antessala", budget: { triangles: 675, calls: 2 } },
  // O lado sul/leste e o parapeito (B13). Valores medidos (brief: cabideiro+casaco+chapéu ≤ 2000/3, vitrine ≤ 800/3, muda+regador ≤ 800/3). A muda tem 4
  // plantas na cena, uma visível: o painel conta só a visível. No lote da sala o vaso e o regador viram 1 chamada (o atlas é um só) + a planta solta.
  cabideiro: { label: "cabideiro com casaco e chapéu pork pie", group: "antessala", budget: { triangles: 1335, calls: 1 }, size: [64, 182, 44.4], place: "cabideiro" },
  vitrine: { label: "vitrine de remédios (vidro, frascos, a relíquia do Limiar)", group: "antessala", budget: { triangles: 765, calls: 3 }, size: [87, 182, 42], place: "vitrine" },
  "muda-estagio-0": { label: "muda, estágio 0 (broto) com o regador", group: "antessala", budget: { triangles: 500, calls: 3 } },
  "muda-estagio-1": { label: "muda, estágio 1 com o regador", group: "antessala", budget: { triangles: 525, calls: 3 } },
  "muda-estagio-2": { label: "muda, estágio 2 com o regador", group: "antessala", budget: { triangles: 600, calls: 3 } },
  muda: { label: "muda, estágio 3 (cheia) com o regador", group: "antessala", budget: { triangles: 695, calls: 3 } },
  "tapete-estar": { label: "tapete do estar (com franja)", group: "antessala", budget: { triangles: 465, calls: 7 }, size: [169, 2.1, 170] },
} as const satisfies Record<string, LabMeta>;

export type LabId = keyof typeof LAB_MODELS;
export const LAB_IDS = Object.keys(LAB_MODELS) as LabId[];
export const isLabId = (id: string | null): id is LabId => id !== null && Object.hasOwn(LAB_MODELS, id);
export const labMeta = (id: LabId): LabMeta => LAB_MODELS[id];

const GROUPS: Record<LabGroup, () => Promise<Partial<Record<LabId, LabBuild>>>> = {
  cinza: () => import("./groups/cinza").then((m) => m.builders),
  antessala: () => import("./groups/antessala").then((m) => m.builders),
  jogador: () => import("./groups/jogador").then((m) => m.builders),
};

/** Carrega o grupo do modelo e devolve o construtor dele. */
export async function loadBuilder(id: LabId): Promise<LabBuild> {
  const builders = await GROUPS[LAB_MODELS[id].group]();
  const build = builders[id];
  if (!build) throw new Error(`laboratório: sem construtor para "${id}"`);
  return build;
}
