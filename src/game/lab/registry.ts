import type * as THREE from "three";
import type { Maker } from "../render/kit";
import { CONTRACTS, type ObjectContract } from "../layers/antessala/contracts";
import { classBudget, type ModelClass } from "./classes";

/**
 * Registro do laboratório de modelos (só debug, B2). Cada modelo declara a CLASSE (`class`, arte §3.4) e, se a ficha da
 * peça traz, o tamanho esperado em cm (`size`). Dois números por peça, de naturezas diferentes:
 * - `budget`: o da CLASSE (`classes.ts`), o que a auditoria (`audit.ts`) cobra; a casca não tem teto fixo de chamadas e usa as do `ceiling`;
 * - `ceiling`: o medido de verdade + folga pequena (nunca estimado), a rede de regressão que o e2e de orçamento e o painel
 *   cobram. Sem ele a soma das folgas das classes passaria de 5 000 triângulos sem teste nenhum reprovar (risco R1).
 * Peça com `ceiling` acima da classe leva `exception` com o motivo; a auditoria nunca olha a exceção, só a classe. O índice
 * é dado puro (sem `three`): o e2e itera este objeto, então o teste cresce sozinho a cada modelo novo. Os construtores
 * moram em módulos por grupo (`groups/`), carregados por `import()` só quando um modelo do grupo é pedido.
 *
 * `goal` é a meta global do plano para a peça (mãos+lanterna ≤ 8 chamadas / ≤ 4000 triângulos; celular ≤ 4 / ≤ 3500).
 */
export type V3 = [number, number, number];
export type LabBudget = { triangles: number; calls: number };
export type LabGroup = "cinza" | "jogador" | "antessala" | "hotel";
/** Acima da classe: o porquê (os números medidos moram no baseline da auditoria; a V0.4.0 esvazia a lista). */
export type LabException = { reason: string };
type RawMeta = { label: string; group: LabGroup; class: ModelClass; ceiling: LabBudget; exception?: LabException; goal?: LabBudget; size?: V3; place?: string };
/** `place`: id do lugar da sala (`ANTESSALA_PLACES`) onde a peça mora; só rótulo do visualizador (a vista "sala" não a põe lá). */
/** `contract`: o contrato da peça (`layers/antessala/contracts.ts`, V0.2.1); as da camada `cinza` não têm. */
export type LabMeta = RawMeta & { budget: LabBudget; contract?: ObjectContract };

/** Constrói o modelo na origem (o laboratório o centraliza). Descarte extra pelo `userData.labDispose`. */
export type LabBuild = (m: Maker) => THREE.Object3D;

