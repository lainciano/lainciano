import type * as THREE from "three";
import type { Maker } from "../../render/kit";
import type { V3 } from "../../lab/registry";
import { CONTRACTS, type ObjectContract } from "./contracts";

/**
 * Modo blockout da Antessala (V0.2.2; só `?debug=1&blockout=1`, carregado por `import()`): cada contrato `estado: "modelo"` com
 * pose vira UMA caixa cinza do tamanho de `cm` (a bíblia de arte §5.2 pede o plano de entrada composto em blocos antes de
 * texturizar), com os nós móveis (`nos`) como caixas filhas nos pivôs, com os MESMOS nomes dos modelos reais.
 *
 * A pose do contrato é o grupo da peça (`at` + `ry`); a caixa mora nele, deslocada de `centro` (m, no referencial do grupo).
 * O `ry` do grupo é o `ry` que a cena aplica (a bíblia diz "frente −z", mas o código leva a frente ao rumo do `ry`: o contrato
 * já registra isso). Onde o construtor do modelo já nasce em coordenadas de MUNDO (casca, balcão, gaveta, tapete, All Star), o
 * referencial é o do mundo (`ry` 0) e `cm` vem nos eixos do mundo. `FRAMES` vem do bbox real dos construtores do laboratório
 * (medido em 02/12/2026; o teste cobra o tamanho, e a pose x footprint contra a colisão).
 */

type Part = { centro: V3; cm: V3 };
export type BlockoutFrame = {
  /** Centro da caixa no referencial do grupo (m). */
  centro: V3;
  /** Rumo do grupo (rad): o `ry` da cena, ou 0 onde o modelo nasce em coordenadas de mundo. */
  ry: number;
  /** Várias caixas (o L do balcão); a união delas é o `cm` do contrato. */
  partes?: Part[];
  /** A caixa da peça é a de um nó (a folha do Porão): o grupo não leva caixa própria. */
  noLeva?: boolean;
};

export const FRAMES: Record<string, BlockoutFrame> = {
  fluorescente: { centro: [0, 0.0545, 0], ry: 0 },
  "porta-norte": { centro: [0, 1.0675, -0.093], ry: 0 },
  "porta-sul": { centro: [0, 1.0925, 0.093], ry: 0 },
  janela: { centro: [-0.077, 0.49, 0], ry: 0 },
  "porao-vao": { centro: [0.09, 1.015, 0], ry: 0 },
  "porta-porao": { centro: [0, 0.962, 0.01], ry: -Math.PI / 2, noLeva: true },
  // o L do balcão (corredor + volta para leste): as mesmas pegadas da colisão (`COUNTER` e `COUNTER_RETURN`), tampo a 1 m
  balcao: {
    centro: [0.18, 0.5, 0],
    ry: 0,
    partes: [
      { centro: [0, 0.5, 0], cm: [66, 100, 190] },
      { centro: [0.51, 0.5, 0.63], cm: [36, 100, 64] },
    ],
  },
  gaveta: { centro: [-0.208, 0, 0], ry: 0 },
  cadeado: { centro: [0, 0.0245, 0.007], ry: Math.PI / 2 },
  livro: { centro: [0, 0.0099, 0.025], ry: -Math.PI / 2 },
  caneca: { centro: [0.013, 0.0486, 0], ry: (-2 * Math.PI) / 3 },
  carta: { centro: [0, 0.0022, 0], ry: Math.PI / 2 },
  "base-celular": { centro: [0.0037, 0.0254, -0.1726], ry: -Math.PI / 2 },
  maquina: { centro: [-0.0344, 0.1338, 0.0012], ry: -Math.PI / 2 },
  relogio: { centro: [0, 0.431, 0.062], ry: 0 },
  reliquia: { centro: [0, 0.0085, 0], ry: 0 },
  "gaveta-conteudo": { centro: [0.0175, 0.0078, 0], ry: 0 },
  quadro: { centro: [0, 0, 0.016], ry: 0 },
  placa: { centro: [0, 0, 0.0045], ry: Math.PI },
  leitor: { centro: [-0.041, 0, 0.0139], ry: 0 },
  sofa: { centro: [0, 0.4623, 0.023], ry: Math.PI / 2 },
  mesinha: { centro: [0, 0.2328, 0], ry: 0 },
  radio: { centro: [-0.021, 0.1037, -0.1039], ry: 0.22 },
  aquecedor: { centro: [0, 0.3041, 0.007], ry: Math.PI },
  shape: { centro: [0, 0, -0.0326], ry: Math.PI / 2 },
  "all-star": { centro: [0.2934, 0.095, -0.1633], ry: 0 },
  "tapete-estar": { centro: [0, 0.0105, 0], ry: 0 },
  cabideiro: { centro: [-0.0118, 0.91, 0.07], ry: -Math.PI / 2 },
  vitrine: { centro: [0, 0.91, 0.015], ry: -Math.PI / 2 },
  // a muda mede (no laboratório) o vaso MAIS o regador ao lado; na sala o regador é outra peça: a caixa fica sobre o vaso, dentro do vão
  "muda-estagio-0": { centro: [-0.0063, 0.1675, 0], ry: Math.PI / 2 },
  "muda-estagio-1": { centro: [-0.0063, 0.1675, 0], ry: Math.PI / 2 },
  "muda-estagio-2": { centro: [-0.0063, 0.1675, 0], ry: Math.PI / 2 },
  muda: { centro: [-0.0063, 0.1675, 0], ry: Math.PI / 2 },
};

