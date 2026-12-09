"use client";

import { useEffect, useRef } from "react";
import { DOOR_KEY } from "../activation";
import { STRINGS } from "./strings";

/**
 * A porta do site (spec do Episódio 1 §9, P7): o computador da portaria antes de o 3D carregar, com dois botões de
 * verdade, "jogar" e "ver o site". Desenhado em CSS (nada de imagem, nada de three): mora no chunk preguiçoso da casca,
 * então o JS inicial do site não muda. Só para quem ligou o jogo (a casca só existe com a chave), uma vez por aba.
 */

export { DOOR_KEY };

export default function SiteDoor({ onPlay, onSite }: { onPlay(): void; onSite(): void }) {
  const play = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    play.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div data-game-door role="dialog" aria-label={STRINGS.doorTitle}>
      <div data-door-crt>
        <p data-door-bar>{STRINGS.doorTitle}</p>
        <p>{STRINGS.doorLine1}</p>
        <p>{STRINGS.doorLine2}</p>
        <p data-door-clock aria-hidden="true">
          04:44
        </p>
      </div>
      <div data-door-acts>
        <button ref={play} type="button" className="focus-ring" onClick={onPlay}>
          {STRINGS.doorPlay}
        </button>
        <button type="button" className="focus-ring" onClick={onSite}>
          {STRINGS.doorSite}
        </button>
      </div>
    </div>
  );
}
