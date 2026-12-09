import type * as THREE from "three";
import { createGlassRain, type GlassQuad } from "../../render/life/glassRain";
import { approachWet, LIFE, LIFE_MAX } from "../../render/life/levels";
import { createDust, createSteam, type SteamSource, type V3 } from "../../render/life/motes";
import { createRainFall } from "../../render/life/rainFall";
import { rainField, type Box3, type RainRegion } from "../../render/life/rainField";
import { createStorm, flashOf, stepStorm, strikeNow, type StormState } from "../../render/life/storm";
import type { Level } from "../../runtime/level";
import { COPA, COPA_WINDOW, VARANDA } from "../antessala/annex";
import { LAMP, ROOM, WINDOW } from "../antessala/places";
import type { Coffee } from "./episode";

/**
 * A vida da portaria (F1, auditoria ingrediente 10; prova `vivo.js`, `scene.js` 519–552, `main.js` 569–577): gotas no
 * vidro da janela, a chuva lá fora (atrás da janela, na fresta da copa e em volta da varanda, com a goteira do beiral),
 * o relâmpago (sobe a lua, o luar assado, a névoa da janela, a claridade da porta e o lá fora; nenhuma luz nova), o vapor
 * da chaleira, do bule e da caneca da copa, e a poeira no cone da lâmpada. O estado é por dados (`render/life/storm.ts`,
 * `steamFor`); aqui só a pose de cada coisa na planta e a ligação com o episódio.
 */

/* ------------------------------------------------------------------ vapor pelo café (puro) */

export type SteamPower = { kettle: number; pot: number; mug: number };

/** Quanto vapor cada fonte solta conforme o café e há quantos segundos ele está nesse passo. */
export function steamFor(coffee: Coffee, since: number): SteamPower {
  const s = Math.max(0, Number.isFinite(since) ? since : 0);
  switch (coffee) {
    case "fogo":
      // a água esquentando: o vapor começa fino e cresce até a chaleira cantar
      return { kettle: 0.15 + 0.45 * Math.min(1, s / 25), pot: 0, mug: 0 };
    case "cantou":
      return { kettle: 1, pot: 0, mug: 0 };
    case "po":
      return { kettle: 0.7, pot: 0, mug: 0 };
    case "coado":
      // o bule acabou de receber a água: forte e esfriando devagar
      return { kettle: 0.25 * Math.exp(-s / 30), pot: 0.35 + 0.65 * Math.exp(-s / 90), mug: 0 };
    case "caneca":
      return { kettle: 0, pot: 0.3, mug: 0.45 + 0.55 * Math.exp(-s / 120) };
    case "bebido":
      return { kettle: 0, pot: 0.2, mug: 0 };
    default:
      return { kettle: 0, pot: 0, mug: 0 };
  }
}

/* ------------------------------------------------------------------ a planta da vida */

/** O vidro das três básculas da janela oeste (a mesma conta de `antessala/shell.ts` `buildWindow`). */
export function windowQuads(T: typeof THREE): GlassQuad[] {
  const zc = (WINDOW.z0 + WINDOW.z1) / 2;
  const hw = (WINDOW.z1 - WINDOW.z0) / 2;
  const H = WINDOW.top - WINDOW.sill;
  const fx = -0.12;
  const fi = hw - 0.02;
  const inner = 2 * fi - 0.08;
  const PH = (H - 0.1) / 3;
  const w = inner - 0.044;
  const h = PH - 0.044;
  const quads: GlassQuad[] = [];
  for (let i = 0; i < 3; i++) {
    const y = WINDOW.sill + 0.04 + PH * (i + 0.5);
    const m = new T.Matrix4().makeTranslation(WINDOW.wallX + fx, y, zc);
    if (i === 1) m.multiply(new T.Matrix4().makeRotationZ(-0.38));
    // 6 mm para o lado da sala (o vidro é transparente e não escreve profundidade; a gota fica na frente dele)
    m.multiply(new T.Matrix4().makeTranslation(0.006, 0, 0));
    m.multiply(new T.Matrix4().makeRotationY(Math.PI / 2));
    quads.push({ matrix: m, w, h, at: [0.03, y - h / 2 - WINDOW.sill] });
  }
  return quads;
}

const BOTTOM = -0.55;
const TOP = 4.2;

