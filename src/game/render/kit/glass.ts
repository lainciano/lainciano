import type * as THREE from "three";
import type { MaterialKit } from "../materials";
import { blotches, grain, jagged, mulberry, type Draw } from "../paint";

/**
 * Textura do vidro do kit (B13, `kit.glass`): sujeira que se vê DE LONGE sobre um vidro limpo. RGBA em 128 px: um véu de
 * pó quase transparente, manchas de umidade, dedos, escorridos, o pó que assenta no pé do painel (v baixo) e, se `band` > 0, a
 * faixa diagonal de reflexo (a janela refletida) com a força dada. O RGB é neutro (a cor do vidro vem do `tint` do material,
 * que multiplica), o alfa é o que a textura conta. Sem `envMap`: o reflexo é pintado, nunca calculado.
 */
export type GlassLook = { band: number; dirt: number; seed: number };

export const drawGlass = ({ band, dirt, seed }: GlassLook): Draw => (g, w, h) => {
  const r = mulberry(seed);
  g.clearRect(0, 0, w, h);
  // véu de pó: quase nada, o suficiente para o vidro não ser um buraco
  g.fillStyle = "rgba(255,255,255,0.03)";
  g.fillRect(0, 0, w, h);
  // faixa de reflexo, diagonal, com duas bordas
  if (band > 0) {
    for (const [off, wd, a] of [
      [0.18, 0.1, 0.55],
      [0.34, 0.04, 0.3],
    ] as const) {
      const x0 = w * off;
      g.save();
      g.globalAlpha = band * a;
      g.beginPath();
      g.moveTo(x0, 0);
      g.lineTo(x0 + w * wd, 0);
      g.lineTo(x0 + w * wd - h * 0.5, h);
      g.lineTo(x0 - h * 0.5, h);
      g.closePath();
      const lg = g.createLinearGradient(x0, 0, x0 + w * wd, 0);
      lg.addColorStop(0, "rgba(255,255,255,0)");
      lg.addColorStop(0.5, "rgba(255,255,255,1)");
      lg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = lg;
      g.fill();
      g.restore();
    }
  }
  // manchas de umidade e gordura (cinza-amarronzado, alfa que vem do `blotches`)
  g.save();
  g.globalAlpha = Math.min(1, dirt);
  blotches(g, w, h, r, 6, [150, 140, 118], 2.2, 0.4);
  blotches(g, w, h, r, 14, [220, 214, 196], 2.8, 0.2);
  g.restore();
  // pó assentado no pé do painel
  const dust = g.createLinearGradient(0, h, 0, h * 0.7);
  dust.addColorStop(0, `rgba(176,166,142,${0.6 * dirt})`);
  dust.addColorStop(1, "rgba(176,166,142,0)");
  g.fillStyle = dust;
  g.fillRect(0, h * 0.7, w, h * 0.3);
  // escorridos
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `rgba(196,186,160,${(0.12 + r() * 0.2) * dirt})`;
    g.fillRect(r() * w, r() * h * 0.3, 1 + r() * 1.5, h * (0.25 + r() * 0.5));
  }
  // dedos: ovais, na altura da mão
  for (let i = 0; i < 4; i++) {
    g.fillStyle = `rgba(232,226,208,${0.16 * dirt + r() * 0.14})`;
    jagged(g, w * (0.3 + r() * 0.5), h * (0.4 + r() * 0.2), 2.5 + r() * 3, r, 9, 1, 1.5);
    g.fill();
  }
  grain(g, w, h, r, 4);
};

export type GlassOptions = {
  /** Cor do vidro (multiplica o RGB neutro da textura): verde-azulado de vidro velho por padrão. */
  tint?: number | string;
  /** Multiplicador do alfa da textura (0..1). */
  opacity?: number;
  /** Força da faixa diagonal de reflexo (0 = sem faixa). */
  band?: number;
  /** Quantidade de sujeira (0..1). */
  dirt?: number;
};

const cache = new WeakMap<MaterialKit, Map<string, THREE.MeshBasicMaterial>>();

/**
 * Vidro do kit (B13): `Basic` transparente com a sujeira e o reflexo PINTADOS (sem `envMap`, sem luz), `depthWrite` desligado,
 * uma só passada, FORA do `kit.baked` (o `Basic` volta como está). Um material por combinação, compartilhado e descartado com o
 * kit. Quem o usa põe a malha em `renderOrder` 3 (o que é transparente de dentro, em 2), `castShadow`/`receiveShadow` falsos e
 * `userData.noPick = true` (o vidro nunca é o alvo da mira). É uma função (e não um método de `MaterialKit`) para não mexer
 * nos kits falsos dos testes.
 */
export function kitGlass(kit: MaterialKit, o: GlassOptions = {}): THREE.MeshBasicMaterial {
  const tint = o.tint ?? 0xc6d4cc;
  const opacity = o.opacity ?? 1;
  const band = o.band ?? 0;
  const dirt = o.dirt ?? 0.7;
  const key = `${tint}:${opacity}:${band}:${dirt}`;
  let mine = cache.get(kit);
  if (!mine) cache.set(kit, (mine = new Map()));
  const hit = mine.get(key);
  if (hit) return hit;
  const map = kit.texture(`vidro:b${band}:d${dirt}`, drawGlass({ band, dirt, seed: 9100 + Math.round(band * 10) + Math.round(dirt * 100) }), 128);
  const mat = kit.basic({ map, color: tint, transparent: true, opacity, depthWrite: false });
  mat.name = "vidro";
  mine.set(key, mat);
  return mat;
}
