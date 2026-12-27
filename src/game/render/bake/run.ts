import type * as THREE from "three";
import { lightKey } from "../light/apply";
import { writeLight } from "../light/format";
import type { RoomLight } from "../light/spec";
import { composeLightmap, LM_CHANNELS } from "../lightmap/compose";
import { writeLightmap } from "../lightmap/format";
import { layoutLightmap, LIGHTMAP_PAD, texelReceivers } from "../lightmap/receivers";
import { collectGeometry, collectReceivers, packChunk, serializeLight, smoothReceivers } from "./collect";
import type { TraceResult } from "./tracer";

/**
 * O assador no navegador (só desenvolvimento): coleta a sala montada, reparte os receptores entre `Worker`s e grava o
 * `.light.bin`. Chamado pela sessão com `?assar=rascunho|final`; o comando `pnpm game:bake` abre a página sem
 * cabeça e salva o resultado. Este módulo e o worker nunca entram num build de produção (o teste de pacote procura
 * `BAKE_SENTINEL`).
 */

export const BAKE_SENTINEL = "__CRIPTA_ASSADOR__";
export type BakeQuality = "rascunho" | "final";
/** `smooth` = raio da coleta final (m): média entre vizinhos de mesma orientação, tira o ruído da indireta. */
/**
 * `texel`: o lightmap da casca (A2). Menos caminhos por texel que por vértice: a indireta é borrada larga no atlas
 * (`blur` m de desvio, como a coleta final), e a direta tem as próprias amostras do emissor (a penumbra).
 */
export const BAKE_QUALITY: Record<BakeQuality, { samples: number; bounces: number; smooth: number; directSamples: number; texel: { samples: number; directSamples: number; blur: number; directBlur: number } }> = {
  rascunho: { samples: 64, bounces: 4, smooth: 0.3, directSamples: 8, texel: { samples: 24, directSamples: 8, blur: 0.07, directBlur: 0.012 } },
  final: { samples: 768, bounces: 8, smooth: 0.3, directSamples: 6, texel: { samples: 256, directSamples: 4, blur: 0.05, directBlur: 0.01 } },
};
export type BakeReport = {
  sentinel: string;
  room: string;
  quality: BakeQuality;
  vertices: number;
  triangles: number;
  seconds: number;
  bytes: number;
  workers: number;
  flatChunks: number;
  /** O lightmap da casca (bytes sem o gzip, que o comando aplica). */
  lightmap?: { width: number; height: number; texels: number; islands: string[]; skipped: { name: string; reason: string }[]; rawBytes: number };
};
export type BakeSource = { spec: RoomLight; meshes(): THREE.Mesh[]; occluders?(): THREE.Mesh[]; lightmap?(): THREE.Mesh[] };

const SEED = 0x51a;
const JOB = 1024;

