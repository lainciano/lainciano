import type * as THREE from "three";
import { applyLight, type ApplyOutcome } from "../render/light/apply";
import type { RoomLight } from "../render/light/spec";
import { debugEnabled } from "../runtime/debug";
import type { GameCtx, LayerInstance, Own } from "./types";

/**
 * Luz assada de uma sala na alta fidelidade, comum a todas as camadas: tudo o que é estático passa a receber luz
 * assada (as peças soltas também; instâncias e esqueletos ficam com a luz plana), cada malha ganha uma chave de luz
 * estável, e o `.light.bin` é baixado e aplicado já no `load` da camada (o `enter` é síncrono). Malha sem pedaço válido
 * fica com luz plana: lança em desenvolvimento (salvo ao assar) e avisa no console em produção.
 */

/**
 * Dá a cada malha de `root` uma chave de luz estável (`userData.lightKey`, pelo caminho de índices desde a raiz), sem
 * mexer no nome (outras partes procuram malhas pelo nome). Malha do lote usa o próprio nome (já único). Geometria
 * compartilhada por duas malhas é separada (`cloneGeo`): cada malha guarda a própria luz nos atributos.
 */
export function nameStatic(root: THREE.Object3D, prefix: string, cloneGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry): void {
  const seen = new Set<THREE.BufferGeometry>();
  const walk = (o: THREE.Object3D, path: string) => {
    o.children.forEach((c, i) => {
      const p = path ? `${path}.${i}` : String(i);
      const mesh = c as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.userData.lightKey = mesh.name.startsWith(`${prefix}:lote:`) ? mesh.name : `${prefix}:${p}`;
        if (seen.has(mesh.geometry)) mesh.geometry = cloneGeo(mesh.geometry);
        seen.add(mesh.geometry);
      }
      walk(c, p);
    });
  };
  walk(root, "");
}

/** O material (ou algum da lista) recebe luz assada? Emissor (`lit: false`) nunca: não é superfície que reflete. */
export const receivesBaked = (mesh: THREE.Mesh): boolean =>
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => {
    const surface = m.userData.surface as { lit?: boolean; baked?: boolean } | undefined;
    return surface?.lit === true && surface.baked === true;
  });

const fixedMesh = (o: THREE.Object3D): o is THREE.Mesh => {
  const mesh = o as THREE.Mesh;
  return !!mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh;
};

export async function lightUpRoom(
  three: typeof THREE,
  hd: NonNullable<GameCtx["hd"]>,
  root: THREE.Group,
  own: Own,
  signal: AbortSignal,
  room: { prefix: string; url: string; spec: RoomLight },
): Promise<NonNullable<LayerInstance["light"]> & { outcome: ApplyOutcome }> {
  root.traverse((o) => {
    if (!fixedMesh(o)) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => hd.kit.baked(m)) : hd.kit.baked(o.material);
  });
  nameStatic(root, room.prefix, (g) => own(g.clone()));
  const meshes = () => {
    const list: THREE.Mesh[] = [];
    root.traverse((o) => {
      if (fixedMesh(o) && receivesBaked(o)) list.push(o);
    });
    return list;
  };
  const search = typeof window === "undefined" ? "" : window.location.search;
  const baking = process.env.NODE_ENV !== "production" && /[?&]assar=/.test(search);
  const file = await hd.loadLight(room.url, signal);
  // Prova do caminho de falha (`&luz=velha`, só com debug): finge que a geometria mudou depois do assado.
  const stale = debugEnabled(search) && /[?&]luz=velha/.test(search);
  if (stale && file?.chunks[0]) file.chunks[0] = { ...file.chunks[0], hash: (file.chunks[0].hash + 1) >>> 0 };
  const outcome = applyLight(three, meshes(), file, { checkHash: process.env.NODE_ENV !== "production" || stale });
  if (outcome.flat.length > 0 && !baking) {
    const msg = `[jogo] luz assada (${room.prefix}): ${outcome.flat.length} malha(s) com luz plana (${outcome.flat[0].name}: ${outcome.flat[0].reason}); rode \`pnpm game:bake ${room.prefix}\``;
    if (process.env.NODE_ENV !== "production") throw new Error(msg);
    console.error(msg);
  }
  return { spec: room.spec, meshes, outcome };
}
