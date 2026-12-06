import type * as THREE from "three";
import { encodeOct, encodeRgbm } from "./codec";
import { BYTES_PER_VERTEX, geometryHash, LAYOUT, type LightFile } from "./format";
import type { Rgb } from "./spec";

/** Luz plana de quem não tem pedaço válido: cinza escuro no grupo A, nada em B e nos secundários. */
export const FLAT_LIGHT: Rgb = [0.18, 0.18, 0.18];

/** Chave que casa a malha com o pedaço do arquivo: `userData.lightKey` (posta pela camada) ou o nome. */
export const lightKey = (mesh: THREE.Object3D): string => (mesh.userData.lightKey as string | undefined) ?? mesh.name;

export type ApplyOutcome = { applied: string[]; flat: { name: string; reason: "ausente" | "hash" | "contagem" }[] };

function flatData(count: number): Uint8Array {
  const data = new Uint8Array(count * BYTES_PER_VERTEX);
  const rec = new Uint8Array(BYTES_PER_VERTEX);
  encodeRgbm(FLAT_LIGHT[0], FLAT_LIGHT[1], FLAT_LIGHT[2], rec, LAYOUT.la);
  encodeOct(0, 1, 0, rec, LAYOUT.da);
  encodeOct(0, 1, 0, rec, LAYOUT.db);
  for (let i = 0; i < count; i++) data.set(rec, i * BYTES_PER_VERTEX);
  return data;
}

function attach(three: typeof THREE, geo: THREE.BufferGeometry, data: Uint8Array) {
  const buffer = new three.InterleavedBuffer(data, BYTES_PER_VERTEX);
  geo.setAttribute("aLa", new three.InterleavedBufferAttribute(buffer, 4, LAYOUT.la, true));
  geo.setAttribute("aDa", new three.InterleavedBufferAttribute(buffer, 2, LAYOUT.da, true));
  geo.setAttribute("aLb", new three.InterleavedBufferAttribute(buffer, 4, LAYOUT.lb, true));
  geo.setAttribute("aDb", new three.InterleavedBufferAttribute(buffer, 2, LAYOUT.db, true));
  geo.setAttribute("aLs", new three.InterleavedBufferAttribute(buffer, 4, LAYOUT.ls, true));
}

/**
 * Liga a luz assada às malhas pelo `name` (um só buffer intercalado por malha: uma subida à placa). Malha sem pedaço
 * válido recebe a luz plana e vai para `flat`. `checkHash` só em desenvolvimento (emenda da revisão: seno e cosseno
 * variam entre motores JS; em produção basta nome e contagem).
 */
export function applyLight(three: typeof THREE, meshes: readonly THREE.Mesh[], file: LightFile | null, opts: { checkHash: boolean }): ApplyOutcome {
  const out: ApplyOutcome = { applied: [], flat: [] };
  const byName = new Map(file?.chunks.map((c) => [c.name, c]) ?? []);
  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const count = geo.attributes.position.count;
    const key = lightKey(mesh);
    const chunk = byName.get(key);
    let reason: ApplyOutcome["flat"][number]["reason"] | null = null;
    if (!chunk) reason = "ausente";
    else if (chunk.vertexCount !== count) reason = "contagem";
    else if (opts.checkHash && geometryHash(geo.attributes.position.array, geo.attributes.normal.array) !== chunk.hash) reason = "hash";
    if (reason || !chunk) {
      attach(three, geo, flatData(count));
      out.flat.push({ name: key, reason: reason ?? "ausente" });
    } else {
      attach(three, geo, chunk.data);
      out.applied.push(key);
    }
  }
  return out;
}
