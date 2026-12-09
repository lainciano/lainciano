import { useSyncExternalStore } from "react";
import { STORAGE_KEYS } from "@/interaction/boot";
import { getRelic, type RelicId } from "./catalog";
import { EMPTY_STATE, attachTicket, dropTicket, markRecorded, parseRelicState, startRun, unlockRelic, type RelicState } from "./state";

type UnlockListener = (relic: ReturnType<typeof getRelic>, state: RelicState, becamePlatinum: boolean) => void;

let state: RelicState = EMPTY_STATE;
let hydrated = false;
const listeners = new Set<() => void>();
const unlockListeners = new Set<UnlockListener>();

function newRunId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEYS.relics, JSON.stringify(state));
  } catch {}
}

function emit() {
  listeners.forEach((listener) => listener());
}

export const relicStore = {
  hydrate() {
    if (hydrated || typeof window === "undefined") return;
    hydrated = true;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(STORAGE_KEYS.relics);
      state = parseRelicState(raw);
    } catch {
      state = EMPTY_STATE;
    }
    if (state.startedAt === null) {
      state = startRun(state, newRunId(), Date.now());
      persist();
    } else if (raw !== null && JSON.stringify(state) !== raw) {
      persist(); // a leitura migrou algo (relíquia que saiu do catálogo, platina derivada): grava uma vez, para o tempo não andar a cada carga
    }
    emit();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot(): RelicState {
    return state;
  },
  unlock(id: RelicId) {
    this.hydrate(); // nunca gravar por cima do progresso salvo antes de lê-lo
    const result = unlockRelic(state, id, Date.now());
    if (!result.isNew) return;
    state = result.state;
    persist();
    emit();
    const relic = getRelic(id);
    unlockListeners.forEach((listener) => listener(relic, state, result.becamePlatinum));
  },
  attachTicket(ticket: { runId: string; issuedAt: number; token: string }) {
    this.hydrate();
    const next = attachTicket(state, ticket);
    if (next === state) return;
    state = next;
    persist();
    emit();
  },
  dropTicket() {
    this.hydrate();
    const next = dropTicket(state);
    if (next === state) return;
    state = next;
    persist();
    emit();
  },
  markRecorded(position: number) {
    this.hydrate();
    state = markRecorded(state, position);
    persist();
    emit();
  },
  onUnlock(listener: UnlockListener) {
    unlockListeners.add(listener);
    return () => {
      unlockListeners.delete(listener);
    };
  },
};

export function useRelics(): RelicState {
  return useSyncExternalStore(relicStore.subscribe, relicStore.getSnapshot, () => EMPTY_STATE);
}
