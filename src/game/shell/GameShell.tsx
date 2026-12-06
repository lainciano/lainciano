"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { GameLabels } from "../labels";
import type { Line } from "../layers/types";
import type { PromptModel } from "../interaction/targeting";
import type { ExamineInfo, PlaceItem, Session, SessionStatus } from "../runtime/session";
import type { PhoneView } from "../runtime/phone";
import type { Settings } from "../save/schema";
import { hudRequested, labRequested } from "../runtime/debug";
import { pauseNotice } from "../runtime/pause";
import { motionReduced, systemReducedMotion } from "../runtime/motion";
import { createRecoveryLimiter } from "../runtime/recovery";
import { keyLabels, withKey } from "../input/keyLabels";
import ExamineCard from "./ExamineCard";
import Phone, { menuRect } from "./Phone";
import SiteDoor, { DOOR_KEY } from "./SiteDoor";
import Reader from "./Reader";
import Prompt from "./Prompt";
import type { ReaderView } from "./readerFlow";
import Subtitles from "./Subtitles";
import { STRINGS } from "./strings";
import { lineDuration } from "./subtitles";
import { createLineQueue, tierOf, TIER } from "./lineQueue";
import { createPickup, type Pickup } from "./pickup";
import "./shell.css";
import { useGameSession } from "./useGameSession";
import { useSwipeClose } from "./useSwipeClose";
import { useConsoleData } from "@/interaction/console/data";
import { readingStore } from "@/interaction/reading-mode/store";

/**
 * Pré-carga ociosa do pincel do papel (o primeiro `E` no bilhete já pinta sem esperar a rede). O leitor em si mora no
 * chunk da casca (~1,3 KB): um chunk próprio que falhasse ficaria falho para sempre (o navegador guarda o import()
 * que falhou), e "tente de novo" seria mentira. Se o papel não chegar, o leitor mostra o texto limpo.
 */
function preloadPaper(): void {
  import("../render/paper").catch(() => {
    /* sem rede agora: o leitor cai no texto limpo */
  });
}

/** Laboratório de modelos (B2): chunk próprio, só pedido com `?debug=1&lab=1` (ver `labRequested`). */
const LabPanel = lazy(() => import("../lab/LabPanel"));
/** Painel de números (V0.1.3): chunk próprio, só pedido com `?debug=1&hud=1` (ver `hudRequested`). */
const DebugHud = lazy(() => import("../lab/DebugHud"));

