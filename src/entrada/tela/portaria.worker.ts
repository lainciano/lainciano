// troca: cenário do jogo
// A portaria do jogo é montada aqui, fora da página (ver `portaria.build.ts`). As peças do jogo desenham as texturas
// em `document.createElement("canvas")`: no Worker, o canvas é um OffscreenCanvas.
import { buildPack } from "./portaria.build";

type Scope = { window?: unknown; document?: unknown; getComputedStyle?: unknown; fonts?: unknown; postMessage(message: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent) => void) | null };
const scope = self as unknown as Scope;
// o pacote da página troca `typeof window` por "object": as peças do jogo leem `window.location.search`
scope.window ??= scope;
scope.document ??= { createElement: () => new OffscreenCanvas(1, 1), documentElement: {}, body: null, fonts: scope.fonts };
scope.getComputedStyle ??= () => ({ getPropertyValue: () => "" });

const abort = new AbortController();
scope.onmessage = (e) => {
  if (e.data === "parar") return abort.abort();
  if (e.data !== "montar") return;
  buildPack(abort.signal, true).then(
    ({ pack, transfer }) => scope.postMessage({ pack }, transfer),
    (error) => scope.postMessage({ error: String((error as Error)?.message ?? error) }),
  );
};
