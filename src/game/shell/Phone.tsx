"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { GameLabels } from "../labels";
import type { PhoneRect, PhoneView } from "../runtime/phone";
import { phoneRows, type PhoneAction, type PhoneRow, type PhoneState } from "./phone-menu";
import { SETTING_NAMES, SETTING_VALUES, STRINGS } from "./strings";
import { horizontalSetting } from "../runtime/fov";
import { useSwipeClose } from "./useSwipeClose";

type Labels = GameLabels["phone"];

/**
 * Tela do celular de 2005 (T11): o LCD é DOM por cima da tela do modelo 3D (como no protótipo 7, `.phone`/`.lcd-*`),
 * posicionado onde a sessão diz que a tela do aparelho está (`view.rect`, em px; null abrindo e fechando, e então
 * só o aparelho aparece). Controlado: o estado do menu é da sessão (`phone-menu.ts`); aqui só se desenha e se
 * repassam os gestos: setas e WASD sobem e descem e Enter escolhe (adaptador de entrada: `nav`/`interact`; Enter/espaço no botão marcado é o clique nativo) e o toque escolhe; E,
 * ⌫ e o botão direito voltam (E/⌫ chegam pelo adaptador, o direito por aqui); Tab fecha (adaptador).
 *
 * Sair do jogo está sempre à vista aqui (controles R18); no toque há também o "fechar" e o arrasto para baixo a partir
 * do topo do LCD (R15).
 *
 * `<dialog>` modal: o resto da casca fica inerte e o foco fica preso no LCD (o item marcado tem o foco, como um
 * menu de verdade). Um documento aberto do Arquivo vem por cima (o leitor, outro modal); ao fechar, o LCD volta
 * "desgirando" da tela cheia para a mão (movimento reduzido: corte direto) e o foco volta ao mesmo item.
 */