const RAW = {
  mesa: { label: "mesa de escrever", group: "cinza", class: "movel", ceiling: { triangles: 1300, calls: 33 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [120, 76, 68] },
  caderno: { label: "caderno preto", group: "cinza", class: "miudo", ceiling: { triangles: 190, calls: 21 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  lapis: { label: "lápis", group: "cinza", class: "miudo", ceiling: { triangles: 170, calls: 5 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  armario: { label: "armário", group: "cinza", class: "movel", ceiling: { triangles: 3560, calls: 126 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  porta: { label: "porta", group: "cinza", class: "casca", ceiling: { triangles: 2210, calls: 43 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  tapete: { label: "tapete", group: "cinza", class: "movel", ceiling: { triangles: 1760, calls: 7 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  lampada: { label: "luminária pendente", group: "cinza", class: "mesa", ceiling: { triangles: 720, calls: 6 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  maos: { label: "mão da lanterna (a esquerda só sai com o celular)", group: "jogador", class: "jogador", ceiling: { triangles: 29000, calls: 6 }, exception: { reason: "F4 (06/12): a régua do dono para a mão é 'nenhum polígono à vista'; a mão é esculpida e simplificada a 20 mil triângulos (manga e lanterna somam o resto), uma malha com ossos só" } },
  vigia: { label: "o Vigia (cachorro, degrau A, em pé)", group: "antessala", class: "vivo", ceiling: { triangles: 30000, calls: 2 }, exception: { reason: "F4 (08/12): o corpo esculpido contínuo (26 mil triângulos, uma malha com ossos) e os olhos; o pelo em volume saiu (o dono pediu); é o único ser vivo de perto da cena" }, size: [30.9, 77.3, 108] },
  "celular-fechado": { label: "celular slider (fechado)", group: "jogador", class: "celular", ceiling: { triangles: 1940, calls: 3 }, goal: { triangles: 3500, calls: 4 } },
  "celular-aberto": { label: "celular slider (aberto)", group: "jogador", class: "celular", ceiling: { triangles: 2440, calls: 4 }, goal: { triangles: 3500, calls: 4 } },
  // O flip da T11 segue como prova do motor (`?celular=flip`): fora da meta, é o orçamento que ele já tinha.
  "celular-flip": { label: "celular flip (aberto, prova do motor)", group: "jogador", class: "celular", ceiling: { triangles: 4270, calls: 4 }, exception: { reason: "prova do motor (`?celular=flip`), fora da meta do celular por desenho; o `ceiling` é o orçamento que ele já tinha" } },
  // Casca da Antessala (B8), sem o lote: na sala o estático vira uma malha por material (o número da sala é outro).
  // O vidro aramado é transparente dos dois lados: o three o desenha em duas passadas (+1 chamada por vidro).
  fluorescente: { label: "fluorescente apagada", group: "antessala", class: "mesa", ceiling: { triangles: 450, calls: 5 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [126, 9, 20] },
  "porta-norte": { label: "porta norte (dupla, vidro aramado)", group: "antessala", class: "casca", ceiling: { triangles: 2280, calls: 17 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" }, place: "porta-norte" },
  "porta-sul": { label: "porta do pátio (vidro e grade)", group: "antessala", class: "casca", ceiling: { triangles: 2620, calls: 59 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  janela: { label: "janela basculante com grade", group: "antessala", class: "casca", ceiling: { triangles: 1290, calls: 37 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" }, place: "janela" },
  "porao-vao": { label: "vão do Porão (batente)", group: "antessala", class: "casca", ceiling: { triangles: 820, calls: 7 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  // Balcão (B9): o estático sai em 4 malhas (uma por material); a gaveta e o cadeado são soltos (`dynamic`). O cadeado
  // desenha 470 triângulos (as rodas são um InstancedMesh: 40 por roda, 4 instâncias; o painel conta a geometria uma vez).
  balcao: { label: "balcão de recepção em L", group: "antessala", class: "movel", ceiling: { triangles: 2250, calls: 4 }, exception: { reason: "M6 (09/12): frente na receita da prova (5 quadros com moldura chanfrada de 4 cm e almofada recuada, chapa de pontapé e filete de alumínio), +~740 triângulos sobre a classe; segue em 4 malhas (uma por material)" }, size: [102, 100, 190], place: "balcao" },
  "gaveta": { label: "gaveta do balcão (fechada)", group: "antessala", class: "mesa", ceiling: { triangles: 520, calls: 2 }, place: "atras-balcao" },
  cadeado: { label: "cadeado de 4 rodas", group: "antessala", class: "heroi", ceiling: { triangles: 480, calls: 2 }, place: "balcao" },
  // Sobre o balcão (B10). As teclas da máquina são um InstancedMesh: o painel conta a geometria UMA vez (24 triângulos),
  // a GPU desenha 44 cópias; o `budget` é o que a GPU desenha de verdade (`live`, o que o e2e confere).
  livro: { label: "livro de visitas aberto", group: "antessala", class: "mesa", ceiling: { triangles: 270, calls: 2 }, size: [38.4, 1.8, 32.4], place: "balcao" },
  caneca: { label: "caneca com café", group: "antessala", class: "miudo", ceiling: { triangles: 250, calls: 2 }, size: [10.9, 9.7, 8.2], place: "balcao" },
  carta: { label: "carta dobrada", group: "antessala", class: "miudo", ceiling: { triangles: 40, calls: 1 }, size: [21, 0.2, 9.9], place: "balcao" },
  "base-celular": { label: "base do celular (com o início do fio)", group: "antessala", class: "mesa", ceiling: { triangles: 300, calls: 1 } },
  maquina: { label: "máquina de escrever (corpo, 44 teclas, folha)", group: "antessala", class: "heroi", ceiling: { triangles: 1960, calls: 3 }, size: [41.7, 27, 29.4], place: "balcao" },
  // Paredes (B11): relógio de pêndulo (corpo, mostrador, pêndulo e portinhola), quadro de cortiça, placa, leitor de cartão e a
  // folha do Porão (moldura, painel do sigilo, ferragem). Valores medidos no laboratório (a GPU desenha o que o painel conta): relógio 848/4, quadro 304/2, placa 68/1, leitor 208/2, porta 536/3.
  relogio: { label: "relógio de parede de pêndulo", group: "antessala", class: "heroi", ceiling: { triangles: 870, calls: 4 }, size: [36, 93.4, 12.4], place: "relogio" },
  // Puzzle opcional (B18): a relíquia do relógio (disco chanfrado + argola) e o que a gaveta guarda (chave de corda, bilhete).
  reliquia: { label: "relíquia memento mori", group: "antessala", class: "miudo", ceiling: { triangles: 260, calls: 4 }, exception: { reason: "ceiling medido (4 chamadas contra as 2 declaradas na B18, orçamento defasado) mantido como teto de regressão; a classe miúdo (≤ 2 chamadas) reprova na auditoria até a V0.4.x fundir os materiais do disco e da argola" }, size: [6.4, 8.2, 0.8] },
  "gaveta-conteudo": { label: "chave de corda e bilhete (da gaveta)", group: "antessala", class: "miudo", ceiling: { triangles: 280, calls: 4 }, exception: { reason: "ceiling medido (280 tri e 4 chamadas contra 260 e 2 declarados) mantido como teto de regressão; a classe miúdo (≤ 2 chamadas) reprova na auditoria até a V0.4.x fundir os materiais da chave e do bilhete" } },
  quadro: { label: "quadro de cortiça com barbante", group: "antessala", class: "mesa", ceiling: { triangles: 320, calls: 2 }, size: [80, 60, 3.2], place: "quadro" },
  placa: { label: "placa lainciano · camada 01", group: "antessala", class: "mesa", ceiling: { triangles: 80, calls: 1 }, size: [40, 12.5, 0.9] },
  leitor: { label: "leitor de cartão (LED)", group: "antessala", class: "mesa", ceiling: { triangles: 220, calls: 2 } },
  "porta-porao": { label: "folha da porta do Porão", group: "antessala", class: "casca", ceiling: { triangles: 550, calls: 3 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [71.6, 192.4, 5.8], place: "porta-porao" },
  // O canto do estar (B12). Valores medidos no laboratório (a GPU desenha o que o painel conta; no lote da sala o sofá e a mesinha
  // dividem a madeira, então a sala gasta menos chamadas que a soma daqui). O tapete tem 7 malhas soltas (topo, 4 laterais, 2
  // franjas) que viram 3 no lote. Brief: sofá+manta ≤ 3000/3, mesinha ≤ 400/1, rádio ≤ 400/2, aquecedor ≤ 600/2, shape ≤ 300/2, par ≤ 1200/2.
  sofa: { label: "sofá de courino com a manta de crochê", group: "antessala", class: "movel", ceiling: { triangles: 1330, calls: 3 }, size: [172, 93.2, 84.6], place: "sofa" },
  mesinha: { label: "mesinha de canto", group: "antessala", class: "movel", ceiling: { triangles: 255, calls: 1 }, size: [56, 47.4, 44] },
  radio: { label: "rádio de bolso (com a antena aberta)", group: "antessala", class: "mesa", ceiling: { triangles: 210, calls: 1 } },
  aquecedor: { label: "aquecedor elétrico antigo", group: "antessala", class: "movel", ceiling: { triangles: 425, calls: 2 }, size: [46, 60.8, 33.4] },
  shape: { label: "shape de skate (com os pinos)", group: "antessala", class: "mesa", ceiling: { triangles: 250, calls: 2 }, size: [80, 20, 7.1] },
  "all-star": { label: "par de All Star (um com o cadarço solto)", group: "antessala", class: "mesa", ceiling: { triangles: 675, calls: 2 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  // O lado sul/leste e o parapeito (B13). Valores medidos (brief: cabideiro+casaco+chapéu ≤ 2000/3, vitrine ≤ 800/3, muda+regador ≤ 800/3). A muda tem 4
  // plantas na cena, uma visível: o painel conta só a visível. No lote da sala o vaso e o regador viram 1 chamada (o atlas é um só) + a planta solta.
  cabideiro: { label: "cabideiro com casaco e chapéu pork pie", group: "antessala", class: "movel", ceiling: { triangles: 1335, calls: 1 }, size: [64, 182, 44.4], place: "cabideiro" },
  vitrine: { label: "vitrine de remédios (vidro, frascos, a relíquia do Limiar)", group: "antessala", class: "movel", ceiling: { triangles: 765, calls: 3 }, size: [87, 182, 42], place: "vitrine" },
  "muda-estagio-0": { label: "muda, estágio 0 (broto) com o regador", group: "antessala", class: "mesa", ceiling: { triangles: 500, calls: 3 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  "muda-estagio-1": { label: "muda, estágio 1 com o regador", group: "antessala", class: "mesa", ceiling: { triangles: 525, calls: 3 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  "muda-estagio-2": { label: "muda, estágio 2 com o regador", group: "antessala", class: "mesa", ceiling: { triangles: 600, calls: 3 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  muda: { label: "muda, estágio 3 (cheia) com o regador", group: "antessala", class: "mesa", ceiling: { triangles: 695, calls: 3 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" } },
  "tapete-estar": { label: "tapete do estar (com franja)", group: "antessala", class: "movel", ceiling: { triangles: 465, calls: 7 }, exception: { reason: "acima da classe: os números medidos pela auditoria estão em `audit-baseline.json`; o `ceiling` (orçamento anterior com folga) só segura a regressão até a V0.4.0 decidir passa / retoca / refaz" }, size: [169, 2.1, 170] },
  // A copa do hotel (F3, 06/12): tetos medidos no laboratório.
  "copa-balcao-pia": { label: "balcão de pia (gavetas, portas, fórmica, cuba, torneira)", group: "hotel", class: "movel", ceiling: { triangles: 15070, calls: 71 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa", size: [181, 117.6, 73.6] },
  "copa-armario-aereo": { label: "armário aéreo (porta aberta, pratos, copos)", group: "hotel", class: "movel", ceiling: { triangles: 12510, calls: 36 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa", size: [113, 68, 68.6] },
  "copa-fogao": { label: "fogão de 4 bocas (botões, acendedor, forno)", group: "hotel", class: "heroi", ceiling: { triangles: 14850, calls: 94 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [52.6, 96, 63.4] },
  "copa-botijao": { label: "botijão P13 com registro e mangueira", group: "hotel", class: "movel", ceiling: { triangles: 4700, calls: 13 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [66.6, 56.5, 33] },
  "copa-geladeira": { label: "geladeira velha com o pinguim", group: "hotel", class: "movel", ceiling: { triangles: 7520, calls: 17 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa", size: [60, 170.2, 69.2] },
  "copa-mesa": { label: "mesa de fórmica com pés palito", group: "hotel", class: "movel", ceiling: { triangles: 1900, calls: 18 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa", size: [76.6, 76.2, 58.6] },
  "copa-cadeira": { label: "cadeira de copa (napa com fita)", group: "hotel", class: "movel", ceiling: { triangles: 3400, calls: 14 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa", size: [40, 84.3, 43.8] },
  "copa-filtro": { label: "filtro de barro no banquinho", group: "hotel", class: "heroi", ceiling: { triangles: 12060, calls: 21 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-filtro", size: [38, 126.9, 38.4] },
  "copa-chaleira": { label: "chaleira de alumínio amassada", group: "hotel", class: "heroi", ceiling: { triangles: 4080, calls: 9 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [25.3, 21.8, 19.6] },
  "copa-bule": { label: "bule de esmalte com o coador de pano", group: "hotel", class: "heroi", ceiling: { triangles: 12020, calls: 11 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [31.9, 19, 14.5] },
  "copa-lata-cafe": { label: "lata de pó de café aberta (tampa, colher)", group: "hotel", class: "heroi", ceiling: { triangles: 4140, calls: 8 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [22, 17.3, 19.1] },
  "copa-caneca": { label: "caneca de esmalte", group: "hotel", class: "miudo", ceiling: { triangles: 3140, calls: 3 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [12.5, 9.9, 9.2] },
  "copa-escorredor": { label: "escorredor de arame com o prato", group: "hotel", class: "mesa", ceiling: { triangles: 2350, calls: 28 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa", size: [39, 24.5, 28.3] },
  "copa-isqueiro": { label: "isqueiro de plástico", group: "hotel", class: "miudo", ceiling: { triangles: 600, calls: 5 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [8.3, 1.4, 2.5] },
  "copa-acendedor": { label: "acendedor de faísca (pistola)", group: "hotel", class: "miudo", ceiling: { triangles: 820, calls: 6 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [3.9, 30.7, 2] },
  "copa-garrafa": { label: "garrafa térmica", group: "hotel", class: "mesa", ceiling: { triangles: 1650, calls: 4 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa", size: [15.5, 30.2, 11.2] },
  "copa-pano": { label: "pano de prato pendurado", group: "hotel", class: "miudo", ceiling: { triangles: 4640, calls: 2 }, exception: { reason: "F3 (06/12): receita da prova B2 (torneado de 40–72 gomos, caixa de cantos redondos, ferragem modelada, uma malha por material e por peça que o jogo move); os números medidos estão no `ceiling` e o excesso sobre a classe em `audit-baseline.json`" }, place: "copa-fogareiro", size: [20.2, 33.4, 4.8] },
} as const satisfies Record<string, RawMeta>;

/** Orçamento da classe (a casca, sem teto fixo de chamadas, usa as do `ceiling`; ela exige exceção escrita). */
function budgetOf(id: string, raw: RawMeta): LabBudget {
  const { triangles, calls } = classBudget(raw.class);
  if (calls === null && !raw.exception) throw new Error(`registro: "${id}" é casca e precisa de exceção com o motivo`);
  return { triangles, calls: calls ?? raw.ceiling.calls };
}

const CONTRACT_BY_ID = new Map(CONTRACTS.map((c) => [c.id, c]));

export const LAB_MODELS = Object.fromEntries(Object.entries(RAW).map(([id, raw]) => [id, { ...(raw as RawMeta), budget: budgetOf(id, raw as RawMeta), contract: CONTRACT_BY_ID.get(id) }])) as { [K in keyof typeof RAW]: LabMeta };

export type LabId = keyof typeof RAW;
export const LAB_IDS = Object.keys(LAB_MODELS) as LabId[];
export const isLabId = (id: string | null): id is LabId => id !== null && Object.hasOwn(LAB_MODELS, id);
export const labMeta = (id: LabId): LabMeta => LAB_MODELS[id];

const GROUPS: Record<LabGroup, () => Promise<Partial<Record<LabId, LabBuild>>>> = {
  cinza: () => import("./groups/cinza").then((m) => m.builders),
  antessala: () => import("./groups/antessala").then((m) => m.builders),
  jogador: () => import("./groups/jogador").then((m) => m.builders),
  hotel: () => import("./groups/hotel").then((m) => m.builders),
};

/** Carrega o grupo do modelo e devolve o construtor dele. */
export async function loadBuilder(id: LabId): Promise<LabBuild> {
  const builders = await GROUPS[LAB_MODELS[id].group]();
  const build = builders[id];
  if (!build) throw new Error(`laboratório: sem construtor para "${id}"`);
  return build;
}