/** Onde a chuva cai (fora do prédio, da copa e do telhado da varanda). */
export const RAIN_REGIONS: RainRegion[] = [
  // atrás da janela oeste, até o lago pintado
  { min: [-3.45, BOTTOM, -2.4], max: [ROOM.minX - 0.22, TOP, 0.6], density: 24, lit: 1, glow: [ROOM.minX - 0.2, (WINDOW.sill + WINDOW.top) / 2, (WINDOW.z0 + WINDOW.z1) / 2] },
  // a fresta entre a janela alta da copa e o muro
  { min: [COPA.maxX + 0.12, BOTTOM, COPA_WINDOW.z0 - 0.5], max: [COPA.maxX + 0.95, TOP, COPA_WINDOW.z1 + 0.5], density: 24, lit: 0.8, glow: [COPA.maxX + 0.1, (COPA_WINDOW.sill + COPA_WINDOW.top) / 2, (COPA_WINDOW.z0 + COPA_WINDOW.z1) / 2] },
  // a frente da varanda e o jardim
  { min: [-7, BOTTOM, VARANDA.maxZ + 0.04], max: [7, TOP, VARANDA.maxZ + 6.5], density: 3, lit: 1, glow: [0, 1.4, VARANDA.maxZ - 0.4] },
  // os lados da varanda
  { min: [-7, BOTTOM, VARANDA.minZ - 0.1], max: [7, TOP, VARANDA.maxZ + 0.04], density: 4, lit: 1, glow: [0, 1.4, (VARANDA.minZ + VARANDA.maxZ) / 2] },
  // a goteira do beiral: uma cortina fina e acesa logo na borda do telhado
  { min: [VARANDA.minX - 0.1, BOTTOM, VARANDA.maxZ + 0.04], max: [VARANDA.maxX + 0.1, VARANDA.h, VARANDA.maxZ + 0.14], density: 120, lit: 1, glow: [0, 1.4, VARANDA.maxZ - 0.4] },
];

/** O que é coberto: o prédio (portaria e copa) e o telhado da varanda. */
export const RAIN_COVER: Box3[] = [
  { min: [ROOM.minX - 0.21, 0, ROOM.minZ - 0.21], max: [COPA.maxX + 0.11, 0, VARANDA.minZ] },
  { min: [VARANDA.minX - 0.12, 0, VARANDA.minZ - 0.2], max: [VARANDA.maxX + 0.12, 0, VARANDA.maxZ + 0.035] },
];

/* ------------------------------------------------------------------ a ligação */

export type LifeAnchors = { kettle: V3; pot: V3; mug: V3 };
/** O lá fora pintado que o relâmpago clareia: material e a cor de base (emissiva ou difusa). */
export type OutsidePaint = { mat: THREE.Material & { color?: THREE.Color; emissive?: THREE.Color }; key: "color" | "emissive"; base: THREE.Color };

export type HotelLife = {
  root: THREE.Group;
  /** Raio agora (o trovão do áudio, `?raio=`, debug). */
  strike(strength: number): void;
  update(dt: number, t: number, o: { raining: boolean; coffee: Coffee; lamp: number; level: Level; reduced: boolean }): { flash: number };
  debug(): { flash: number; wet: number; level: Level; raining: boolean; steam: SteamPower; untilNext: number };
  dispose(): void;
};

export type LifeDebug = { hold?: number; every?: number; rain?: boolean; steam?: boolean };

/**
 * Lê `?raio=`, `?chuva=` e `?vapor=` (só com o debug): `raio=1` prende o clarão no alto (foto), `raio=ciclo` cai a cada
 * 6 s, `chuva=1` molha sem o episódio, `vapor=1` acende as três fontes da copa.
 */
export function lifeDebug(search: string): LifeDebug {
  const q = new URLSearchParams(search);
  const raio = q.get("raio");
  const out: LifeDebug = {};
  if (raio === "ciclo") out.every = 6;
  else if (raio !== null && raio !== "0") {
    const v = Number(raio);
    out.hold = Number.isFinite(v) && v > 0 && v <= 1 ? (v === 1 ? 0.85 : v) : 0.85;
  }
  if (q.get("chuva") === "1") out.rain = true;
  if (q.get("vapor") === "1") out.steam = true;
  return out;
}

