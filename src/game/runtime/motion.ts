import type { Settings } from "../save/schema";

/** Movimento reduzido em vigor: o ajuste do jogo manda; "seguir o sistema" repete a preferência dele (controles §5.4). */
export const motionReduced = (setting: Settings["motion"], system: boolean): boolean => (setting === "system" ? system : setting === "reduced");

/** A preferência do sistema agora (falso fora do navegador). */
export const systemReducedMotion = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
