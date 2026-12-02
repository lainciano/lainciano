import type * as THREE from "three";

/**
 * Descarta um modelo do laboratório: os `userData.labDispose` de cada nó (mãos e celulares liberam o que o `own` não
 * conhece) e depois o coletor do `own` (`drain`). Um erro num descarte não impede os outros. Usado pelo `clearCurrent`
 * e pela auditoria (que monta modelos só para medir).
 */
export function disposeModel(root: THREE.Object3D, drain: () => void): void {
  root.traverse((o) => {
    const dispose = o.userData.labDispose as (() => void) | undefined;
    if (!dispose) return;
    try {
      dispose();
    } catch (error) {
      console.error("[lab] erro ao descartar o modelo", error);
    }
  });
  drain();
}
