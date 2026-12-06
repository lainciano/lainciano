import type { Doc } from "../types";
import type { Ep1State } from "./episode";
import { FECHO } from "./texts";

/**
 * Peças de história do Episódio 1 fora do redutor (T5e): a carta e o mapa do ônibus, o cartão do fecho e a marca de que
 * o prólogo já foi visto. Texto em RASCUNHO.
 */

/** A chegada da noite 2 já vista (não repete ao recarregar). */
export const ARRIVAL_FLAG = "chegada:vista";

/** Gravada ao chegar à varanda: o prólogo não volta (recarregar cai no episódio). */
export const PROLOGUE_FLAG = "ep1:inicio";

/** A carta: o envelope do hotel com carimbo e selo de 2005, e a reserva para "esta noite" (a dedução-exemplo). */
export const BUS_DOCS = {
  carta: {
    id: "carta-reserva",
    title: "carta do hotel",
    text: [
      "Grande Hotel das Águas",
      "",
      "Confirmamos a sua reserva.",
      "hóspede: 0451",
      "quarto: 12",
      "chegada: esta noite",
      "",
      "No envelope: carimbo do correio de 2005. Selo de 2005.",
    ].join("\n"),
    look: { tone: "#ddd2b6", seed: 2005, ruled: false },
  } satisfies Doc,
  mapa: {
    id: "mapa-serra",
    title: "mapa à mão",
    text: ["Linha da serra.", "", "Depois da ponte de ferro, na placa do hotel: desça.", "Suba a alameda das palmeiras.", "", "(a lista de paradas no vidro do ônibus não tem o hotel)"].join("\n"),
    look: { tone: "#d2c6a2", seed: 612, ruled: false },
  } satisfies Doc,
};

/** "04:46" a partir dos minutos depois das 04:00. */
export function clockTime(play: { minutes(): number }): string {
  const m = Math.floor(play.minutes());
  return `04:${String(Math.min(59, Math.max(0, m))).padStart(2, "0")}`;
}

/** O cartão em gravura do fim (espinha: a noite e a hora, sem jardim alagado). */
export function fechoDoc(_s: Ep1State, hora: string, next?: () => void): Doc {
  return {
    ...(next ? { actions: [{ label: FECHO.proxima, run: next }] } : {}),
    id: "fim-episodio-1",
    title: FECHO.title,
    text: [FECHO.line.replace("{hora}", hora), "", `${FECHO.continuar} · ${FECHO.site} (menu, sair do jogo)`].join("\n"),
    look: { tone: "#cfc9bd", seed: 5, ruled: false },
  };
}
