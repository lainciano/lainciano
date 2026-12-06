import { FOV_STEPS_H, horizontalSetting, verticalFromHorizontal } from "../runtime/fov";
import { DEFAULT_SETTINGS } from "../save/defaults";
import type { Settings } from "../save/schema";

/**
 * Menu do celular de 2005 (T11), lógica pura: telas, linhas, navegação (cima, baixo, ok, voltar, escolher por clique)
 * e o efeito de cada escolha. Sem DOM nem three: a sessão guarda o estado e aplica o efeito (gravar os ajustes,
 * abrir o documento, ir a um lugar, sair do jogo); a casca desenha as linhas com os rótulos que descem por props.
 *
 * - `menu`: mensagens, itens, mapa (desabilitado sem o item `mapa`), arquivo, ajustes. Voltar no menu fecha.
 * - Listas (mensagens, itens, mapa, arquivo): ok numa mensagem ou num item mostra o detalhe (voltar devolve à lista
 *   no mesmo item); ok num documento pede a leitura (o leitor abre por cima e, ao fechar, o celular está aqui de
 *   novo, na mesma tela e item); ok num lugar do mapa leva até ele e fecha.
 * - `ajustes` (controles §5.4): ok avança o valor (dando a volta) e devolve os ajustes inteiros (o save funde
 *   `settings` por substituição); esquerda e direita voltam e avançam um degrau (as faixas param nas pontas, as
 *   escolhas giram). "restaurar padrão" devolve os padrões; "modo leitura" e "sair do jogo" fecham.
 * - Cima/baixo dão a volta. O efeito vale só para o passo que o criou.
 */

export type PhoneScreen = "menu" | "mensagens" | "itens" | "mapa" | "arquivo" | "ajustes";

export type PhoneMessage = { id: string; from: string; at: string; text: string; read: boolean };
export type PhoneItem = { id: string; name: string; desc: string };
export type PhoneDoc = { id: string; title: string };
export type PhonePlace = { id: string; name: string; here: boolean };

export type PhoneData = {
  messages: PhoneMessage[];
  items: PhoneItem[];
  docs: PhoneDoc[];
  places: PhonePlace[];
  hasMap: boolean;
  settings: Settings;
};

export type SettingKey =
  | "volume"
  | "fov"
  | "quality"
  | "motion"
  | "bob"
  | "inertia"
  | "sensitivity"
  | "touchSensitivity"
  | "invertY"
  | "holdMode"
  | "sprintMode"
  | "keyPreset"
  | "bigReticle"
  | "scares"
  | "subtitles";

export type PhoneEffect =
  | { kind: "settings"; settings: Settings }
  | { kind: "read"; doc: string }
  | { kind: "readMessage"; id: string }
  | { kind: "goTo"; place: string }
  | { kind: "reading" }
  | { kind: "exit" };

export type PhoneState = {
  screen: PhoneScreen;
  index: number;
  /** Mensagem ou item aberto (detalhe) dentro de `mensagens`/`itens`. */
  detail: string | null;
  closed: boolean;
  data: PhoneData;
  effect: PhoneEffect | null;
};

export type PhoneAction = { type: "up" | "down" | "left" | "right" | "ok" | "back" } | { type: "select"; index: number };

export type PhoneRow =
  | { id: Exclude<PhoneScreen, "menu">; kind: "screen"; disabled?: boolean; count?: number }
  | { id: `msg:${string}`; kind: "message"; target: string }
  | { id: `item:${string}`; kind: "item"; target: string }
  | { id: `doc:${string}`; kind: "doc"; target: string }
  | { id: `place:${string}`; kind: "place"; target: string }
  | { id: SettingKey; kind: "setting"; value: Settings[SettingKey] }
  | { id: "restore"; kind: "restore" }
  | { id: "reading"; kind: "reading" }
  | { id: "exit"; kind: "exit" };

