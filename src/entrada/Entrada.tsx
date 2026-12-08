"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { gameStore } from "@/game/activation";
import { ENTRADA_SEEN_KEY } from "@/interaction/boot";
import { ambienceDirector } from "@/interaction/sound/ambience";
import { soundEngine } from "@/interaction/sound/engine";
import { pauseLenis, resumeLenis } from "@/lib/lenis-bridge";
import { entradaStore, type CloseReason } from "./store";

/** Rótulos da entrada: descem do servidor por props (a ilha não importa o copy.ts). */
export type EntradaLabels = {
  dialogTitle: string;
  osLine: string;
  brand: string;
  hint: string;
  site: string;
  siteHint: string;
  play: string;
  playHint: string;
  sound: string;
  fullscreen: string;
  fullscreenExit: string;
  logo: string;
  soon: string;
  back: string;
};

/** A mesma chave da porta do jogo (`src/game/shell/SiteDoor.tsx`): quem entra pelo menu não vê a porta em dobro. */
export const GAME_DOOR_KEY = "lainciano:jogo:porta:v1";
const OWNER = "entrada";
/** Tempo que a logo segura antes de o jogo abrir (cobre o carregamento da casca). */
const LOGO_HOLD_MS = 1600;
const FADE_MS = 700; // = --t-fim do artefato

type Stage = { back(): void; readonly mode: string; dispose(): void };

const serverFalse = () => false;
const noSubscribe = () => () => {};
const canFullscreen = () => typeof document.documentElement.requestFullscreen === "function" && document.fullscreenEnabled;
const isFullscreen = () => document.fullscreenElement !== null;
const onFullscreenChange = (listener: () => void) => {
  document.addEventListener("fullscreenchange", listener);
  return () => document.removeEventListener("fullscreenchange", listener);
};

/**
 * A entrada do site (spec 2026-12-07-entrada-tela-design): o computador da portaria. A casca (diálogo, imagem
 * leve em CSS e os dois botões reais) vem no HTML do servidor e o ENTRADA_BOOT_SCRIPT a abre antes da
 * hidratação; o 3D (`./tela/mount`, cópia do artefato A) chega por `import()` só com o diálogo aberto.
 */