/**
 * Nós móveis: pivô no referencial do grupo da peça (m) e a caixa em volta, relativa ao pivô (m) e em cm. Nomes = os dos modelos
 * reais (o que o código da camada procura). `alvo:*`, `leitor-led` e `cadeado-rodas` são alvos da mira e do painel de foco.
 */
export type BlockoutNode = { object: string; pivot: V3; centro: V3; cm: V3 };
export const NODES: Record<string, BlockoutNode> = {
  "relogio-pendulo": { object: "relogio", pivot: [0, 0.425, 0.05], centro: [0, -0.1185, 0], cm: [8, 24.7, 0.7] },
  "relogio-portinhola": { object: "relogio", pivot: [-0.111, 0.0765, 0.1], centro: [0.111, 0.161, 0.0055], cm: [22.2, 32.2, 2.3] },
  "porta-norte-folha-o": { object: "porta-norte", pivot: [-0.536, 0.018, -0.08], centro: [0.267, 1.009, 0.029], cm: [53.4, 201.8, 9.8] },
  "porta-norte-folha-l": { object: "porta-norte", pivot: [0.536, 0.018, -0.08], centro: [-0.267, 1.009, 0.029], cm: [53.4, 201.8, 9.8] },
  "porta-porao-dobradica": { object: "porta-porao", pivot: [-0.358, 0, 0], centro: [0.358, 0.962, 0.01], cm: [71.6, 192.4, 5.8] },
  "cadeado-rodas": { object: "cadeado", pivot: [0, 0, 0], centro: [0, -0.003, 0.007], cm: [6.95, 7.11, 7.06] },
  "alvo:argola": { object: "cadeado", pivot: [0, 0.052, 0], centro: [0, 0, 0], cm: [3.6, 2.4, 1.6] },
  "leitor-led": { object: "leitor", pivot: [0, 0.03, 0.028], centro: [0, 0, 0], cm: [1.2, 1.2, 0.4] },
  "alvo:casaco": { object: "cabideiro", pivot: [0, 1.2, 0], centro: [0, -0.4, 0], cm: [50, 75, 42] },
  "alvo:chapeu": { object: "cabideiro", pivot: [0, 1.78, 0], centro: [0, 0.04, 0], cm: [34, 18, 34] },
};

/** Nome do nó = o do contrato (a gaveta): o próprio grupo da peça leva o nome e corre. */
const isSelf = (id: string, node: string) => id === node;

const GRAY = 0x9a9a98;
const GRAY_MOVING = 0x6a6e74;
const GRAY_SMALL = 0xb89a52;

/** `?debug=1&blockout=1` (a decisão mora na camada; aqui só o formato do parâmetro). */
export const blockoutParam = (search: string) => new URLSearchParams(search).get("blockout") === "1";

/**
 * Cria as caixas: um grupo por contrato (`name` = id; `userData.blockout`, `.contrato`) e, dentro, a caixa da peça e os nós. Devolve
 * id → grupo, e nome do nó → grupo do nó. A muda mostra só o estágio pedido (`stage`, 1 por padrão: o da cena até a B20).
 */
