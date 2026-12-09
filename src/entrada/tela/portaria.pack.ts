// troca: cenário do jogo
// Lê a portaria pré-montada (`pnpm entrada:bake`, scripts/entrada-bake.mjs): o mesmo `Pack` que o Worker entregaria,
// já pronto, para a sala chegar em segundos em vez de ser montada no navegador (pedido do dono, 08/12: a entrada em até 4 s).
import type { Pack } from "./portaria.build";
import { takeRoom } from "./prefetch";

const MAGIC = "PSALA1\0\0";
const TYPES = { Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array } as const;
type Header = { v: number; worker: string; maxTex: number; blobs: [number, number][]; pack: unknown };

export async function fetchPack(signal: AbortSignal): Promise<Pack> {
  if (typeof DecompressionStream === "undefined") throw new Error("sem DecompressionStream");
  const res = await takeRoom(signal);
  if (!res.ok || !res.body) throw new Error(`pacote da sala: HTTP ${res.status}`);
  const buffer = await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  signal.throwIfAborted();
  const bytes = new Uint8Array(buffer);
  if (new TextDecoder().decode(bytes.subarray(0, 8)) !== MAGIC) throw new Error("pacote da sala: formato desconhecido");
  const size = new DataView(buffer).getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + size))) as Header;
  if (header.v !== 1) throw new Error(`pacote da sala: versão ${header.v}`);
  const start = Math.ceil((12 + size) / 8) * 8;
  const revive = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(revive);
    if (!v || typeof v !== "object") return v;
    const o = v as Record<string, unknown>;
    if (typeof o.$b === "number") {
      const [at, length] = header.blobs[o.$b];
      const C = TYPES[o.t as keyof typeof TYPES];
      if (!C) throw new Error(`pacote da sala: tipo ${String(o.t)}`);
      return new C(buffer, start + at, length / C.BYTES_PER_ELEMENT);
    }
    if (typeof o.$img === "number") {
      const [at, length] = header.blobs[o.$img];
      // a decodificação sai da thread principal; sem conversão de cor (normais e rugosidade são dados, não cor)
      return createImageBitmap(new Blob([bytes.subarray(start + at, start + at + length)], { type: "image/webp" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    }
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, revive(x)]));
  };
  const pack = revive(header.pack) as Pack;
  await Promise.all(pack.textures.map(async (t) => (t.image = await (t.image as unknown as Promise<ImageBitmap>))));
  signal.throwIfAborted();
  return pack;
}
