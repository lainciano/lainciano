import type * as THREE from "three";

/**
 * A luz que chama (condução por sinais no mundo, 06/12): um halo quente e lento sobre o próximo ponto do episódio, sem
 * texto. Diferente do brilho da mira (`glow.ts`: rápido, só no que está ao alcance), este respira devagar e se vê de
 * longe; some de perto (a 1,3 m o aviso de interação assume) e muito longe. Um sprite aditivo, sem mexer nos
 * materiais do objeto (não briga com o brilho da mira). Movimento reduzido: intensidade fixa, sem respirar.
 *
 * Pedido à F1 (cadeia de quadro): trocar o halo por um realce de luz de verdade (a lâmpada mais próxima que esquenta
 * no ponto), quando houver API para isso.
 */

export const BEACON = {
  /** Rad/s da respiração (≈ 4 s por ciclo). */
  rate: 1.55,
  /** Opacidade mínima e máxima do halo. */
  min: 0.06,
  max: 0.24,
  /** Fixo com movimento reduzido. */
  still: 0.16,
  /** Some perto (o aviso assume) e longe demais (m). */
  near: 1.3,
  far: 9,
  /** Entra e sai devagar quando o ponto muda (s). */
  fade: 1.2,
} as const;

/** Opacidade do halo para a distância do olho e o tempo (puro, testado). */
export function beaconLevel(distance: number, t: number, reduced: boolean): number {
  if (distance < BEACON.near * 0.6 || distance > BEACON.far) return 0;
  const near = Math.min(1, Math.max(0, (distance - BEACON.near * 0.6) / (BEACON.near * 0.4)));
  const far = Math.min(1, Math.max(0, (BEACON.far - distance) / 2));
  const breath = reduced ? BEACON.still : BEACON.min + (BEACON.max - BEACON.min) * (0.5 + 0.5 * Math.sin(t * BEACON.rate));
  return breath * near * far;
}

export type Beacon = {
  readonly root: THREE.Object3D;
  /** O objeto que chama agora (null apaga, devagar). */
  set(target: THREE.Object3D | null): void;
  update(dt: number, t: number, eye: THREE.Vector3): void;
  /** Debug/testes: o alvo e a opacidade do último quadro. */
  state(): { target: string | null; opacity: number };
  dispose(): void;
};

export function createBeacon(T: typeof THREE, reduced: () => boolean): Beacon {
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
  let texture: THREE.CanvasTexture | null = null;
  if (canvas) {
    canvas.width = canvas.height = 64;
    const g = canvas.getContext("2d");
    if (g) {
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, "rgba(255,214,150,1)");
      grd.addColorStop(0.35, "rgba(255,170,90,0.45)");
      grd.addColorStop(1, "rgba(255,140,60,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
    }
  }
  const material = new T.SpriteMaterial({ map: texture, color: 0xffc890, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  const sprite = new T.Sprite(material);
  sprite.name = "chamado";
  sprite.renderOrder = 5;
  sprite.visible = false;
  sprite.userData.lit = false;
  const box = new T.Box3();
  const center = new T.Vector3();
  const size = new T.Vector3();
  const toEye = new T.Vector3();
  let target: THREE.Object3D | null = null;
  let mix = 0;
  let opacity = 0;

  const place = () => {
    if (!target) return;
    target.updateWorldMatrix(true, true);
    box.setFromObject(target);
    if (box.isEmpty()) return;
    box.getCenter(center);
    box.getSize(size);
    const s = Math.min(1.4, Math.max(0.28, Math.max(size.x, size.y, size.z) * 1.3));
    sprite.scale.set(s, s, 1);
  };

  return {
    root: sprite,
    set(next) {
      if (next === target) return;
      target = next;
      mix = 0;
      place();
    },
    update(dt, t, eye) {
      if (!target) {
        sprite.visible = false;
        opacity = 0;
        return;
      }
      // o alvo pode andar (o cachorro): segue o centro dele
      if (target.userData.dynamic !== false) place();
      mix = Math.min(1, mix + dt / BEACON.fade);
      // um passo para o olho (o halo não afunda dentro do objeto)
      toEye.copy(eye).sub(center);
      const distance = toEye.length();
      toEye.normalize().multiplyScalar(Math.min(0.25, sprite.scale.x * 0.35));
      sprite.position.copy(center).add(toEye);
      opacity = beaconLevel(distance, t, reduced()) * mix;
      material.opacity = opacity;
      sprite.visible = opacity > 0.002;
    },
    state: () => ({ target: target?.name ?? null, opacity }),
    dispose() {
      sprite.removeFromParent();
      material.dispose();
      texture?.dispose();
    },
  };
}
