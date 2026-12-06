import type * as THREE from "three";
import { lightKey } from "../light/apply";
import { writeLight } from "../light/format";
import type { RoomLight } from "../light/spec";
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
export const BAKE_QUALITY: Record<BakeQuality, { samples: number; bounces: number; smooth: number; directSamples: number }> = {
  rascunho: { samples: 64, bounces: 4, smooth: 0.3, directSamples: 8 },
  final: { samples: 768, bounces: 8, smooth: 0.3, directSamples: 6 },
};
export type BakeReport = { sentinel: string; room: string; quality: BakeQuality; vertices: number; triangles: number; seconds: number; bytes: number; workers: number; flatChunks: number };
export type BakeSource = { spec: RoomLight; meshes(): THREE.Mesh[]; occluders?(): THREE.Mesh[] };

const SEED = 0x51a;
const JOB = 1024;

export async function runBake(light: BakeSource, quality: BakeQuality, onProgress?: (done: number, total: number) => void): Promise<{ bytes: Uint8Array; report: BakeReport }> {
  const t0 = performance.now();
  const meshes = light.meshes();
  const geo = collectGeometry(meshes, light.occluders?.() ?? []);
  const recs = meshes.map((m) => collectReceivers(m));
  const total = recs.reduce((n, r) => n + r.positions.length / 3, 0);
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
  const all: TraceResult = {
    A: new Float32Array(total * 3),
    B: new Float32Array(total * 3),
    dirA: new Float32Array(total * 3),
    dirB: new Float32Array(total * 3),
    S: new Float32Array(total * 4),
    direct: { A: new Float32Array(total * 3), B: new Float32Array(total * 3), S: new Float32Array(total * 4) },
  };
  const jobs: { from: number; to: number }[] = [];
  for (let f = 0; f < total; f += JOB) jobs.push({ from: f, to: Math.min(total, f + JOB) });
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
              w.postMessage({ type: "job", ...job, samples: q.samples, bounces: q.bounces, seed: SEED, directSamples: q.directSamples });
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

  const group = new Uint32Array(total);
  recs.forEach((r, i) => group.fill(i, offsets[i], offsets[i] + r.positions.length / 3));
  const clean = smoothReceivers(positions, normals, all, q.smooth, group);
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
  return {
    bytes,
    report: {
      sentinel: BAKE_SENTINEL,
      room: spec.room,
      quality,
      vertices: total,
      triangles: geo.indices.length / 3,
      seconds: Math.round((performance.now() - t0) / 100) / 10,
      bytes: bytes.length,
      workers: workers.length,
      flatChunks: meshes.filter((m) => !lightKey(m)).length,
    },
  };
}
