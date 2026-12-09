"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { DOOR_KEY, gameStore } from "@/game/activation";
import { ENTRADA_SEEN_KEY } from "@/interaction/boot";
import { ambienceDirector } from "@/interaction/sound/ambience";
import { soundEngine } from "@/interaction/sound/engine";
import { pauseLenis, resumeLenis } from "@/lib/lenis-bridge";
import { entradaStore, type CloseReason } from "./store";
import { prefetchRoom } from "./tela/prefetch";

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
export const GAME_DOOR_KEY = DOOR_KEY;
const OWNER = "entrada";
/** Tempo mínimo da logo antes de o jogo começar a carregar por baixo dela. */
const LOGO_HOLD_MS = 1200;
/** A logo cobre o carregamento até a sala do jogo estar na tela (`cripta:live`); passado isto, abre assim mesmo. */
const GAME_WAIT_MS = 15000;
/** Saída da logo (letras se afastam, o traço cruza a tela) antes da abertura revelar o jogo. */
const LOGO_OUT_MS = 650;
/** Duração da abertura (o tubo que se abre sobre a Home ou o jogo); = .entrada-abertura no globals.css. */
const OPENING_MS = 1300;

type Stage = { back(): void; readonly mode: string; dispose(): void };

// O 3D é pedido assim que este módulo roda (antes da hidratação), se o boot abriu a entrada: a hidratação da página
// inteira não segura mais o download (pedido do dono, 08/12: o menu de verdade em até 4 s).
let stageModule: Promise<typeof import("./tela/mount")> | null = null;
function loadStage() {
  if (!stageModule) {
    performance.mark("entrada:import");
    stageModule = import("./tela/mount");
    prefetchRoom();
    stageModule.catch(() => (stageModule = null)); // falhou: a próxima abertura tenta de novo
  }
  return stageModule;
}
if (typeof document !== "undefined" && document.documentElement.dataset.entrada === "open") void loadStage().catch(() => {});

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
  const gameRef = useRef(false); // o jogo já foi pedido por baixo da logo
  const [soon, setSoon] = useState(false);
  // Tela cheia (pedido do dono, 07/12): só onde o navegador deixa (o iPhone não deixa); vale para o site e o jogo.
  const canFull = useSyncExternalStore(noSubscribe, canFullscreen, serverFalse);
  const full = useSyncExternalStore(onFullscreenChange, isFullscreen, serverFalse);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  // A abertura (pedido do dono, 08/12): fora do diálogo (o top layer some ao fechar), por cima da Home ou do jogo.
  const playOpening = (kind: "site" | "jogo") => {
    const root = document.documentElement;
    root.dataset.abertura = kind;
    window.setTimeout(() => {
      if (root.dataset.abertura === kind) delete root.dataset.abertura;
    }, OPENING_MS);
  };

  const showLogo = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const run = runRef.current;
    const alive = () => run === runRef.current && dialog.dataset.fim === "jogo";
    window.clearTimeout(timerRef.current);
    if (!gameStore.isEnabled()) return setSoon(true); // beta: sem a chave, a logo e "em breve"
    setSoon(false);
    timerRef.current = window.setTimeout(() => {
      if (!alive()) return;
      try {
        sessionStorage.setItem(GAME_DOOR_KEY, "aberta");
      } catch {}
      // O jogo carrega por baixo da logo (o diálogo modal deixa a casca inerte até a abertura); a logo vira o carregamento.
      const asked = performance.now();
      gameRef.current = gameStore.requestOpen() || gameStore.isOpen();
      dialog.dataset.carrega = "1";
      const started = () => performance.getEntriesByName("cripta:live").some((e) => e.startTime >= asked);
      const reveal = () => {
        if (!alive()) return;
        dialog.dataset.comeca = "1"; // a saída da logo
        timerRef.current = window.setTimeout(() => {
          if (!alive()) return;
          playOpening("jogo");
          entradaStore.close("game");
        }, LOGO_OUT_MS);
      };
      const watch = () => {
        if (!alive()) return;
        if (started() || performance.now() - asked > GAME_WAIT_MS) return reveal();
        timerRef.current = window.setTimeout(watch, 100);
      };
      watch();
    }, LOGO_HOLD_MS);
  };

  const leaveToSite = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // O mergulho acabou no clarão do tubo: o diálogo sai já e a abertura revela a Home a partir desse clarão.
    dialog.dataset.fim = "site";
    playOpening("site");
    entradaStore.close("site");
  };

  // Sem o 3D (módulo ainda a caminho ou falhou): os botões reais resolvem sozinhos.
  const pick = (which: "site" | "jogo") => {
    if (stageRef.current) return; // o palco cuida (mergulho/recuo)
    const dialog = dialogRef.current;
    if (!dialog || !entradaStore.isOpen()) return;
    if (which === "site") return leaveToSite();
    dialog.dataset.fim = "jogo";
    const logo = dialog.querySelector<HTMLElement>('[data-e="jogo"]');
    if (logo) {
      logo.hidden = false;
      logo.classList.add("on");
      logo.querySelector<HTMLElement>(".voltar")?.focus({ preventScroll: true });
    }
    showLogo();
  };

  // Voltar da logo com o jogo já carregando por baixo: o jogo fecha antes.
  const cancelGame = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      delete dialog.dataset.carrega;
      delete dialog.dataset.comeca;
    }
    if (gameRef.current) gameStore.close();
    gameRef.current = false;
  };

  const back = () => {
    window.clearTimeout(timerRef.current);
    cancelGame();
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
      loadStage().then(
        ({ mount }) => {
          performance.mark("entrada:modulo");
          if (run !== runRef.current || !entradaStore.isOpen() || dialog.dataset.fim) return;
          stageRef.current = mount(dialog, {
            muted: !soundEngine.isEnabled(),
            onSite: leaveToSite,
            onGame: showLogo,
            onBack: () => {
              window.clearTimeout(timerRef.current);
              cancelGame();
            },
            onSound: (on: boolean) => soundEngine.setEnabled(on),
          });
        },
        () => {
          if (run === runRef.current && dialog.dataset.fase === "leve") dialog.dataset.fase = "sem3d"; // o 3D não veio: a imagem leve aparece já
        },
      );
    };

    const deactivate = (reason: CloseReason) => {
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
      delete dialog.dataset.carrega;
      delete dialog.dataset.comeca;
      gameRef.current = false;
      dialog.querySelectorAll<HTMLElement>('[data-e="menu"] button').forEach((b) => b.removeAttribute("style"));
      const logo = dialog.querySelector<HTMLElement>('[data-e="jogo"]');
      logo?.classList.remove("on");
      if (logo) logo.hidden = true;
      setSoon(false);
      if (reason === "game") return; // o foco fica com o jogo
      const main = document.querySelector("main");
      if (main && !main.hasAttribute("tabindex")) main.tabIndex = -1;
      main?.focus({ preventScroll: true });
    };

    // Esc: na logo volta ao menu; no menu vale "ver o site" sem animação (ninguém fica preso).
    const onCancel = (event: Event) => {
      event.preventDefault();
      if (dialog.dataset.fim === "jogo") {
        window.clearTimeout(timerRef.current);
        cancelGame();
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
    <>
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
        {soon && <p role="status">{labels.soon}</p>}
        <button className="voltar" type="button" onClick={back}>
          {labels.back}
        </button>
      </section>
    </dialog>
    {/* a abertura: um tubo que se abre do centro, sobre a Home ("ver o site") ou o jogo (depois da logo) */}
    <div className="entrada-abertura" aria-hidden="true">
      <i />
      <i />
    </div>
    </>
  );
}
