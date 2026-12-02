import type * as THREE from "three";
import type { Maker } from "../render/kit";
import { classBudget, type ModelClass } from "./classes";

/**
 * Registro do laboratório de modelos (só debug, B2). Cada modelo declara a CLASSE (`class`, arte §3.4: o orçamento de
 * triângulos e chamadas vem de `classes.ts`) e, se a ficha da peça traz, o tamanho esperado em cm (`size`). Peça acima
 * da classe leva uma `exception` escrita (o medido de hoje, com o motivo): ela só segura a regressão e nunca esconde
 * nada, porque a auditoria (`audit.ts`) confere sempre contra a CLASSE. O índice é dado puro (sem `three`): o e2e itera
 * este objeto e confere cada modelo contra o próprio orçamento, então o teste cresce sozinho a cada modelo novo. Os
 * construtores moram em módulos por grupo (`groups/`), carregados por `import()` só quando um modelo do grupo é pedido.
 *
 * `goal` é a meta global do plano para a peça (mãos+lanterna ≤ 8 chamadas / ≤ 4000 triângulos; celular ≤ 4 / ≤ 3500).
 * Os valores das exceções são medidos de verdade (nunca estimados).
 */
export type V3 = [number, number, number];
export type LabBudget = { triangles: number; calls: number };
export type LabGroup = "cinza" | "jogador" | "antessala";
/** Orçamento acima da classe: o medido + o porquê (a V0.4.0 esvazia a lista). */
export type LabException = LabBudget & { reason: string };
type RawMeta = { label: string; group: LabGroup; class: ModelClass; exception?: LabException; goal?: LabBudget; size?: V3; place?: string };
/** `budget`: da exceção quando há, senão da classe. `place`: id do lugar da sala (`ANTESSALA_PLACES`) onde a peça mora; só rótulo do visualizador. */
export type LabMeta = Omit<RawMeta, "exception"> & { budget: LabBudget; exception?: LabException };

/** Constrói o modelo na origem (o laboratório o centraliza). Descarte extra pelo `userData.labDispose`. */
export type LabBuild = (m: Maker) => THREE.Object3D;