const MENU: Exclude<PhoneScreen, "menu">[] = ["mensagens", "itens", "mapa", "arquivo", "ajustes"];
/** Os ajustes na ordem da §5.4: som, imagem, movimento, controles, mira maior (o resto de "texto" é da V0.8.1), sustos. */
const SETTINGS: SettingKey[] = ["volume", "fov", "quality", "motion", "bob", "inertia", "sensitivity", "touchSensitivity", "invertY", "holdMode", "sprintMode", "keyPreset", "bigReticle", "scares", "subtitles"];
const ACTIONS: PhoneRow[] = [
  { id: "restore", kind: "restore" },
  { id: "reading", kind: "reading" },
  { id: "exit", kind: "exit" },
];

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => (from + i) / 10);
const BOOL = [true, false] as const;

/** Degraus de cada ajuste (o FOV em graus horizontais de 16:9; o save guarda o vertical). */
export const SETTING_STEPS: Record<SettingKey, readonly Settings[SettingKey][]> = {
  volume: range(0, 10),
  fov: FOV_STEPS_H,
  quality: ["auto", "alto", "medio", "baixo"],
  motion: ["system", "full", "reduced"],
  bob: BOOL,
  inertia: BOOL,
  /** 0,3 a 3,0 de 0,1 em 0,1 (controles R6). */
  sensitivity: range(3, 30),
  /** 0,5 a 2,0 (controles R8). */
  touchSensitivity: range(5, 20),
  invertY: BOOL,
  holdMode: ["hold", "toggle"],
  sprintMode: ["hold", "toggle"],
  keyPreset: ["wasd", "arrows"],
  bigReticle: BOOL,
  scares: BOOL,
  subtitles: BOOL,
};

/** Faixas: ← e → param nas pontas (as outras são escolhas e giram). */
const RANGES: ReadonlySet<SettingKey> = new Set<SettingKey>(["volume", "fov", "sensitivity", "touchSensitivity"]);

const read = (s: Settings, key: SettingKey): Settings[SettingKey] => (key === "fov" ? horizontalSetting(s.fov) : s[key]);
const write = (s: Settings, key: SettingKey, v: Settings[SettingKey]): Settings => ({ ...s, [key]: key === "fov" ? verticalFromHorizontal(v as number) : v });

/** Um degrau para trás ou para a frente numa faixa, parando na ponta (um valor fora da grade vai ao vizinho). */
function rangeStep(steps: readonly number[], current: number, dir: -1 | 1): number {
  const next = dir > 0 ? steps.find((v) => v > current + 1e-9) : steps.findLast((v) => v < current - 1e-9);
  return next ?? steps[dir > 0 ? steps.length - 1 : 0];
}

function turned(steps: readonly Settings[SettingKey][], current: Settings[SettingKey], dir: -1 | 1): Settings[SettingKey] {
  const i = steps.indexOf(current);
  return steps[i < 0 ? 0 : (i + dir + steps.length) % steps.length];
}

/** ← e →: volta ou avança um ajuste; na ponta de uma faixa devolve os mesmos ajustes. */
export function stepSetting(s: Settings, key: SettingKey, dir: -1 | 1): Settings {
  const current = read(s, key);
  const steps = SETTING_STEPS[key];
  const next = RANGES.has(key) ? rangeStep(steps as readonly number[], current as number, dir) : turned(steps, current, dir);
  return next === current ? s : write(s, key, next);
}

/** ok: avança dando a volta e devolve os ajustes inteiros (valor completo para o `save.patch`). */
export function cycleSetting(s: Settings, key: SettingKey): Settings {
  const current = read(s, key);
  const steps = SETTING_STEPS[key];
  if (!RANGES.has(key)) return write(s, key, turned(steps, current, 1));
  return write(s, key, (steps as readonly number[]).find((v) => v > (current as number) + 1e-9) ?? steps[0]);
}

export function openPhone(data: PhoneData): PhoneState {
  return { screen: "menu", index: 0, detail: null, closed: false, data, effect: null };
}

