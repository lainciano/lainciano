/**
 * Classes de modelo (arte §3.4, "Orçamento por classe"; plano V0.1.2). Dado puro: o registro do laboratório dá uma
 * classe a cada peça e o orçamento (`budget`) vem daqui, salvo exceção escrita com motivo. A auditoria confere o medido
 * contra a CLASSE, nunca contra a exceção: a exceção só mantém a regressão (o medido de hoje) enquanto a peça espera a
 * V0.4.0 (passa / retoca / refaz).
 *
 * `calls` é o teto de chamadas de desenho SOLTAS (o laboratório não monta lote). `null` = por material, mais uma por
 * vidro (a casca): o teto sai de `materiais + vidros` da própria peça.
 */
export type ModelClass = "miudo" | "mesa" | "heroi" | "movel" | "casca" | "vivo" | "jogador" | "celular";

export type ClassSpec = {
  label: string;
  triangles: number;
  calls: number | null;
  /** Lança sombra? (informativo; a regra de sombra mora na cena) */
  shadow: string;
};

export const CLASSES: Record<ModelClass, ClassSpec> = {
  miudo: { label: "miúdo de mão", triangles: 300, calls: 2, shadow: "lança se > 1 cm de altura" },
  mesa: { label: "objeto de mesa", triangles: 600, calls: 2, shadow: "lança" },
  heroi: { label: "herói (pista central, examinável)", triangles: 2000, calls: 4, shadow: "lança" },
  movel: { label: "móvel", triangles: 1500, calls: 4, shadow: "lança (só o corpo)" },
  casca: { label: "casca (porta, janela, vão)", triangles: 2600, calls: null, shadow: "recebe; lança só a folha" },
  vivo: { label: "ser vivo", triangles: 900, calls: 2, shadow: "não lança (ruído)" },
  jogador: { label: "jogador (mãos + lanterna)", triangles: 4000, calls: 8, shadow: "lança" },
  celular: { label: "jogador (celular)", triangles: 3500, calls: 4, shadow: "lança" },
};

export const MODEL_CLASSES = Object.keys(CLASSES) as ModelClass[];

/** Orçamento numérico da classe; a casca (sem teto fixo de chamadas) devolve `null` nas chamadas. */
export const classBudget = (c: ModelClass): { triangles: number; calls: number | null } => ({ triangles: CLASSES[c].triangles, calls: CLASSES[c].calls });
