import { readLight, type LightFile } from "./format";

/**
 * Baixa e lê o arquivo de luz de uma sala. Rede caída, 404 ou arquivo inválido viram `null` (a sala acende com luz
 * plana e conta o erro); só o cancelamento rejeita (`AbortError`), como todo `load` de camada.
 */
export async function loadLight(url: string, signal: AbortSignal, fetchFn: typeof fetch = fetch): Promise<LightFile | null> {
  if (signal.aborted) throw new DOMException("abortado", "AbortError");
  try {
    const res = await fetchFn(url, { signal });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (signal.aborted) throw new DOMException("abortado", "AbortError");
    const out = readLight(bytes);
    return out.ok ? out.file : null;
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") throw error;
    return null;
  }
}
