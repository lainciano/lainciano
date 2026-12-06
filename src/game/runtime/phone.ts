import { isRelease, type Action } from "../input/actions";
import type { InputBinding } from "../input/adapters";
import type { Doc, LayerInstance } from "../layers/types";
import type { Player } from "../player/controller";
import { ITEMS } from "../items";
import type { SaveV1, Settings } from "../save/schema";
import type { SaveApi } from "../save/store";
import { openPhone, phoneReducer, type PhoneAction, type PhoneData, type PhoneState } from "../shell/phone-menu";
import { openPanel } from "../shell/panelStack";
import { ITEM_NAMES } from "../shell/strings";
import type { Panels } from "./panels";

/**
 * O menu de pausa na sessão (T4: o celular de 2005 saiu; o menu dele ficou como painel de tela até o computador da
 * portaria, no T5). Abre e fecha pela pilha de painéis, guarda o estado do menu (`phone-menu.ts`) e aplica o efeito
 * de cada passo na hora (ajustes gravados e aplicados, documento aberto por cima com `returnTo: "phone"`, ir a um
 * lugar, sair do jogo). O painel é DOM, no centro da tela: não há mais aparelho na mão nem tela 3D a acompanhar.
 */

/** Retângulo de tela (px) de onde o leitor "sai" ao abrir um documento do menu. */
export type PhoneRect = { x: number; y: number; w: number; h: number; angle: number };
/** Conteúdo do painel: o estado do menu (`lcd` fica sempre ligado: não há mais tampa a abrir). */
export type PhoneView = { state: PhoneState; lcd: boolean };

export type PhoneUi = {
  phone(view: PhoneView | null): void;
  /** Ajustes mudaram (legendas, por exemplo, são da casca). */
  settings(s: Settings): void;
  /** "modo leitura" nos ajustes: liga o modo leitura do site (o `exit` vem em seguida). */
  reading(): void;
  exit(): void;
};

export type PhoneDeps = {
  panels: Panels;
  ui: PhoneUi;
  save: SaveApi;
  player(): Pick<Player, "place" | "goTo" | "apply"> | null;
  input(): Pick<InputBinding, "panelOpened"> | null;
  layer(): LayerInstance | null;
  /** Chegou ao lugar escolhido na lista do celular. */
  arrived?(): void;
  applySettings(s: Settings): void;
};

export type PhoneFlow = {
  /** Tab andando: abre (só sem outro painel). */
  open(): boolean;
  /** Fecha (Tab, botão). Devolve se a pilha esvaziou. */
  close(): { closed: boolean; emptied: boolean };
  /** Um passo do menu (teclas da casca, clique numa linha). */
  nav(a: PhoneAction): { closed: boolean; emptied: boolean };
  /** Ação do adaptador com o celular no topo (E/⌫ voltam, Tab fecha, soltar chega ao jogador). */
  handle(a: Action): { closed: boolean; emptied: boolean };
  state(): PhoneState | null;
};

export const readFlag = (id: string) => `lido:${id}`;
export const smsFlag = (id: string) => `sms:${id}`;

/** Dados do celular a partir do save e do catálogo da camada (mensagens: nenhuma camada da 1A manda ainda). */
export function phoneData(save: SaveV1, layer: LayerInstance | null, here: string | null): PhoneData {
  const docs = layer?.catalog?.docs ?? [];
  const items = { ...ITEMS, ...layer?.catalog?.items };
  const places = layer
    ? Object.values(layer.places.places)
        .filter((p) => !p.hidden && !(p.locked && p.locked(save)))
        .map((p) => ({ id: p.id, name: p.name, here: p.id === here }))
    : [];
  return {
    messages: (layer?.catalog?.messages?.(save) ?? []).map((m) => ({ ...m, read: save.flags[smsFlag(m.id)] === true })),
    items: save.items.map((id) => ({ id, name: items[id]?.name ?? ITEM_NAMES[id] ?? id, desc: items[id]?.desc ?? "" })),
    docs: docs.filter((d) => save.flags[readFlag(d.id)] === true).map((d) => ({ id: d.id, title: d.title })),
    places,
    hasMap: save.items.includes("mapa"),
    settings: save.settings,
  };
}

const NOTHING = { closed: false, emptied: false } as const;

export function createPhoneFlow(d: PhoneDeps): PhoneFlow {
  const { panels } = d;
  let state: PhoneState | null = null;
  const data = () => phoneData(d.save.get(), d.layer(), d.player()?.place ?? null);
  const show = () => {
    if (state) d.ui.phone({ state, lcd: true });
  };
  const onTop = () => panels.stack.top()?.mode === "phone";

  const close = () => {
    if (!onTop()) return { ...NOTHING };
    panels.stack.pop();
    panels.sync();
    state = null;
    d.ui.phone(null);
    return { closed: true, emptied: panels.stack.size() === 0 };
  };

  const docById = (id: string): Doc | undefined => d.layer()?.catalog?.docs?.find((doc) => doc.id === id);

  /** Aplica um passo (reducer + efeito). */
  const nav = (a: PhoneAction) => {
    if (!state || !onTop()) return { ...NOTHING };
    state = phoneReducer(state, a);
    const effect = state.effect;
    if (effect?.kind === "settings") {
      d.save.patch({ settings: effect.settings });
      d.applySettings(effect.settings);
      d.ui.settings(effect.settings);
    } else if (effect?.kind === "readMessage") {
      d.save.patch({ flags: { [smsFlag(effect.id)]: true } });
    }
    if (state.closed) {
      const out = close();
      if (effect?.kind === "goTo") void Promise.resolve(d.player()?.goTo(effect.place)).then((ok) => ok && d.arrived?.());
      if (effect?.kind === "reading") d.ui.reading();
      if (effect?.kind === "reading" || effect?.kind === "exit") d.ui.exit();
      return out;
    }
    show();
    if (effect?.kind === "read") {
      const doc = docById(effect.doc);
      if (doc) panels.openReader(doc, { returnTo: "phone" });
    }
    return { ...NOTHING };
  };

  return {
    open() {
      const player = d.player();
      if (!player || panels.stack.size() > 0) return false;
      if (d.layer()?.phoneReady?.(d.save.get()) === false) return false;
      const next = openPhone(data());
      openPanel(panels.stack, { mode: "phone" }, panels.sync, () => {
        state = next;
        show();
      });
      d.input()?.panelOpened();
      return true;
    },
    close,
    nav,
    handle(a) {
      if (a.type === "back") return nav({ type: "back" });
      if (a.type === "nav") {
        if (a.dy !== 0) return nav({ type: a.dy > 0 ? "up" : "down" });
        return a.dx === 0 ? { ...NOTHING } : nav({ type: a.dx < 0 ? "left" : "right" });
      }
      if (a.type === "interact" && a.down) return nav({ type: "ok" });
      if (a.type === "phone") return close();
      if (isRelease(a)) d.player()?.apply(a);
      return { ...NOTHING };
    },
    state: () => state,
  };
}
