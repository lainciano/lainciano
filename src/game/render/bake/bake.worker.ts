/// <reference lib="webworker" />
import { deserializeLight, type WireLight } from "./collect";
import { buildBvh, traceIrradiance, type BakeGeometry, type Receivers } from "./tracer";

/** Worker do assador: recebe a cena uma vez e devolve fatias de receptores traçadas (ver `run.ts`). */
type State = { geo: BakeGeometry; bvh: unknown; light: ReturnType<typeof deserializeLight>; rec: Receivers };
let state: State | null = null;

self.onmessage = (e: MessageEvent) => {
  const m = e.data as
    | { type: "init"; geo: BakeGeometry; light: WireLight; positions: Float32Array; normals: Float32Array }
    | { type: "job"; from: number; to: number; samples: number; bounces: number; seed: number; directSamples?: number };
  if (m.type === "init") {
    state = { geo: m.geo, bvh: buildBvh(m.geo), light: deserializeLight(m.light), rec: { positions: m.positions, normals: m.normals } };
    self.postMessage({ type: "ready" });
    return;
  }
  if (!state) return;
  const r = traceIrradiance(state.geo, state.bvh, state.light, state.rec, { samples: m.samples, bounces: m.bounces, seed: m.seed, from: m.from, to: m.to, directSamples: m.directSamples });
  const transfer: ArrayBuffer[] = [r.A.buffer, r.B.buffer, r.dirA.buffer, r.dirB.buffer, r.S.buffer].map((b) => b as ArrayBuffer);
  if (r.direct) transfer.push(...[r.direct.A.buffer, r.direct.B.buffer, r.direct.S.buffer].map((b) => b as ArrayBuffer));
  self.postMessage({ type: "done", from: m.from, r }, transfer);
};