export default function Phone({
  view,
  labels,
  covered,
  reduced,
  rect,
  onRect,
  onNav,
  coarse,
  onClose,
  onExit,
}: {
  view: PhoneView;
  coarse: boolean;
  /** Fecha o celular inteiro (botão e arrasto do toque). */
  onClose: () => void;
  onExit: () => void;
  /** Onde a tela do aparelho está agora (lido ao montar o LCD). */
  rect: () => PhoneRect | null;
  /** Registra quem escreve a posição do LCD direto no elemento, quadro a quadro (sem renderizar). */
  onRect: (sink: ((r: PhoneRect | null) => void) | null) => void;
  labels: Labels;
  /** O leitor está por cima (documento aberto do Arquivo). */
  covered: boolean;
  reduced: boolean;
  onNav: (a: PhoneAction) => void;
}) {
  const { state, lcd } = view;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lcdRef = useRef<HTMLDivElement>(null);
  const rows = phoneRows(state);
  const hasRect = lcd;
  // o valor marcado pode quebrar em duas linhas e a linha crescer: a lista rola de novo
  const marked = rows[state.index];
  const markedValue = marked?.kind === "setting" ? marked.value : null;

  // "−" e "+" no lugar do rótulo das teclas, com um ajuste marcado
  const stepping = !state.detail && rows[state.index]?.kind === "setting";

  // posição do LCD: escrita no elemento (estilo e variáveis), fora do React, antes da pintura (o LCD nasce escondido
  // e só aparece posicionado: nada de um quadro no canto da tela)
  useLayoutEffect(() => {
    const write = (r: PhoneRect | null) => {
      const el = lcdRef.current;
      if (el && r) placeLcd(el, r, coarse);
    };
    onRect(write);
    write(rect());
    return () => onRect(null);
  }, [onRect, rect, lcd, coarse]);

  // Abre modal (o resto fica inerte); ao desmontar, fecha.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }
    dialog.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  // Voltando de um documento: o LCD sai da tela cheia girada e encolhe até a mão. Só na troca (coberto → livre).
  const [returning, setReturning] = useState(false);
  const [wasCovered, setWasCovered] = useState(covered);
  if (wasCovered !== covered) {
    setWasCovered(covered);
    if (!covered && !reduced && lcd) setReturning(true);
  }

  // O foco segue o item marcado (e volta a ele quando o leitor de cima fecha); sem LCD ainda, fica no diálogo.
  useEffect(() => {
    if (covered) return;
    const lcd = lcdRef.current;
    const target = lcd?.querySelector<HTMLElement>(`[data-lcd-row="${state.index}"]`) ?? lcd?.querySelector<HTMLElement>("[data-lcd-soft] button");
    (target ?? dialogRef.current)?.focus({ preventScroll: true });
    // a lista rola dentro do LCD, sem mexer em mais nada (`scrollIntoView` rolaria o diálogo também)
    const body = lcd?.querySelector<HTMLElement>("[data-lcd-body]");
    if (body && target && body.contains(target)) keepInView(body, target, state.index === 0);
  }, [state.index, state.screen, state.detail, markedValue, covered, hasRect]);

  // Setas, WASD e Enter chegam como ações do adaptador de entrada (keymap → `nav`/`interact`), não por keydown aqui.

  const swipe = useSwipeClose(onClose);

  // O botão direito volta (o diálogo cobre o palco, que é quem o ouviria).
  const onPointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    if (e.button !== 2) return;
    e.preventDefault();
    onNav({ type: "back" });
  };

  return (
    <dialog
      ref={dialogRef}
      data-game-phone
      aria-label={labels.name}
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onContextMenu={(e) => e.preventDefault()}
      // O Esc é do navegador: o diálogo nativo fecharia sozinho; aqui vale como voltar (tolerância, sem rótulo).
      onCancel={(e) => {
        e.preventDefault();
        onNav({ type: "back" });
      }}
    >
      {lcd && (
        <div ref={lcdRef} {...swipe} data-phone-lcd data-returning={returning ? "" : undefined} onAnimationEnd={() => setReturning(false)}>
          <div data-lcd-bar aria-hidden="true">
            <span>▂▄▆ {labels.network}</span>
            <span>{clock()}</span>
            <span>▮▮▯</span>
          </div>
          <div data-lcd-body data-lenis-prevent>
            <Screen state={state} rows={rows} labels={labels} onNav={onNav} />
          </div>
          <div data-lcd-soft>
            {/* no toque, num ajuste, a própria linha é o ok: sobra lugar para o "−" e o "+" */}
            {!(coarse && stepping) && (
              <button type="button" className="focus-ring" onClick={() => onNav({ type: "ok" })} disabled={rows.length === 0}>
                {labels.ok}
              </button>
            )}
            {/* num ajuste, um degrau para cada lado também por clique ou toque (a linha só avança) */}
            {stepping ? (
              <span data-lcd-step>
                <button type="button" className="focus-ring" aria-label={STRINGS.less} onClick={() => onNav({ type: "left" })}>
                  −
                </button>
                <button type="button" className="focus-ring" aria-label={STRINGS.more} onClick={() => onNav({ type: "right" })}>
                  +
                </button>
              </span>
            ) : (
              <span data-lcd-hint aria-hidden="true">
                {labels.keys}
              </span>
            )}
            <button type="button" className="focus-ring" onClick={() => onNav({ type: "back" })}>
              {state.screen === "menu" && !state.detail ? labels.close : labels.back}
            </button>
          </div>
        </div>
      )}
      <button type="button" data-phone-exit className="focus-ring" onClick={onExit}>
        {labels.exit}
      </button>
      {coarse && (
        <button type="button" data-phone-close className="focus-ring" onClick={onClose}>
          {labels.close}
        </button>
      )}
    </dialog>
  );
}

const clock = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Menor LCD no toque, em px: cabem a linha mais longa em duas e a barra com "−", "+" e "voltar". */
const TOUCH_LCD = { w: 184, h: 232 };

/** Onde o LCD fica (a tela do aparelho) e de onde ele volta (a tela cheia girada): estilo e variáveis do CSS. */
function placeLcd(el: HTMLElement, rect: PhoneRect, touch: boolean) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // tela cheia girada: o lado comprido do LCD ocupa a largura da janela
  // no toque o LCD tem um tamanho mínimo (celular deitado: a tela do aparelho é pequena demais para 14 px e
  // botões de 48), crescendo do centro dela sem sair da janela
  const w = touch ? Math.max(rect.w, TOUCH_LCD.w) : rect.w;
  const h = touch ? Math.max(rect.h, TOUCH_LCD.h) : rect.h;
  const zoom = Math.max(vw / h, vh / w);
  const st = el.style;
  el.dataset.placed = "";
  st.left = `${rect.x - w / 2}px`;
  st.top = `${Math.max(0, Math.min(vh - h, rect.y - h / 2))}px`;
  st.width = `${w}px`;
  st.height = `${h}px`;
  st.setProperty("--lcd-rot", `${rect.angle}rad`);
  // piso de 12 px (14 a 20 no toque): o LCD lê mesmo em janela baixa (a tela também sobe no quadro, ver runtime/phone.ts)
  const [min, max] = touch ? [14, 20] : [12, 18];
  st.setProperty("--lcd-fs", `${Math.min(max, Math.max(min, h / 15))}px`);
  st.setProperty("--lcd-from-x", `${vw / 2 - rect.x}px`);
  st.setProperty("--lcd-from-y", `${vh / 2 - rect.y}px`);
  st.setProperty("--lcd-from-zoom", `${zoom}`);
}

