/** O aviso de "guardado no bolso" (controles §3.3, pendência #5): ícone e nome por 2,4 s, sem frase. */
export const PICKUP_SECONDS = 2.4;

export type Pickup = { name: string; seq: number };

/** `show` recebe o aviso e, 2,4 s depois, `null`; outro item no meio troca o nome e recomeça o tempo. */
export function createPickup(show: (p: Pickup | null) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;
  return {
    show(name: string) {
      clearTimeout(timer);
      show({ name, seq: ++seq });
      timer = setTimeout(() => show(null), PICKUP_SECONDS * 1000);
    },
    clear() {
      clearTimeout(timer);
      show(null);
    },
  };
}