const RAW = {
  mesa: { label: "mesa de escrever", group: "cinza", class: "movel", exception: { triangles: 1300, calls: 33, reason: "medido na V0.1.2: 33 chamadas soltas > 4 (classe movel); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [120, 76, 68] },
  caderno: { label: "caderno preto", group: "cinza", class: "miudo", exception: { triangles: 190, calls: 21, reason: "medido na V0.1.2: 21 chamadas soltas > 2 (classe miudo); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  lapis: { label: "lápis", group: "cinza", class: "miudo", exception: { triangles: 170, calls: 5, reason: "medido na V0.1.2: 5 chamadas soltas > 2 (classe miudo); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  armario: { label: "armário", group: "cinza", class: "movel", exception: { triangles: 3560, calls: 126, reason: "medido na V0.1.2: 3560 tri > 1500; 126 chamadas soltas > 4 (classe movel); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  porta: { label: "porta", group: "cinza", class: "casca", exception: { triangles: 2210, calls: 43, reason: "medido na V0.1.2: 43 chamadas soltas (a casca conta por material + vidro no lote) (classe casca); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  tapete: { label: "tapete", group: "cinza", class: "movel", exception: { triangles: 1760, calls: 7, reason: "medido na V0.1.2: 1760 tri > 1500; 7 chamadas soltas > 4 (classe movel); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  lampada: { label: "luminária pendente", group: "cinza", class: "mesa", exception: { triangles: 720, calls: 6, reason: "medido na V0.1.2: 720 tri > 600; 6 chamadas soltas > 2 (classe mesa); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  maos: { label: "mão da lanterna (a esquerda só sai com o celular)", group: "jogador", class: "jogador", goal: { triangles: 4000, calls: 8 } },
  "celular-fechado": { label: "celular slider (fechado)", group: "jogador", class: "celular", goal: { triangles: 3500, calls: 4 } },
  "celular-aberto": { label: "celular slider (aberto)", group: "jogador", class: "celular", goal: { triangles: 3500, calls: 4 } },
  // O flip da T11 segue como prova do motor (`?celular=flip`): fora da meta, é o orçamento que ele já tinha.
  "celular-flip": { label: "celular flip (aberto, prova do motor)", group: "jogador", class: "celular", exception: { triangles: 4270, calls: 4, reason: "prova do motor (`?celular=flip`), fora da meta do celular; o orçamento que ele já tinha" } },
  // Casca da Antessala (B8), sem o lote: na sala o estático vira uma malha por material (o número da sala é outro).
  // O vidro aramado é transparente dos dois lados: o three o desenha em duas passadas (+1 chamada por vidro).
  fluorescente: { label: "fluorescente apagada", group: "antessala", class: "mesa", exception: { triangles: 450, calls: 5, reason: "medido na V0.1.2: 5 chamadas soltas > 2 (classe mesa); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [126, 9, 20] },
  "porta-norte": { label: "porta norte (dupla, vidro aramado)", group: "antessala", class: "casca", exception: { triangles: 2280, calls: 17, reason: "medido na V0.1.2: 17 chamadas soltas (a casca conta por material + vidro no lote) (classe casca); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" }, place: "porta-norte" },
  "porta-sul": { label: "porta do pátio (vidro e grade)", group: "antessala", class: "casca", exception: { triangles: 2620, calls: 59, reason: "medido na V0.1.2: 2620 tri > 2600; 59 chamadas soltas (a casca conta por material + vidro no lote) (classe casca); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  janela: { label: "janela basculante com grade", group: "antessala", class: "casca", exception: { triangles: 1290, calls: 37, reason: "medido na V0.1.2: 37 chamadas soltas (a casca conta por material + vidro no lote) (classe casca); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" }, place: "janela" },
  "porao-vao": { label: "vão do Porão (batente)", group: "antessala", class: "casca", exception: { triangles: 820, calls: 7, reason: "medido na V0.1.2: 7 chamadas soltas (a casca conta por material + vidro no lote) (classe casca); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  // Balcão (B9): o estático sai em 4 malhas (uma por material); a gaveta e o cadeado são soltos (`dynamic`). O cadeado
  // desenha 470 triângulos (as rodas são um InstancedMesh: 40 por roda, 4 instâncias; o painel conta a geometria uma vez).
  balcao: { label: "balcão de recepção em L", group: "antessala", class: "movel", size: [102, 100, 190], place: "balcao" },
  "balcao-gaveta": { label: "gaveta do balcão (fechada)", group: "antessala", class: "mesa", place: "atras-balcao" },
  cadeado: { label: "cadeado de 4 rodas", group: "antessala", class: "heroi", place: "balcao" },
  // Sobre o balcão (B10). As teclas da máquina são um InstancedMesh: o painel conta a geometria UMA vez (24 triângulos),
  // a GPU desenha 44 cópias; o `budget` é o que a GPU desenha de verdade (`live`, o que o e2e confere).
  livro: { label: "livro de visitas aberto", group: "antessala", class: "mesa", size: [38.4, 1.8, 32.4], place: "balcao" },
  caneca: { label: "caneca com café", group: "antessala", class: "miudo", size: [10.9, 9.7, 8.2], place: "balcao" },
  carta: { label: "carta dobrada", group: "antessala", class: "miudo", size: [21, 0.2, 9.9], place: "balcao" },
  "base-celular": { label: "base do celular (com o início do fio)", group: "antessala", class: "mesa" },
  maquina: { label: "máquina de escrever (corpo, 44 teclas, folha)", group: "antessala", class: "heroi", size: [41.7, 27, 29.4], place: "balcao" },
  // Paredes (B11): relógio de pêndulo (corpo, mostrador, pêndulo e portinhola), quadro de cortiça, placa, leitor de cartão e a
  // folha do Porão (moldura, painel do sigilo, ferragem). Valores medidos no laboratório (a GPU desenha o que o painel conta): relógio 848/4, quadro 304/2, placa 68/1, leitor 208/2, porta 536/3.
  relogio: { label: "relógio de parede de pêndulo", group: "antessala", class: "heroi", size: [36, 93.4, 12.4], place: "relogio" },
  // Puzzle opcional (B18): a relíquia do relógio (disco chanfrado + argola) e o que a gaveta guarda (chave de corda, bilhete).
  reliquia: { label: "relíquia memento mori", group: "antessala", class: "miudo", exception: { triangles: 260, calls: 4, reason: "orçamento defasado desde a B18 (a V0.0.4 mediu 4 chamadas contra 2 declaradas): o medido fica como teto de regressão, sem afrouxar a classe; a auditoria reprova a classe miúdo (≤ 2 chamadas) até a V0.4.x fundir os materiais do disco e da argola" }, size: [6.4, 8.2, 0.8] },
  "gaveta-conteudo": { label: "chave de corda e bilhete (da gaveta)", group: "antessala", class: "miudo", exception: { triangles: 280, calls: 4, reason: "orçamento defasado (a V0.1.2 mediu 280 triângulos e 4 chamadas contra 260 e 2 declarados; o teste de orçamento parava antes, na relíquia): o medido fica como teto de regressão, sem afrouxar a classe miúdo (≤ 2 chamadas); a V0.4.x funde os materiais da chave e do bilhete" } },
  quadro: { label: "quadro de cortiça com barbante", group: "antessala", class: "mesa", size: [80, 60, 3.2], place: "quadro" },
  placa: { label: "placa lainciano · camada 01", group: "antessala", class: "mesa", size: [40, 12.5, 0.9] },
  leitor: { label: "leitor de cartão (LED)", group: "antessala", class: "mesa" },
  "porta-porao": { label: "folha da porta do Porão", group: "antessala", class: "casca", exception: { triangles: 550, calls: 3, reason: "medido na V0.1.2: 3 chamadas soltas (a casca conta por material + vidro no lote) (classe casca); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [71.6, 192.4, 5.8], place: "porta-porao" },
  // O canto do estar (B12). Valores medidos no laboratório (a GPU desenha o que o painel conta; no lote da sala o sofá e a mesinha
  // dividem a madeira, então a sala gasta menos chamadas que a soma daqui). O tapete tem 7 malhas soltas (topo, 4 laterais, 2
  // franjas) que viram 3 no lote. Brief: sofá+manta ≤ 3000/3, mesinha ≤ 400/1, rádio ≤ 400/2, aquecedor ≤ 600/2, shape ≤ 300/2, par ≤ 1200/2.
  sofa: { label: "sofá de courino com a manta de crochê", group: "antessala", class: "movel", size: [172, 93.2, 84.6], place: "sofa" },
  mesinha: { label: "mesinha de canto", group: "antessala", class: "movel", size: [56, 47.4, 44] },
  radio: { label: "rádio de bolso (com a antena aberta)", group: "antessala", class: "mesa" },
  aquecedor: { label: "aquecedor elétrico antigo", group: "antessala", class: "movel", size: [46, 60.8, 33.4] },
  shape: { label: "shape de skate (com os pinos)", group: "antessala", class: "mesa", size: [80, 20, 7.1] },
  "all-star": { label: "par de All Star (um com o cadarço solto)", group: "antessala", class: "mesa", exception: { triangles: 675, calls: 2, reason: "medido na V0.1.2: 675 tri > 600 (classe mesa); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  // O lado sul/leste e o parapeito (B13). Valores medidos (brief: cabideiro+casaco+chapéu ≤ 2000/3, vitrine ≤ 800/3, muda+regador ≤ 800/3). A muda tem 4
  // plantas na cena, uma visível: o painel conta só a visível. No lote da sala o vaso e o regador viram 1 chamada (o atlas é um só) + a planta solta.
  cabideiro: { label: "cabideiro com casaco e chapéu pork pie", group: "antessala", class: "movel", size: [64, 182, 44.4], place: "cabideiro" },
  vitrine: { label: "vitrine de remédios (vidro, frascos, a relíquia do Limiar)", group: "antessala", class: "movel", size: [87, 182, 42], place: "vitrine" },
  "muda-estagio-0": { label: "muda, estágio 0 (broto) com o regador", group: "antessala", class: "mesa", exception: { triangles: 500, calls: 3, reason: "medido na V0.1.2: 3 chamadas soltas > 2 (classe mesa); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  "muda-estagio-1": { label: "muda, estágio 1 com o regador", group: "antessala", class: "mesa", exception: { triangles: 525, calls: 3, reason: "medido na V0.1.2: 3 chamadas soltas > 2 (classe mesa); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  "muda-estagio-2": { label: "muda, estágio 2 com o regador", group: "antessala", class: "mesa", exception: { triangles: 600, calls: 3, reason: "medido na V0.1.2: 3 chamadas soltas > 2 (classe mesa); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  muda: { label: "muda, estágio 3 (cheia) com o regador", group: "antessala", class: "mesa", exception: { triangles: 695, calls: 3, reason: "medido na V0.1.2: 695 tri > 600; 3 chamadas soltas > 2 (classe mesa); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  "tapete-estar": { label: "tapete do estar (com franja)", group: "antessala", class: "movel", exception: { triangles: 465, calls: 7, reason: "medido na V0.1.2: 7 chamadas soltas > 4 (classe movel); o medido segue como teto de regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [169, 2.1, 170] },
} as const satisfies Record<string, RawMeta>;

/** Orçamento efetivo: a exceção escrita ou o teto da classe (a casca não tem teto fixo de chamadas: leva exceção). */
function budgetOf(id: string, raw: RawMeta): LabBudget {
  if (raw.exception) return { triangles: raw.exception.triangles, calls: raw.exception.calls };
  const { triangles, calls } = classBudget(raw.class);
  if (calls === null) throw new Error(`registro: "${id}" é casca e precisa de exceção com as chamadas medidas`);
  return { triangles, calls };
}

export const LAB_MODELS = Object.fromEntries(Object.entries(RAW).map(([id, raw]) => [id, { ...(raw as RawMeta), budget: budgetOf(id, raw as RawMeta) }])) as { [K in keyof typeof RAW]: LabMeta };

export type LabId = keyof typeof RAW;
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
