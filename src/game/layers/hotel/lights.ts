import type * as THREE from "three";
import { LAMP, ROOM } from "../antessala/places";

/**
 * As luzes reais da portaria (auditoria 06/12, M3), com os números da Antessala completa (`antessala-hd/scene.js`
 * 440–472, mesmo three 0.186): o spot âmbar da lâmpada com sombra 2048 mais o preenchimento dela, a lua pela janela
 * em spot frio com sombra 1024, o hemisfério e o preenchimento frio da noite. Como na prova, a luz assada fica com o
 * rebatimento (o peso dos grupos A e B cai para `BOUNCE`) e a direta é destas luzes: sombra nítida, brilho e as paredes
 * acesas. A lanterna continua sendo da mão. No nível baixo o engine desliga o mapa de sombra; as luzes seguem.
 */

/** A lua da prova: de fora da janela oeste para o meio da sala. */
export const MOON = { from: [-2.2, 2.2, -0.95] as const, to: [0.2, 0.7, 0.05] as const };
/** Quanto da luz assada fica quando as luzes reais fazem a direta (a prova usa o lightmap como rebatimento). */
export const BOUNCE = { A: 0.45, B: 0.55 } as const;

export type HotelLights = { root: THREE.Group; update(lamp: number, moon: number, t?: number, still?: boolean, flash?: number): void; refresh(): void };

export function buildHotelLights(T: typeof THREE): HotelLights {
  const root = new T.Group();
  root.name = "luzes-portaria";
  const spot = new T.SpotLight(0xffc283, 6.2, 7, 1.2, 0.75, 2);
  spot.position.set(LAMP.x, LAMP.bulbY + 0.02, LAMP.z);
  spot.target.position.set(LAMP.x - 0.12, 0, LAMP.z + 0.1);
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 0.08;
  spot.shadow.bias = -0.00012;
  spot.shadow.normalBias = 0.006;
  spot.shadow.radius = 5;
  spot.userData.mainLight = true;
  const spill = new T.PointLight(0xffbd7a, 1.7, 7, 2);
  spill.position.set(LAMP.x - 0.03, LAMP.bulbY - 0.05, LAMP.z);
  const moon = new T.SpotLight(0x7ea2dc, 34, 9, 0.62, 0.85, 2);
  moon.position.set(...MOON.from);
  moon.target.position.set(...MOON.to);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.bias = -0.0002;
  moon.shadow.normalBias = 0.01;
  moon.shadow.radius = 4;
  const hemi = new T.HemisphereLight(0x35425e, 0x241a10, 0.8);
  const fill = new T.DirectionalLight(0x8ea6cc, 0.22);
  fill.position.set(-1.4, 1.6, 2.2);
  // a claridade da varanda entrando pela porta sul aberta
  const yard = new T.PointLight(0x6f8cc4, 0.9, 3.8, 2);
  yard.position.set(0, 1.85, ROOM.maxZ - 0.35);
  // a calha do norte está morrendo (prova `scene.js` 468–473): pisca fraco e é o que deixa ler o relógio, o quadro e a porta
  const tube = new T.PointLight(0xa9c8ba, 1.1, 3.6, 2);
  tube.position.set(-0.7, 2.3, ROOM.minZ + 0.85);
  root.add(spot, spot.target, spill, moon, moon.target, hemi, fill, yard, tube);
  // sombra sob demanda (prova B §1.6): desenhada uma vez; `refresh()` pede outra quando algo grande se move
  for (const l of [spot, moon]) {
    l.shadow.autoUpdate = false;
    l.shadow.needsUpdate = true;
  }
  const base = { spot: spot.intensity, spill: spill.intensity, moon: moon.intensity, yard: yard.intensity };
  return {
    root,
    refresh() {
      spot.shadow.needsUpdate = true;
      moon.shadow.needsUpdate = true;
    },
    update(lamp, moonW, t = 0, still = false, flash = 0) {
      // queda curta e irregular (`scene.js` 544); parada com movimento reduzido; morre junto com o apagão
      const on = still || Math.sin(t * 0.9) + Math.sin(t * 2.3) < 1.55;
      tube.intensity = (on ? 1.1 : 0.35 + 0.5 * Math.abs(Math.sin(t * 41))) * Math.min(1, lamp * 2);
      spot.intensity = base.spot * lamp;
      spill.intensity = base.spill * lamp;
      moon.intensity = base.moon * moonW;
      // F1: o relâmpago entra também pela porta da varanda (a mesma luz, mais forte por frações de segundo)
      yard.intensity = base.yard * (1 + flash * 4);
    },
  };
}