export async function runBake(light: BakeSource, quality: BakeQuality, onProgress?: (done: number, total: number) => void): Promise<{ bytes: Uint8Array; report: BakeReport; lightmap?: Uint8Array }> {
  const t0 = performance.now();
  const meshes = light.meshes();
  const geo = collectGeometry(meshes, light.occluders?.() ?? []);
  const recs = meshes.map((m) => collectReceivers(m));
  const vertexTotal = recs.reduce((n, r) => n + r.positions.length / 3, 0);
  // os texels do lightmap vão no fim da mesma lista de receptores (os workers são os mesmos)
  const layout = light.lightmap ? layoutLightmap(light.lightmap()) : null;
  const texels = layout && layout.islands.length > 0 ? texelReceivers(layout) : null;
  const total = vertexTotal + (texels?.count ?? 0);
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  const offsets: number[] = [];
  let at = 0;
  for (const r of recs) {
    offsets.push(at);
    positions.set(r.positions, at * 3);
    normals.set(r.normals, at * 3);
    at += r.positions.length / 3;
  }
  if (texels) {
    positions.set(texels.positions, vertexTotal * 3);
    normals.set(texels.normals, vertexTotal * 3);
  }
  const all: TraceResult = {
    A: new Float32Array(total * 3),
    B: new Float32Array(total * 3),
    dirA: new Float32Array(total * 3),
    dirB: new Float32Array(total * 3),
    S: new Float32Array(total * 4),
    direct: { A: new Float32Array(total * 3), B: new Float32Array(total * 3), S: new Float32Array(total * 4) },
  };
  const jobs: { from: number; to: number }[] = [];
  for (let f = 0; f < vertexTotal; f += JOB) jobs.push({ from: f, to: Math.min(vertexTotal, f + JOB) });
  for (let f = vertexTotal; f < total; f += JOB) jobs.push({ from: f, to: Math.min(total, f + JOB) });
  const count = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1));
  const q = BAKE_QUALITY[quality];
  const wire = serializeLight(light.spec);
  let done = 0;

  const workers = Array.from({ length: Math.min(count, Math.max(1, jobs.length)) }, () => new Worker(new URL("./bake.worker.ts", import.meta.url), { type: "module" }));
  try {
    await Promise.all(
      workers.map(
        (w) =>
          new Promise<void>((resolve, reject) => {
            const next = () => {
              const job = jobs.shift();
              if (!job) return resolve();
              const texel = job.from >= vertexTotal;
              w.postMessage({ type: "job", ...job, samples: texel ? q.texel.samples : q.samples, bounces: q.bounces, seed: SEED, directSamples: texel ? q.texel.directSamples : q.directSamples });
            };
            w.onerror = (e) => reject(new Error(`assador: worker falhou: ${e.message}`));
            w.onmessage = (e: MessageEvent<{ type: "ready" } | { type: "done"; from: number; r: TraceResult }>) => {
              if (e.data.type === "ready") return next();
              const { from, r } = e.data;
              all.A.set(r.A, from * 3);
              all.B.set(r.B, from * 3);
              all.dirA.set(r.dirA, from * 3);
              all.dirB.set(r.dirB, from * 3);
              all.S.set(r.S, from * 4);
              if (r.direct && all.direct) {
                all.direct.A.set(r.direct.A, from * 3);
                all.direct.B.set(r.direct.B, from * 3);
                all.direct.S.set(r.direct.S, from * 4);
              }
              done += r.A.length / 3;
              onProgress?.(done, total);
              next();
            };
            w.postMessage({ type: "init", geo, light: wire, positions, normals });
          }),
      ),
    );
  } finally {
    for (const w of workers) w.terminate();
  }

  const group = new Uint32Array(vertexTotal);
  recs.forEach((r, i) => group.fill(i, offsets[i], offsets[i] + r.positions.length / 3));
  const head = (a: Float32Array, k: number) => a.subarray(0, vertexTotal * k);
  const vertexPart: TraceResult = {
    A: head(all.A, 3),
    B: head(all.B, 3),
    dirA: head(all.dirA, 3),
    dirB: head(all.dirB, 3),
    S: head(all.S, 4),
    direct: all.direct && { A: head(all.direct.A, 3), B: head(all.direct.B, 3), S: head(all.direct.S, 4) },
  };
  const clean = smoothReceivers(positions.subarray(0, vertexTotal * 3), normals.subarray(0, vertexTotal * 3), vertexPart, q.smooth, group);
  const chunks = meshes.map((m, i) => {
    const n = recs[i].positions.length / 3;
    const o = offsets[i];
    const slice: TraceResult = {
      A: clean.A.subarray(o * 3, (o + n) * 3),
      B: clean.B.subarray(o * 3, (o + n) * 3),
      dirA: clean.dirA.subarray(o * 3, (o + n) * 3),
      dirB: clean.dirB.subarray(o * 3, (o + n) * 3),
      S: clean.S.subarray(o * 4, (o + n) * 4),
    };
    return packChunk(m, slice, light.spec);
  });
  const spec = light.spec;
  const bytes = writeLight({ room: spec.room, variant: "base", main: spec.main, secondary: [...spec.secondary], chunks });
  let lightmap: Uint8Array | undefined;
  let lmReport: BakeReport["lightmap"];
  if (layout && texels) {
    // por texel: A (rgb), B (rgb), os 4 secundários; total e só a direta (a composição borra cada uma do seu jeito)
    const n = texels.count;
    const tot = new Float32Array(n * LM_CHANNELS);
    const dir = new Float32Array(n * LM_CHANNELS);
    const pick = (src: TraceResult | TraceResult["direct"], out: Float32Array) => {
      if (!src) return;
      for (let k = 0; k < n; k++) {
        const v = vertexTotal + k;
        for (let c = 0; c < 3; c++) {
          out[k * LM_CHANNELS + c] = src.A[v * 3 + c];
          out[k * LM_CHANNELS + 3 + c] = src.B[v * 3 + c];
        }
        for (let c = 0; c < 4; c++) out[k * LM_CHANNELS + 6 + c] = src.S[v * 4 + c];
      }
    };
    pick(all, tot);
    pick(all.direct, dir);
    const { planes } = composeLightmap(
      { width: layout.width, height: layout.height, islands: layout.islands, pixel: texels.pixel, total: tot, direct: dir },
      { sigmaIndirect: q.texel.blur * layout.density, sigmaDirect: q.texel.directBlur * layout.density, ambient: spec.ambient, pad: LIGHTMAP_PAD },
    );
    lightmap = writeLightmap({ room: spec.room, width: layout.width, height: layout.height, density: layout.density, islands: layout.islands, planes });
    lmReport = { width: layout.width, height: layout.height, texels: n, islands: layout.islands.map((i) => i.name), skipped: layout.skipped, rawBytes: lightmap.length };
  }
  return {
    bytes,
    report: {
      sentinel: BAKE_SENTINEL,
      room: spec.room,
      quality,
      vertices: vertexTotal,
      triangles: geo.indices.length / 3,
      seconds: Math.round((performance.now() - t0) / 100) / 10,
      bytes: bytes.length,
      workers: workers.length,
      flatChunks: meshes.filter((m) => !lightKey(m)).length,
      ...(lmReport ? { lightmap: lmReport } : {}),
    },
    ...(lightmap ? { lightmap } : {}),
  };
}