function settingValue(row: Extract<PhoneRow, { kind: "setting" }>, labels: Labels): string {
  const v = row.value;
  if (typeof v === "boolean") return v ? labels.yes : labels.no;
  if (row.id === "volume") return `${Math.round(Number(v) * 100)}%`;
  if (row.id === "fov") return `${horizontalSetting(Number(v))}°`;
  if (row.id === "sensitivity" || row.id === "touchSensitivity") return `${v}×`;
  if (Object.hasOwn(SETTING_VALUES, row.id)) return (SETTING_VALUES[row.id as keyof typeof SETTING_VALUES] as Record<string, string>)[String(v)];
  if (v === "auto") return labels.auto;
  return String(v);
}

/** Rola só a lista do LCD até a linha marcada (na 1ª, até o título). */
function keepInView(body: HTMLElement, row: HTMLElement, first: boolean) {
  const top = row.offsetTop - body.offsetTop;
  if (first) body.scrollTop = 0;
  else if (top < body.scrollTop) body.scrollTop = top;
  else if (top + row.offsetHeight > body.scrollTop + body.clientHeight) body.scrollTop = top + row.offsetHeight - body.clientHeight;
}

function rowText(row: PhoneRow, state: PhoneState, labels: Labels): { label: string; right?: string } {
  const d = state.data;
  switch (row.kind) {
    case "screen":
      return { label: labels[row.id], right: row.disabled ? "—" : row.count ? String(row.count) : undefined };
    case "message": {
      const m = d.messages.find((x) => x.id === row.target);
      const text = m ? (m.text.length > 18 ? `${m.text.slice(0, 18)}…` : m.text) : row.target;
      return { label: `${m && !m.read ? "● " : ""}${text}`, right: m?.at };
    }
    case "item":
      return { label: d.items.find((x) => x.id === row.target)?.name ?? row.target };
    case "doc":
      return { label: d.docs.find((x) => x.id === row.target)?.title ?? row.target };
    case "place":
      return { label: labels.goTo.replace("{name}", d.places.find((x) => x.id === row.target)?.name ?? row.target) };
    case "setting":
      return { label: { ...labels, ...SETTING_NAMES }[row.id], right: settingValue(row, labels) };
    case "restore":
    case "reading":
      return { label: SETTING_NAMES[row.id] };
    case "exit":
      return { label: labels.exit };
  }
}

function Screen({ state, rows, labels, onNav }: { state: PhoneState; rows: PhoneRow[]; labels: Labels; onNav: (a: PhoneAction) => void }) {
  const d = state.data;
  if (state.detail && state.screen === "mensagens") {
    const m = d.messages.find((x) => x.id === state.detail);
    return (
      <>
        <div data-lcd-title>{labels.message}</div>
        {m && <div data-lcd-from>{`${m.from} · ${m.at}`}</div>}
        {m && <div data-lcd-text>{m.text}</div>}
      </>
    );
  }
  if (state.detail && state.screen === "itens") {
    const it = d.items.find((x) => x.id === state.detail);
    return (
      <>
        <div data-lcd-title>{it?.name ?? state.detail}</div>
        {it?.desc && <div data-lcd-text>{it.desc}</div>}
      </>
    );
  }
  const empty = { menu: "", mensagens: labels.noMessages, itens: labels.noItems, mapa: labels.noPlaces, arquivo: labels.noDocs, ajustes: "" }[state.screen];
  return (
    <>
      <div data-lcd-title>{labels[state.screen]}</div>
      {rows.length === 0 && empty && <div data-lcd-text>{empty}</div>}
      {rows.length > 0 && (
      <div role="menu" aria-label={labels[state.screen]}>
      {rows.map((row, i) => {
        const { label, right } = rowText(row, state, labels);
        const disabled = row.kind === "screen" && row.disabled;
        const toggle = row.kind === "setting" && typeof row.value === "boolean";
        return (
          <button
            key={row.id}
            type="button"
            className="focus-ring"
            data-lcd-row={i}
            data-row-id={row.id}
            data-selected={i === state.index ? "" : undefined}
            aria-disabled={disabled ? "true" : undefined}
            aria-current={i === state.index ? "true" : undefined}
            role={toggle ? "menuitemcheckbox" : "menuitem"}
            aria-checked={toggle ? row.value === true : undefined}
            tabIndex={i === state.index ? 0 : -1}
            onClick={() => onNav({ type: "select", index: i })}
          >
            <span>{label}</span>
            {right && <span data-lcd-right>{right}</span>}
          </button>
        );
      })}
      </div>
      )}
    </>
  );
}