/** Linhas da tela em vigor (vazio num detalhe). */
export function phoneRows(s: PhoneState): PhoneRow[] {
  const d = s.data;
  if (s.detail) return [];
  switch (s.screen) {
    case "menu":
      return MENU.map((id) => {
        const count = id === "mensagens" ? d.messages.filter((m) => !m.read).length : id === "itens" ? d.items.length : id === "arquivo" ? d.docs.length : undefined;
        return { id, kind: "screen", ...(id === "mapa" && !d.hasMap ? { disabled: true } : {}), ...(count !== undefined ? { count } : {}) };
      });
    case "mensagens":
      return d.messages.map((m) => ({ id: `msg:${m.id}`, kind: "message", target: m.id }));
    case "itens":
      return d.items.map((i) => ({ id: `item:${i.id}`, kind: "item", target: i.id }));
    case "arquivo":
      return d.docs.map((doc) => ({ id: `doc:${doc.id}`, kind: "doc", target: doc.id }));
    case "mapa":
      return d.places.filter((p) => !p.here).map((p) => ({ id: `place:${p.id}`, kind: "place", target: p.id }));
    case "ajustes":
      return [...SETTINGS.map((id): PhoneRow => ({ id, kind: "setting", value: d.settings[id] })), ...ACTIONS];
  }
}

const wrap = (i: number, n: number) => (n === 0 ? 0 : ((i % n) + n) % n);

const withSettings = (s: PhoneState, settings: Settings): PhoneState => ({ ...s, data: { ...s.data, settings }, effect: { kind: "settings", settings } });

function ok(s: PhoneState): PhoneState {
  const rows = phoneRows(s);
  const row = rows[s.index];
  if (!row) return s;
  switch (row.kind) {
    case "screen":
      return row.disabled ? s : { ...s, screen: row.id, index: 0, detail: null };
    case "message":
      return { ...s, detail: row.target, effect: { kind: "readMessage", id: row.target } };
    case "item":
      return { ...s, detail: row.target };
    case "doc":
      return { ...s, effect: { kind: "read", doc: row.target } };
    case "place":
      return { ...s, closed: true, effect: { kind: "goTo", place: row.target } };
    case "setting":
      return withSettings(s, cycleSetting(s.data.settings, row.id));
    case "restore":
      return withSettings(s, { ...DEFAULT_SETTINGS });
    case "reading":
      return { ...s, closed: true, effect: { kind: "reading" } };
    case "exit":
      return { ...s, closed: true, effect: { kind: "exit" } };
  }
}

export function phoneReducer(state: PhoneState, a: PhoneAction): PhoneState {
  const s: PhoneState = state.effect ? { ...state, effect: null } : state;
  if (s.closed) return s;
  const n = phoneRows(s).length;
  switch (a.type) {
    case "up":
      return n ? { ...s, index: wrap(s.index - 1, n) } : s;
    case "down":
      return n ? { ...s, index: wrap(s.index + 1, n) } : s;
    case "left":
    case "right": {
      const dir = a.type === "left" ? -1 : 1;
      const row = phoneRows(s)[s.index];
      // fora de um ajuste, os lados andam na lista como cima e baixo
      if (row?.kind !== "setting") return n ? { ...s, index: wrap(s.index + dir, n) } : s;
      const settings = stepSetting(s.data.settings, row.id, dir);
      return settings === s.data.settings ? s : withSettings(s, settings);
    }
    case "ok":
      return ok(s);
    case "select":
      return a.index >= 0 && a.index < n ? ok({ ...s, index: a.index }) : s;
    case "back":
      if (s.detail) return { ...s, detail: null };
      if (s.screen === "menu") return { ...s, closed: true };
      return { ...s, screen: "menu", index: MENU.indexOf(s.screen), detail: null };
  }
}

/** Dados novos com o celular aberto (um documento lido, um item pego): mesma tela, índice dentro da lista. */
export function withData(s: PhoneState, data: PhoneData): PhoneState {
  let next: PhoneState = { ...s, data };
  if (next.detail) {
    const gone = next.screen === "mensagens" ? !data.messages.some((m) => m.id === next.detail) : next.screen === "itens" ? !data.items.some((i) => i.id === next.detail) : true;
    if (gone) next = { ...next, detail: null };
  }
  const n = phoneRows(next).length;
  return { ...next, index: n === 0 ? 0 : Math.min(next.index, n - 1) };
}
