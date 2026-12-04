import type { InputMode } from "../input/actions";

/**
 * Pilha de painéis (T9; o leitor da T10 e o celular da T11 usam a mesma): quem abre empilha, quem fecha desempilha,
 * e o modo de entrada é o do topo. Fechar um documento aberto pelo celular volta ao celular, não ao jogo; só a
 * pilha vazia é "andar". São no máximo `MAX_PANELS` níveis (controles R16). Lógica pura, sem DOM nem three.
 */
export const MAX_PANELS = 2;
export type PanelMode = Exclude<InputMode, "walk">;
export type Panel = {
  mode: PanelMode;
  id?: string;
  /** Painel de onde este foi aberto (um documento lido a partir do celular): fechar volta a ele, nunca ao jogo. */
  returnTo?: PanelMode;
};

export type PanelStack = {
  /** `false` (e nada muda) com a pilha cheia. */
  push(p: Panel): boolean;
  pop(): Panel | undefined;
  /** Cópia do painel do topo (mexer nela não mexe na pilha). */
  top(): Panel | undefined;
  /** Modo de entrada em vigor: o do topo, ou `walk` com a pilha vazia. */
  mode(): InputMode;
  size(): number;
  has(mode: PanelMode): boolean;
  clear(): void;
};

export function createPanelStack(): PanelStack {
  const items: Panel[] = [];
  return {
    push(p) {
      if (items.length >= MAX_PANELS) return false;
      items.push({ ...p });
      return true;
    },
    pop() {
      return items.pop();
    },
    top() {
      const t = items[items.length - 1];
      return t ? { ...t } : undefined;
    },
    mode() {
      return items[items.length - 1]?.mode ?? "walk";
    },
    size: () => items.length,
    has: (mode) => items.some((p) => p.mode === mode),
    clear() {
      items.length = 0;
    },
  };
}

/**
 * Abre um painel com desfazer: empilha, sincroniza (a lanterna guarda, a mira e o brilho apagam) e SÓ ENTÃO constrói
 * o que o painel mostra (a cópia do exame lê materiais já sem o brilho da mira). Se construir lançar, desempilha e
 * sincroniza de novo: nenhum painel fantasma (modo preso, mouse solto, sem cartão) e o erro segue adiante.
 * `false`: a pilha está cheia, nada foi sincronizado nem construído.
 */
export function openPanel(stack: PanelStack, panel: Panel, sync: () => void, build: () => void): boolean {
  if (!stack.push(panel)) return false;
  sync();
  try {
    build();
  } catch (error) {
    stack.pop();
    sync();
    throw error;
  }
  return true;
}

/**
 * Fechar por arrasto no toque (controles R15): o dedo pousa no topo do painel (os primeiros `topPx`) e desce ao menos
 * `closePx`, mais para baixo que para o lado. O painel de foco tem o próprio arrasto no palco (`interaction/focusPanel.ts`).
 */
export const SWIPE = { closePx: 80, topPx: 96 } as const;

export type SwipeDown = {
  /** O dedo pousou em (`x`, `y`); `panelTop` é o topo do painel nas mesmas coordenadas. */
  start(x: number, y: number, panelTop: number): void;
  /** O dedo levantou: `true` = fecha. */
  end(x: number, y: number): boolean;
  cancel(): void;
};

export function createSwipeDown(): SwipeDown {
  let from: { x: number; y: number } | null = null;
  return {
    start(x, y, panelTop) {
      from = y - panelTop <= SWIPE.topPx ? { x, y } : null;
    },
    end(x, y) {
      const f = from;
      from = null;
      return !!f && y - f.y >= SWIPE.closePx && y - f.y > Math.abs(x - f.x);
    },
    cancel() {
      from = null;
    },
  };
}
