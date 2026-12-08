import { useSyncExternalStore } from "react";

export type EntradaSource = "boot" | "console";
export type CloseReason = "site" | "game" | "skip";

type State = { open: boolean; source: EntradaSource | null };

let state: State = { open: false, source: null };
const listeners = new Set<() => void>();
const closeListeners = new Set<(reason: CloseReason) => void>();

function emit() {
  for (const listener of [...listeners]) listener();
}

/** Estado aberto/fechado da entrada (o computador da portaria). Não toca DOM nem som: só guarda e avisa. */
export const entradaStore = {
  isOpen: () => state.open,
  getSource: () => state.source,
  open(source: EntradaSource): boolean {
    if (state.open) return false;
    state = { open: true, source };
    emit();
    return true;
  },
  close(reason: CloseReason): boolean {
    if (!state.open) return false;
    state = { open: false, source: null };
    emit();
    for (const listener of [...closeListeners]) listener(reason);
    return true;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  onClose(listener: (reason: CloseReason) => void): () => void {
    closeListeners.add(listener);
    return () => {
      closeListeners.delete(listener);
    };
  },
};

export function useEntradaOpen(): boolean {
  return useSyncExternalStore(entradaStore.subscribe, entradaStore.isOpen, () => false);
}