/** Preferência de movimento do sistema, ao vivo (o ajuste do jogo decide por cima dela, ver runtime/motion.ts). */
function useSystemReducedMotion(): boolean {
  const [reduced, setReduced] = useState(systemReducedMotion);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * Casca do jogo: um painel fixo sobre o site (irmão do .page-shell, fora do template). A sessão (engine, camada,
 * jogador, entrada) chega por import() junto com o three e só pede à casca o que mostrar: carregando, falha,
 * "a porta emperrou", a lista de lugares (L), "pausado", a fala (legendas) e o leitor de documentos. Sem WebGL ou sem slot:
 * aviso e botão de voltar ao site, e nenhum loop fica rodando. Contexto perdido (celular em segundo plano): "tocar para
 * continuar" descarta a sessão e cria outra do save, sem recarregar a página (até 3 vezes por minuto; depois, só voltar).
 * Esc nunca fecha: o navegador reserva a tecla; sair é o botão (e, depois, o menu do jogo).
 */
export default function GameShell({ labels, onExit }: { labels: GameLabels; onExit: () => void }) {
  const shellRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const placesRef = useRef<HTMLUListElement>(null);
  const sessionRef = useRef<Session | null>(null);
  /** A fala da casca (com o temporizador dela) para quem está fora do efeito da sessão. */
  const sayRef = useRef<((l: Line) => void) | null>(null);
  const [status, setStatus] = useState<SessionStatus>("loading");
  // "Continuar" depois de perder o contexto: cada tentativa refaz a sessão (o efeito abaixo depende dela).
  const [attempt, setAttempt] = useState(0);
  const [recovery] = useState(createRecoveryLimiter);
  const resume = useCallback(() => {
    if (!recovery.take(Date.now())) {
      setStatus("failed");
      return;
    }
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, [recovery]);
  // Laboratório de modelos: só com debug (decidido uma vez, ao abrir). Substitui a sessão: sem sala, jogador nem entrada.
  const labFailed = useCallback(() => setStatus("failed"), []);
  const [lab] = useState(() => typeof window !== "undefined" && labRequested(window.location.search));
  const [hud] = useState(() => typeof window !== "undefined" && !labRequested(window.location.search) && hudRequested(window.location.search));
  const [places, setPlaces] = useState<PlaceItem[] | null>(null);
  // A porta do site (P7, spec do Episódio 1 §9): o computador da portaria com "jogar" e "ver o site", uma vez por aba,
  // antes de o 3D carregar. Fora com `?debug=1` (provas e e2e) e no laboratório.
  const [door, setDoor] = useState(() => {
    if (typeof window === "undefined" || lab) return false;
    if (new URLSearchParams(window.location.search).get("debug") === "1") return false;
    try {
      return sessionStorage.getItem(DOOR_KEY) !== "aberta";
    } catch {
      return false;
    }
  });
  const enter = useCallback(() => {
    try {
      sessionStorage.setItem(DOOR_KEY, "aberta");
    } catch {
      // sem armazenamento de aba: a porta volta na próxima abertura, e o jogo segue
    }
    setDoor(false);
  }, []);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const [lineSeq, setLineSeq] = useState(0);
  const [reader, setReader] = useState<ReaderView | null>(null);
  const [phone, setPhone] = useState<PhoneView | null>(null);
  // Legendas desligadas nos ajustes do celular: some a fala e o som; as dicas do jogo (sistema) ficam.
  const subtitlesRef = useRef(true);
  // Movimento reduzido: a legenda aparece direta, sem palavra a palavra, e o CSS da casca não anima.
  const [motion, setMotion] = useState<Settings["motion"]>("system");
  const reduced = motionReduced(motion, useSystemReducedMotion());
  const [pickup, setPickup] = useState<Pickup | null>(null);
  const [pocket] = useState(() => createPickup(setPickup));
  const [prompt, setPrompt] = useState<PromptModel | null>(null);
  const [reticle, setReticle] = useState<"off" | "idle" | "hot">("off");
  const [bigReticle, setBigReticle] = useState(false);
  const [announcement, setAnnouncement] = useState<{ text: string; seq: number } | null>(null);
  const [examine, setExamine] = useState<ExamineInfo | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const [seated, setSeated] = useState(false);
  const [rotate, setRotate] = useState(false);
  // Ponteiro grosso (toque): rótulos sem tecla. A mídia dá o começo; depois a sessão manda o último ponteiro usado (R26).
  const [coarse, setCoarse] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true);
  // Nomes das teclas pelo layout real e pela predefinição (R27): a sessão manda; até lá, QWERTY.
  const [keys, setKeys] = useState(() => keyLabels("wasd", null));
  const coarseRef = useRef(coarse);
  const keysRef = useRef(keys);
  useGameSession();
  // Os dados do site que o console já recebe (contexto do servidor): a carta e o quadro da Antessala leem daqui, sem payload novo.
  const siteData = useConsoleData();
  const siteRef = useRef(siteData);

  // Medição de base (T13): a casca montou (o chunk dela e o React já chegaram). Ver `cripta:*` em runtime/session.ts.
  useEffect(() => {
    performance.mark("cripta:shell");
  }, []);

  // O site fica inerte: o foco vai para a casca (que não é tabulável) e o Tab segue dali para o botão.
  useEffect(() => {
    shellRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const host = stageRef.current;
    if (!host || lab || door) return;
    const controller = new AbortController();
    const { signal } = controller;
    let lineTimer = 0;
    // Fila curta com prioridade (T12): pista e aviso de sistema nunca cortam a fala da história.
    const queue = createLineQueue((l) => lineDuration(l.text));
    const clock = () => performance.now() / 1000;
    let heldNow = false;
    let liveNow = false;
    const schedule = () => {
      window.clearTimeout(lineTimer);
      // parada, a fila não tem relógio: a volta agenda de novo
      if (heldNow || !liveNow) return;
      if (queue.current()) lineTimer = window.setTimeout(expire, Math.max(0, queue.until() - clock()) * 1000);
    };
    /** Fala nova na tela (mesmo texto de novo, inclusive, recomeça a entrada); `null` limpa. */
    const show = (l: Line | null) => {
      setLine(l);
      if (l) setLineSeq((n) => n + 1);
      schedule();
    };
    function expire() {
      if (signal.aborted) return;
      const before = queue.current();
      const next = queue.expire(clock());
      if (next && next === before) schedule();
      else show(next);
    }
    /**
     * Mundo parado (aba escondida ou "pausado") ou fora de "live": o relógio das falas para; a pista na tela volta
     * para a fila e nenhuma pista sai até voltar (uma pista dada nunca expira invisível).
     */
    const syncHold = () => {
      const hold = heldNow || !liveNow;
      queue.pause(hold, clock());
      if (!liveNow) {
        // fora de "live" (carregando, falha, contexto perdido) nada da cena fica na tela; pistas seguem na fila
        queue.dropStory();
        window.clearTimeout(lineTimer);
        setLine(null);
        return;
      }
      if (queue.current()) schedule();
      else if (hold) {
        window.clearTimeout(lineTimer);
        setLine(null);
      } else show(queue.expire(clock()));
    };
    const ui = {
      status: (s: SessionStatus) => {
        if (signal.aborted) return;
        // Perdeu de novo depois do teto de recriações: só "voltar ao site" (e o engine perdido é solto).
        if (s === "lost" && !recovery.canRecover(Date.now())) {
          s = "failed";
          queueMicrotask(() => sessionRef.current?.dispose());
        }
        setStatus(s);
        liveNow = s === "live";
        syncHold();
        // Fora de "live" (contexto perdido, erro, tentar de novo) nada da cena fica na tela: cartão, aviso, lista, mira.
        if (s !== "live") {
          setExamine(null);
          setFocusOpen(false);
          setReader(null);
          setPhone(null);
          setPrompt(null);
          setPlaces(null);
          setReticle("off");
          setAnnouncement(null);
          setPaused(false);
          setHeld(false);
          setSeated(false);
          setRotate(false);
          pocket.clear();
        }
      },
      restored: () => {
        // O navegador devolveu o contexto: mesmo caminho do toque em "continuar".
        if (!signal.aborted) resume();
      },
      relaunch: () => {
        // troca de camada (E1): reabre a sessão do save; não gasta o teto de recuperações do contexto perdido
        if (signal.aborted) return;
        setStatus("loading");
        setAttempt((n) => n + 1);
      },
      places: (list: PlaceItem[] | null) => {
        if (!signal.aborted) setPlaces(list);
      },
      paused: (on: boolean) => {
        if (!signal.aborted) setPaused(on);
      },
      hold: (on: boolean) => {
        if (signal.aborted) return;
        heldNow = on;
        setHeld(on);
        syncHold();
      },
      say: (l: Line) => {
        if (signal.aborted) return;
        // Legendas desligadas: some a fala da história; as pistas (sem voz até a T13) e os avisos ficam.
        if (!subtitlesRef.current && tierOf(l) === TIER.story) return;
        // O tempo na tela cresce com o texto (bíblia 12b.2); a fila decide se entra agora ou espera.
        const now = queue.offer(l, clock());
        if (now) show(now);
      },
      picked: (name: string) => {
        if (!signal.aborted) pocket.show(name);
      },
      prompt: (p: PromptModel | null) => {
        if (!signal.aborted) setPrompt(p);
      },
      reticle: (r: "off" | "idle" | "hot") => {
        if (!signal.aborted) setReticle(r);
      },
      announce: (text: string) => {
        if (!signal.aborted) setAnnouncement((a) => ({ text, seq: (a?.seq ?? 0) + 1 }));
      },
      examine: (info: ExamineInfo | null) => {
        if (!signal.aborted) setExamine(info);
      },
      seated: (on: boolean) => {
        if (!signal.aborted) setSeated(on);
      },
      rotateInvite: () => {
        if (!signal.aborted) setRotate(true);
      },
      focus: (open: boolean) => {
        if (!signal.aborted) setFocusOpen(open);
      },
      reader: (view: ReaderView | null) => {
        if (!signal.aborted) setReader(view);
      },
      phone: (view: PhoneView | null) => {
        if (!signal.aborted) setPhone(view);
      },
      pointer: (on: boolean) => {
        if (signal.aborted) return;
        coarseRef.current = on;
        setCoarse(on);
      },
      keys: (names: typeof keysRef.current) => {
        if (signal.aborted) return;
        keysRef.current = names;
        setKeys(names);
      },
      settings: (s: Settings) => {
        if (signal.aborted) return;
        subtitlesRef.current = s.subtitles;
        setBigReticle(s.bigReticle);
        setMotion(s.motion);
        const cur = queue.current();
        // só a fala de história sai; as pistas (na tela ou na fila) ficam
        if (!s.subtitles && cur && tierOf(cur) === TIER.story) {
          queue.dropStory();
          show(queue.expire(clock()));
        }
      },
      exit: () => {
        if (!signal.aborted) onExit();
      },
      reading: () => {
        if (!signal.aborted) readingStore.set("on");
      },
      notice: (n: { kind: "nothing" } | { kind: "hold"; verb: string }) => {
        const hold = coarseRef.current ? labels.holdHintTouch : withKey(labels.holdHint, "E", keysRef.current.interact);
        const text = n.kind === "nothing" ? withKey(labels.nothingHere, "L", keysRef.current.places) : hold.replace("{verb}", n.verb);
        // resposta a um gesto do jogador: corta a pista na tela (ela volta para a fila), nunca a história
        ui.say({ text, kind: "system", gesture: true });
      },
    };
    sayRef.current = ui.say;
    // Sessão, runtime, three, save (zod) e camada chegam juntos por import(): o chunk do shell não cresce.
    import("../runtime/session")
      .then(({ startSession }) => startSession(host, ui, signal, siteRef.current))
      .then((session) => {
        if (signal.aborted) session?.dispose();
        else sessionRef.current = session;
      })
      .catch((error: unknown) => {
        // import() falhou (rede) ou erro inesperado ao montar: aviso, e o erro fica no console.
        console.error("[jogo] o runtime não abriu", error);
        ui.status("failed");
      });
    return () => {
      controller.abort();
      window.clearTimeout(lineTimer);
      pocket.clear();
      sessionRef.current?.dispose();
      sessionRef.current = null;
    };
    // Os rótulos vêm do servidor e não mudam com o jogo aberto: a sessão só reabre pelo "continuar" (`attempt`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, door]);

  // O convite a girar some sozinho, no tempo de uma legenda do mesmo tamanho.
  useEffect(() => {
    if (!rotate) return;
    const timer = window.setTimeout(() => setRotate(false), lineDuration(STRINGS.rotatePhone) * 1000);
    return () => window.clearTimeout(timer);
  }, [rotate]);

  useEffect(() => {
    if (status === "failed") backRef.current?.focus({ preventScroll: true });
    if (status === "stuck") retryRef.current?.focus({ preventScroll: true });
    if (status === "lost") resumeRef.current?.focus({ preventScroll: true });
    if (status !== "live") return;
    // Depois do "continuar" o botão saiu do DOM: o teclado do jogo volta à casca (nunca rouba o foco de um botão dela).
    if (document.activeElement === document.body) shellRef.current?.focus({ preventScroll: true });
    // Jogo vivo: o papel baixa no ocioso (sem disputar o primeiro quadro).
    const idle = window.requestIdleCallback?.(preloadPaper, { timeout: 4000 });
    const timer = idle === undefined ? window.setTimeout(preloadPaper, 1500) : 0;
    return () => {
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      window.clearTimeout(timer);
    };
  }, [status]);

  // Lista aberta: foco no primeiro lugar disponível; fechada: o foco volta à casca (o teclado segue no jogo).
  const prevPlaces = useRef<PlaceItem[] | null>(null);
  useEffect(() => {
    // Só quando a lista mudou de fato (abrir/fechar): ir para "live" não mexe no foco de um botão da casca.
    const changed = prevPlaces.current !== places;
    prevPlaces.current = places;
    if (!changed || status !== "live") return;
    if (places) placesRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    else if (shellRef.current?.contains(document.activeElement) || document.activeElement === document.body) shellRef.current?.focus({ preventScroll: true });
  }, [places, status]);

  // Exame ou leitor fechado (E, ⌫, botão direito ou o botão): o foco volta à casca, onde o teclado do jogo mora.
  const prevPanel = useRef(false);
  useEffect(() => {
    // Só quando o painel fechou de fato e com o jogo vivo: num aviso de falha o foco é do botão de voltar (o efeito
    // de status), e a transição para "live" não rouba o foco de ninguém.
    const open = examine !== null || reader !== null || phone !== null;
    const closed = prevPanel.current && !open;
    prevPanel.current = open;
    // Com o celular embaixo do leitor, quem cuida do foco é o celular (volta ao mesmo item).
    if (!closed || status !== "live") return;
    if (shellRef.current?.contains(document.activeElement) || document.activeElement === document.body) shellRef.current?.focus({ preventScroll: true });
  }, [examine, reader, phone, status]);

  const placesSwipe = useSwipeClose(() => sessionRef.current?.closePlaces());

  const onPlacesKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[(i + (e.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length];
    e.preventDefault();
    next?.focus();
  };

  return (
    <div ref={shellRef} data-game-shell data-motion={reduced ? "reduced" : "full"} data-touch={coarse ? "" : undefined} role="region" aria-label={labels.region} tabIndex={-1}>
      <div ref={stageRef} data-game-stage />
      {lab && (
        <Suspense fallback={null}>
          <LabPanel host={stageRef} onFailed={labFailed} />
        </Suspense>
      )}
      {hud && (
        <Suspense fallback={null}>
          <DebugHud />
        </Suspense>
      )}
      {door && <SiteDoor onPlay={enter} onSite={onExit} />}
      {!lab && !door && status === "loading" && <p data-game-loading>{labels.loading}</p>}
      {status === "failed" && (
        <div data-game-fallback role="alert">
          <p>{labels.noWebgl}</p>
          <button ref={backRef} type="button" onClick={onExit} className="focus-ring">
            {labels.back}
          </button>
        </div>
      )}
      {status === "lost" && (
        <div data-game-fallback role="alert">
          <button ref={resumeRef} type="button" onClick={resume} className="focus-ring">
            {labels.resume}
          </button>
        </div>
      )}
      {status === "stuck" && (
        <div data-game-fallback role="alert">
          <p>{labels.stuck}</p>
          <button ref={retryRef} type="button" onClick={() => sessionRef.current?.retry()} className="focus-ring">
            {labels.retry}
          </button>
        </div>
      )}
      {places && (
        <nav
          data-game-places
          aria-label={labels.places}
          {...placesSwipe}
          // o botão direito fecha aqui também (a lista cobre o palco): é gesto, o mouse pode travar de novo
          onPointerDown={(e) => {
            if (e.button === 2) sessionRef.current?.closePlaces();
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {coarse && (
            <button type="button" data-game-places-close className="focus-ring" onClick={() => sessionRef.current?.closePlaces()}>
              {labels.readerClose}
            </button>
          )}
          {/* o Lenis do site, parado com o jogo aberto, cancela toque e roda: a lista é quem rola */}
          <ul ref={placesRef} onKeyDown={onPlacesKey} data-lenis-prevent>
            {places.map((p) => (
              <li key={p.id}>
                <button type="button" className="focus-ring" disabled={p.here} onClick={() => sessionRef.current?.choosePlace(p.id)}>
                  {p.name}
                  {p.here && <span data-game-here>{` · ${labels.here}`}</span>}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {coarse && status === "live" && focusOpen && !examine && !reader && !phone && (
        <button type="button" data-game-focus-close className="focus-ring" onClick={() => sessionRef.current?.closeFocus()}>
          {labels.examineClose}
        </button>
      )}
      {coarse && seated && status === "live" && !focusOpen && !examine && !reader && !phone && !places && (
        <button type="button" data-game-stand className="focus-ring" onClick={() => sessionRef.current?.standUp()}>
          {STRINGS.standUp}
        </button>
      )}
      {coarse && status === "live" && !focusOpen && !examine && !reader && !phone && !places && (
        <div data-game-touch-tools>
          <button type="button" className="focus-ring" aria-label={labels.phone.places} onClick={() => sessionRef.current?.openPlaces()}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 21s-6-5.6-6-10.2A6 6 0 0 1 18 10.8C18 15.4 12 21 12 21z" />
              <circle cx="12" cy="10.5" r="2.2" />
            </svg>
          </button>
          <button type="button" className="focus-ring" aria-label={labels.phone.open} onClick={() => sessionRef.current?.openPhone()}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="7" y="2.5" width="10" height="19" rx="1.5" />
              <rect x="9" y="5" width="6" height="6" />
              <path d="M9 14h6M9 17h6" />
            </svg>
          </button>
        </div>
      )}
      {status === "live" && !examine && !reader && !phone && <div data-game-reticle data-state={reticle} data-big={bigReticle ? "" : undefined} aria-hidden="true" />}
      {rotate && status === "live" && !examine && !reader && !phone && !places && (
        <p data-game-rotate role="status">
          {STRINGS.rotatePhone}
        </p>
      )}
      {pickup && status === "live" && (
        // o leitor de tela já ouve "guardado: …" pela região viva
        <div key={pickup.seq} data-game-pickup aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M5 9h14l-1 11H6L5 9z" />
            <path d="M9 9V7a3 3 0 0 1 6 0v2" />
          </svg>
          <span>{pickup.name}</span>
        </div>
      )}
      <Prompt
        text={prompt?.text ?? null}
        keyLabel={prompt?.key === "hold" ? (coarse ? labels.holdKeyTouch : withKey(labels.holdKey, "E", keys.interact)) : coarse ? STRINGS.tap : keys.interact}
        progress={prompt?.progress ?? null}
        at={prompt?.at ?? null}
        announcement={announcement}
      />
      <Subtitles line={line} seq={lineSeq} reduced={reduced} notice={pauseNotice(paused, held) ? labels.paused : null} />
      <div data-game-overlay>
        {examine && <ExamineCard title={examine.title} text={examine.text} closeLabel={labels.examineClose} keys={coarse ? null : keys.back} onClose={() => sessionRef.current?.closeExamine()} />}
      </div>
      {phone && (
        <Phone
          view={phone}
          labels={{ ...labels.phone, keys: keys.move ? withKey(labels.phone.keys, "wasd", keys.move) : STRINGS.arrowKeys }}
          covered={reader !== null}
          reduced={reduced}
          onNav={(a) => sessionRef.current?.phoneNav(a)}
          coarse={coarse}
          onClose={() => sessionRef.current?.closePhone()}
          onExit={onExit}
        />
      )}
      {reader && (
        <Reader
          onPaperFailed={() => sayRef.current?.({ text: labels.readerFailed, kind: "system" })}
          view={reader}
          origin={menuRect}
          network={labels.phone.network}
          readLabel={labels.readerRead}
          paperLabel={labels.readerPaper}
          closeLabel={labels.readerClose}
          keys={coarse ? null : { read: keys.read, close: keys.back[0] }}
          onToggle={() => sessionRef.current?.toggleReader()}
          onClose={() => sessionRef.current?.closeReader()}
        />
      )}
      <button type="button" data-game-exit onClick={onExit} className="focus-ring">
        {labels.exit}
      </button>
    </div>
  );
}