export function createHotelLife(T: typeof THREE, anchors: LifeAnchors, outside: OutsidePaint[], opts: { seed?: number; debug?: LifeDebug } = {}): HotelLife {
  const root = new T.Group();
  root.name = "vida-portaria";
  const glass = createGlassRain(T, windowQuads(T));
  const rain = createRainFall(T, rainField(RAIN_REGIONS, RAIN_COVER, 1717, 3200), { top: TOP, bottom: BOTTOM, color: [0.16, 0.2, 0.27] });
  const steam = createSteam(T, LIFE_MAX.steam);
  const dust = createDust(T, [LAMP.x, LAMP.bulbY - 0.04, LAMP.z], LIFE_MAX.dust, { top: 0.12, spread: 0.65, length: 1.4 });
  root.add(glass.mesh, rain.mesh, steam.points, dust.points);
  const dbg = opts.debug ?? {};
  let storm: StormState = createStorm(opts.seed ?? 4404);
  let wet = 0;
  let flash = 0;
  let pending: number | null = null;
  let lastCoffee: Coffee | null = null;
  let since = 0;
  let cycle = 0;
  let last = { raining: false, level: "alto" as Level, steam: steamFor("nada", 0) };
  const tmp = new T.Color();
  const sky = new T.Color(0.55, 0.68, 0.95);
  const skyK = new T.Color();

  return {
    root,
    strike(strength) {
      pending = Math.max(pending ?? 0, strength);
    },
    update(dt, t, o) {
      const raining = o.raining || dbg.rain === true;
      const env = { raining, reduced: o.reduced };
      if (pending !== null) {
        storm = strikeNow(storm, pending, env);
        pending = null;
      }
      if (dbg.every) {
        cycle += dt;
        if (cycle >= dbg.every) {
          cycle = 0;
          storm = strikeNow(storm, 1, env);
        }
      }
      const r = stepStorm(storm, dt, env);
      storm = r.state;
      flash = dbg.hold ?? r.flash;
      // com movimento reduzido nem a foto passa do clarão suave
      if (dbg.hold && o.reduced) flash = Math.min(flash, flashOf({ age: 0.45, strength: 1, soft: true, phase: 0 }));
      wet = dbg.rain ? 1 : approachWet(wet, raining, dt);
      const L = LIFE[o.level];
      const still = o.reduced;
      // a lâmpada âmbar no alto de cada gota (e um tanto do frio da lua)
      const lamp = Math.max(0, o.lamp);
      glass.update({ t: still ? t * 0.35 : t, wet, flash, q: L.glass, room: [0.28 * lamp + 0.02, 0.17 * lamp + 0.03, 0.08 * lamp + 0.05] });
      rain.update({ t, amount: raining ? Math.max(wet, 0.001) : 0, level: L.rain, flash });
      if (o.coffee !== lastCoffee) {
        lastCoffee = o.coffee;
        since = 0;
      } else since += dt;
      const power = dbg.steam ? { kettle: 1, pot: 0.8, mug: 0.8 } : steamFor(o.coffee, since);
      const lit: V3 = [0.34, 0.32, 0.29];
      const fire: V3 = power.kettle > 0 && (o.coffee === "fogo" || o.coffee === "cantou" || o.coffee === "po") ? [0.5, 0.4, 0.33] : lit;
      const sources: SteamSource[] = [
        { at: anchors.kettle, power: power.kettle, tint: fire, speed: o.coffee === "cantou" ? 0.32 : 0.16, rise: o.coffee === "cantou" ? 0.42 : 0.28 },
        { at: anchors.pot, power: power.pot, tint: lit, speed: 0.09, rise: 0.24 },
        { at: anchors.mug, power: power.mug, tint: lit, speed: 0.075, rise: 0.19 },
      ];
      steam.update({ t, perSource: L.steam, sources, still });
      dust.update({ t, count: L.dust, lamp, still });
      // o lá fora pintado clareia (o céu, o lago e a névoa atrás da janela)
      for (const p of outside) {
        const c = p.mat[p.key];
        if (!c) continue;
        tmp.copy(p.base).multiplyScalar(1 + flash * 5);
        c.copy(tmp).add(skyK.copy(sky).multiplyScalar(flash * 0.35));
      }
      last = { raining, level: o.level, steam: power };
      return { flash };
    },
    debug: () => ({ flash, wet, level: last.level, raining: last.raining, steam: last.steam, untilNext: storm.untilNext }),
    dispose() {
      for (const p of outside) p.mat[p.key]?.copy(p.base);
      glass.dispose();
      rain.dispose();
      steam.dispose();
      dust.dispose();
      root.removeFromParent();
    },
  };
}