export function Entrada({ labels }: { labels: EntradaLabels }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const activeRef = useRef(false);
  const runRef = useRef(0);
  const timerRef = useRef(0);
  const [soon, setSoon] = useState(false);
  // Tela cheia (pedido do dono, 07/12): só onde o navegador deixa (o iPhone não deixa); vale para o site e o jogo.
  const canFull = useSyncExternalStore(noSubscribe, canFullscreen, serverFalse);
  const full = useSyncExternalStore(onFullscreenChange, isFullscreen, serverFalse);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  const showLogo = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const run = runRef.current;
    window.clearTimeout(timerRef.current);
    if (!gameStore.isEnabled()) return setSoon(true); // beta: sem a chave, a logo e "em breve"
    setSoon(false);
    timerRef.current = window.setTimeout(() => {
      if (run !== runRef.current || dialog.dataset.fim !== "jogo") return;
      try {
        sessionStorage.setItem(GAME_DOOR_KEY, "aberta");
      } catch {}
      entradaStore.close("game");
      gameStore.requestOpen();
    }, LOGO_HOLD_MS);
  };

  const leaveToSite = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const run = runRef.current;
    dialog.dataset.fim = "site";
    window.setTimeout(() => {
      if (run === runRef.current) entradaStore.close("site");
    }, FADE_MS);
  };

  // Sem o 3D (módulo ainda a caminho ou falhou): os botões reais resolvem sozinhos.
  const pick = (which: "site" | "jogo") => {
    if (stageRef.current) return; // o palco cuida (mergulho/recuo)
    const dialog = dialogRef.current;
    if (!dialog || !entradaStore.isOpen()) return;
    if (which === "site") return entradaStore.close("site");
    dialog.dataset.fim = "jogo";
    const logo = dialog.querySelector<HTMLElement>('[data-e="jogo"]');
    if (logo) {
      logo.hidden = false;
      logo.classList.add("on");
    }
    showLogo();
  };

  const back = () => {
    window.clearTimeout(timerRef.current);
    const dialog = dialogRef.current;
    if (stageRef.current || !dialog) return; // com o palco, o `back` dele já está no botão
    const logo = dialog.querySelector<HTMLElement>('[data-e="jogo"]');
    logo?.classList.remove("on");
    if (logo) logo.hidden = true;
    delete dialog.dataset.fim;
  };

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const root = document.documentElement;

    // O boot já abriu o diálogo: avisa o store antes dos efeitos das salas (o prazo do useIntentReady lê
    // isOpen() uma vez só). Esc antes da hidratação fecha o diálogo nativo: vale como pular.
    if (root.dataset.entrada === "open") {
      if (dialog.open) entradaStore.open("boot");
      else delete root.dataset.entrada;
    }

    const activate = () => {
      if (activeRef.current || !entradaStore.isOpen()) return;
      activeRef.current = true;
      const run = ++runRef.current;
      if (!dialog.open) dialog.showModal();
      root.dataset.entrada = "open";
      pauseLenis(OWNER);
      ambienceDirector.hold();
      import("./tela/mount").then(
        ({ mount }) => {
          if (run !== runRef.current || !entradaStore.isOpen() || dialog.dataset.fim) return;
          stageRef.current = mount(dialog, {
            muted: !soundEngine.isEnabled(),
            onSite: leaveToSite,
            onGame: showLogo,
            onSound: (on: boolean) => soundEngine.setEnabled(on),
          });
        },
        () => {}, // o 3D não veio: a imagem leve segue valendo
      );
    };

    const deactivate = (_reason: CloseReason) => {
      if (!activeRef.current) return;
      activeRef.current = false;
      runRef.current += 1;
      window.clearTimeout(timerRef.current);
      stageRef.current?.dispose();
      stageRef.current = null;
      if (dialog.open) dialog.close();
      delete root.dataset.entrada;
      try {
        sessionStorage.setItem(ENTRADA_SEEN_KEY, "1");
      } catch {}
      resumeLenis(OWNER);
      ambienceDirector.release();
      // Volta ao estado de fábrica para uma reabertura pelo console.
      dialog.dataset.fase = "leve";
      delete dialog.dataset.fim;
      delete dialog.dataset.solto;
      dialog.querySelectorAll<HTMLElement>('[data-e="menu"] button').forEach((b) => b.removeAttribute("style"));
      const logo = dialog.querySelector<HTMLElement>('[data-e="jogo"]');
      logo?.classList.remove("on");
      if (logo) logo.hidden = true;
      setSoon(false);
      const main = document.querySelector("main");
      if (main && !main.hasAttribute("tabindex")) main.tabIndex = -1;
      main?.focus({ preventScroll: true });
    };

    // Esc: na logo volta ao menu; no menu vale "ver o site" sem animação (ninguém fica preso).
    const onCancel = (event: Event) => {
      event.preventDefault();
      if (dialog.dataset.fim === "jogo") {
        window.clearTimeout(timerRef.current);
        if (stageRef.current) stageRef.current.back();
        else back();
      } else entradaStore.close("skip");
    };
    const onDialogClose = () => {
      entradaStore.close("skip");
    };
    // F liga e desliga a tela cheia (fora de campos de texto; o menu não tem nenhum).
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "f" || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (!document.fullscreenEnabled) return;
      event.preventDefault();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      else void document.documentElement.requestFullscreen().catch(() => {});
    };

    activate();
    const offOpen = entradaStore.subscribe(activate);
    const offClose = entradaStore.onClose(deactivate);
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onDialogClose);
    dialog.addEventListener("keydown", onKey);
    return () => {
      offOpen();
      offClose();
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onDialogClose);
      dialog.removeEventListener("keydown", onKey);
      window.clearTimeout(timerRef.current);
      stageRef.current?.dispose();
      stageRef.current = null;
      // Desmontar não fecha o store (o StrictMode remonta): só devolve as pausas que esta montagem pegou.
      if (activeRef.current) {
        activeRef.current = false;
        resumeLenis(OWNER);
        ambienceDirector.release();
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      id="entrada"
      className="entrada"
      aria-labelledby="entrada-titulo"
      data-fase="leve"
      data-lenis-prevent
      suppressHydrationWarning
    >
      {/* imagem leve: a mesma composição em CSS puro, já clicável, até o 3D chegar */}
      <div data-e="leve">
        <div className="entrada__monitor">
          <div className="entrada__vidro">
            <p className="entrada__os">{labels.osLine}</p>
            <h2 id="entrada-titulo" className="entrada__ola" aria-label={labels.dialogTitle}>
              {labels.brand}
            </h2>
            <p className="entrada__sub">{labels.hint}</p>
            <nav data-e="menu" aria-label={labels.dialogTitle}>
              <button data-e="b-site" type="button" autoFocus onClick={() => pick("site")}>
                {labels.site}
                <small>{labels.siteHint}</small>
              </button>
              <button data-e="b-jogo" type="button" onClick={() => pick("jogo")}>
                {labels.play}
                <small>{labels.playHint}</small>
              </button>
            </nav>
          </div>
        </div>
      </div>
      <canvas data-e="c" aria-hidden="true" />
      <div data-e="cantos">
        <button data-e="som" type="button" aria-pressed="false" aria-label={labels.sound}>
          <i aria-hidden="true">
            <b />
            <b />
            <b />
            <b />
          </i>
          <span>{labels.sound}</span>
        </button>
        {canFull && (
          <button data-e="tela" type="button" aria-pressed={full} aria-keyshortcuts="F" onClick={toggleFull}>
            <i aria-hidden="true">
              <b />
              <b />
              <b />
              <b />
            </i>
            <span>{full ? labels.fullscreenExit : labels.fullscreen}</span>
          </button>
        )}
      </div>
      <section data-e="jogo" className="entrada__fim" hidden aria-label={labels.logo}>
        <h2>
          <em>{labels.logo}</em>
        </h2>
        <i aria-hidden="true" />
        {soon && <p>{labels.soon}</p>}
        <button className="voltar" type="button" onClick={back}>
          {labels.back}
        </button>
      </section>
    </dialog>
  );
}
