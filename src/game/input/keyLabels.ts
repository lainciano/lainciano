import type { KeyPreset } from "./keymap";

/**
 * Rótulos de tecla pelo layout real (controles R27). O mapa de teclas é por `code` (a tecla física); o que se escreve
 * na tela vem de `navigator.keyboard.getLayoutMap()` onde existir, senão a letra QWERTY. Na predefinição "setas, uma
 * mão" agir é "enter", lugares é "[" e só o ⌫ volta.
 */
export type LayoutMap = { get(code: string): string | undefined };

export type KeyNames = {
  interact: string;
  cycle: string;
  places: string;
  read: string;
  /** Teclas que fecham um painel. */
  back: string[];
  /** As quatro letras de andar, na ordem WASD; `null` quando só as setas são o rótulo. */
  move: string | null;
};

type LayoutNavigator = { keyboard?: { getLayoutMap?: () => Promise<LayoutMap> } };

/** O layout do teclado, ou `null` (sem a API, ou recusada: página dentro de um quadro, por exemplo). */
export async function loadLayoutMap(nav: object): Promise<LayoutMap | null> {
  const keyboard = (nav as LayoutNavigator).keyboard;
  try {
    return (await keyboard?.getLayoutMap?.()) ?? null;
  } catch {
    return null;
  }
}

export function keyLabels(preset: KeyPreset, layout: LayoutMap | null): KeyNames {
  /** A letra da tecla física no layout; tecla morta ou sem nome fica com a QWERTY. */
  const at = (code: string, qwerty: string) => {
    const key = layout?.get(code);
    return key && key.length === 1 ? key : qwerty;
  };
  const letter = (code: string) => at(code, code.slice(3)).toUpperCase();
  const arrows = preset === "arrows";
  return {
    interact: arrows ? "enter" : letter("KeyE"),
    cycle: letter("KeyQ"),
    places: arrows ? at("BracketLeft", "[") : letter("KeyL"),
    read: letter("KeyR"),
    back: arrows ? ["⌫"] : [letter("KeyE"), "⌫"],
    move: arrows ? null : ["KeyW", "KeyA", "KeyS", "KeyD"].map(letter).join("").toLowerCase(),
  };
}

/** Troca a letra solta de um rótulo pronto ("segure E") pelo nome da tecla de agora. */
export function withKey(label: string, letter: string, name: string): string {
  return label.replace(new RegExp(`(^|\\s)${letter}(?=\\s|$)`, "g"), (_, before: string) => `${before}${name}`);
}
