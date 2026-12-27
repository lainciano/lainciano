import { readLightmap, type LightmapFile } from "./format";

/**
 * Baixa o lightmap de uma sala (gzip por fora; o `pnpm game:bake` grava assim) e o lê. Falta de arquivo, rede caída,
 * navegador sem `DecompressionStream` ou arquivo inválido viram `null`: a casca fica com a luz por vértice, sem erro.
 * Só o cancelamento rejeita (`AbortError`), como todo `load` de camada.
 */
export async function loadLightmap(url: string, signal: AbortSignal, fetchFn: typeof fetch = fetch): Promise<LightmapFile | null> {
  if (signal.aborted) throw new DOMException("abortado", "AbortError");
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const res = await fetchFn(url, { signal });
    if (!res.ok || !res.body) return null;
    const bytes = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    if (signal.aborted) throw new DOMException("abortado", "AbortError");
    const out = readLightmap(bytes);
    return out.ok ? out.file : null;
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") throw error;
    return null;
  }
}