export function buildBlockout(m: Maker, root: THREE.Object3D, contracts: readonly ObjectContract[] = CONTRACTS, opts: { stage?: 0 | 1 | 2 | 3 } = {}): Map<string, THREE.Object3D> {
  const { T, own } = m;
  const solid = own(new T.MeshPhongMaterial({ color: GRAY, flatShading: true }));
  const moving = own(new T.MeshPhongMaterial({ color: GRAY_MOVING, flatShading: true }));
  const small = own(new T.MeshPhongMaterial({ color: GRAY_SMALL, flatShading: true }));
  const out = new Map<string, THREE.Object3D>();
  const stageId = (s: number) => (s === 3 ? "muda" : `muda-estagio-${s}`);
  const box = (parent: THREE.Object3D, cm: V3, centro: V3, material: THREE.Material, name: string) => {
    const mesh = new T.Mesh(own(new T.BoxGeometry(cm[0] / 100, cm[1] / 100, cm[2] / 100)), material);
    mesh.position.set(centro[0], centro[1], centro[2]);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.blockoutBox = true;
    parent.add(mesh);
    return mesh;
  };
  for (const c of contracts) {
    if (c.estado !== "modelo" || !c.pose) continue;
    const frame = FRAMES[c.id];
    if (!frame) throw new Error(`blockout: contrato "${c.id}" sem referencial em FRAMES`);
    const group = new T.Group();
    group.name = c.id;
    group.position.set(c.pose.at[0], c.pose.at[1], c.pose.at[2]);
    group.rotation.y = frame.ry;
    group.userData = { blockout: true, contrato: c.id, ...(c.id.startsWith("muda") ? { stage: c.id === "muda" ? 3 : Number(c.id.slice(-1)) } : {}) };
    if (c.id.startsWith("muda")) group.visible = c.id === stageId(opts.stage ?? 1);
    const selfMoving = c.nos.some((n) => isSelf(c.id, n));
    if (!frame.noLeva) {
      const material = c.cm[0] < 25 && c.cm[2] < 25 && c.cm[1] < 25 ? small : selfMoving ? moving : solid;
      if (frame.partes) frame.partes.forEach((p, i) => box(group, p.cm, p.centro, material, `${c.id}-caixa-${i}`));
      else box(group, c.cm, frame.centro, material, `${c.id}-caixa`);
    }
    root.add(group);
    out.set(c.id, group);
  }
  // nós: filhos do grupo da peça, no pivô; nome igual ao do modelo real
  for (const [name, node] of Object.entries(NODES)) {
    const parent = out.get(node.object);
    if (!parent) continue;
    const pivot = new T.Group();
    pivot.name = name;
    pivot.position.set(node.pivot[0], node.pivot[1], node.pivot[2]);
    pivot.userData = { blockout: true, no: name };
    parent.add(pivot);
    box(pivot, node.cm, node.centro, name.startsWith("alvo:") || name === "leitor-led" ? small : moving, `${name}-caixa`);
    out.set(name, pivot);
  }
  // nós que são o próprio grupo da peça (gaveta): o grupo já tem o nome
  return out;
}

/* ------------------------------------------------------------------ espelho dos objetos reais */

/** Visível de verdade: toda a cadeia de pais visível (o critério da mira). */
const chainVisible = (o: THREE.Object3D) => {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) if (!n.visible) return false;
  return true;
};

export type RealRefs = {
  /** Objetos reais cuja visibilidade a caixa copia (id do contrato → raiz real). */
  visible: Record<string, THREE.Object3D | undefined>;
  /** Peças reais que correm (id → objeto real; a caixa acompanha o deslocamento). */
  move: Record<string, THREE.Object3D | undefined>;
  /** Nós reais que giram (nome do nó → objeto real; a caixa copia a rotação). */
  turn: Record<string, THREE.Object3D | undefined>;
  /** Objetos reais sem contrato que ganham uma caixa pela medida deles (celular na base). */
  extra: Record<string, THREE.Object3D | undefined>;
};

/**
 * Liga as caixas aos objetos reais da cena (que seguem na cena com o material invisível: mira, alcance, puzzles e interações
 * continuam os mesmos): visibilidade, deslocamento da gaveta e giro de pêndulo, portinhola e folhas. `sync()` roda a cada quadro.
 */
export function mirrorBlockout(m: Maker, root: THREE.Object3D, nodes: Map<string, THREE.Object3D>, real: RealRefs): { sync(): void } {
  const { T, own } = m;
  const pairs: { box: THREE.Object3D; real: THREE.Object3D; base?: THREE.Vector3; realBase?: THREE.Vector3; turn?: boolean; stage?: number }[] = [];
  for (const [id, obj] of Object.entries(real.visible)) {
    const box = nodes.get(id);
    if (box && obj) pairs.push({ box, real: obj });
  }
  for (const [id, obj] of Object.entries(real.move)) {
    const box = nodes.get(id);
    if (box && obj) pairs.push({ box, real: obj, base: box.position.clone(), realBase: obj.position.clone() });
  }
  for (const [name, obj] of Object.entries(real.turn)) {
    const box = nodes.get(name);
    if (box && obj) pairs.push({ box, real: obj, turn: true });
  }
  for (const [name, obj] of Object.entries(real.extra)) {
    if (!obj) continue;
    obj.updateWorldMatrix(true, true);
    const b = new T.Box3().setFromObject(obj);
    if (b.isEmpty()) continue;
    const size = b.getSize(new T.Vector3());
    const mesh = new T.Mesh(own(new T.BoxGeometry(size.x, size.y, size.z)), own(new T.MeshPhongMaterial({ color: GRAY_SMALL, flatShading: true })));
    mesh.position.copy(b.getCenter(new T.Vector3()));
    mesh.name = `${name}-caixa`;
    mesh.userData.blockout = true;
    mesh.castShadow = true;
    root.add(mesh);
    pairs.push({ box: mesh, real: obj });
  }
  const sync = () => {
    for (const p of pairs) {
      if (p.turn) p.box.rotation.copy(p.real.rotation);
      else if (p.base && p.realBase) p.box.position.copy(p.base).add(p.real.position).sub(p.realBase);
      if (!p.turn) p.box.visible = chainVisible(p.real);
    }
  };
  sync();
  return { sync };
}
