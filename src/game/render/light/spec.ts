/**
 * O que uma sala declara sobre a própria luz (spec do transplante §3.1): até 2 grupos principais (cor e direção
 * assadas, peso por uniforme) e até 4 secundários (cor fixa, só intensidade assada), e os emissores de cada grupo.
 * O assador lê isto; o jogo só lê o resultado. Puro.
 */

export type V3 = readonly [number, number, number];
/** Linear. */
export type Rgb = readonly [number, number, number];
export type MainGroup = "A" | "B";
export type SecGroup = 0 | 1 | 2 | 3;

export type Emitter =
  | { kind: "rect"; group: MainGroup | SecGroup; corners: readonly [V3, V3, V3, V3]; radiance: Rgb; twoSided?: boolean }
  | { kind: "sphere"; group: MainGroup | SecGroup; center: V3; radius: number; radiance: Rgb }
  | { kind: "portal"; group: MainGroup | SecGroup; corners: readonly [V3, V3, V3, V3]; sky: (dir: V3) => Rgb };

export type RoomLight = {
  room: string;
  /** Nomes para o painel e o relatório. */
  main: { A: string; B: string | null };
  /** Até 4. */
  secondary: readonly (string | null)[];
  /** Cor fixa de cada secundário (mesmo tamanho de `secondary`). */
  secondaryColor: readonly Rgb[];
  emitters: readonly Emitter[];
  /** Piso de luz somado ao grupo A (0 vale). */
  ambient: Rgb;
};

const sub = (a: V3, b: V3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/** Área do quadrilátero plano (dois triângulos). */
function quadArea(c: readonly [V3, V3, V3, V3]): number {
  return (len(cross(sub(c[1], c[0]), sub(c[2], c[0]))) + len(cross(sub(c[2], c[0]), sub(c[3], c[0])))) / 2;
}

export function emitterArea(e: Emitter): number {
  return e.kind === "sphere" ? 4 * Math.PI * e.radius * e.radius : quadArea(e.corners);
}

/** Direções fixas (semente 1, espiral de Fibonacci no hemisfério) para a radiância média do céu de um portal. */
const SKY_DIRS: V3[] = Array.from({ length: 64 }, (_, i) => {
  const y = 1 - (i + 0.5) / 64;
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.399963229728653;
  return [r * Math.cos(a), y, r * Math.sin(a)] as V3;
});

function meanRadiance(e: Emitter): Rgb {
  if (e.kind !== "portal") return e.radiance;
  const acc = [0, 0, 0];
  for (const d of SKY_DIRS) {
    const c = e.sky(d);
    acc[0] += c[0];
    acc[1] += c[1];
    acc[2] += c[2];
  }
  return [acc[0] / SKY_DIRS.length, acc[1] / SKY_DIRS.length, acc[2] / SKY_DIRS.length];
}

/** Potência emitida (π · radiância · área), usada para escolher o emissor na amostragem direta. */
export function emitterPower(e: Emitter): Rgb {
  const L = meanRadiance(e);
  const k = Math.PI * emitterArea(e);
  return [L[0] * k, L[1] * k, L[2] * k];
}

export function validateRoomLight(spec: RoomLight): string[] {
  const out: string[] = [];
  if (spec.secondary.length > 4) out.push(`mais de 4 secundários (${spec.secondary.length})`);
  if (spec.secondaryColor.length !== spec.secondary.length) out.push("secondaryColor com tamanho diferente de secondary");
  spec.emitters.forEach((e, i) => {
    const tag = `emissor ${i}`;
    if (typeof e.group === "number") {
      if (!spec.secondary[e.group]) out.push(`${tag}: grupo secundário ${e.group} sem nome`);
    } else if (e.group === "B" && spec.main.B === null) out.push(`${tag}: grupo B não existe nesta sala`);
    if (!(emitterArea(e) > 1e-6)) out.push(`${tag}: área degenerada`);
    if (e.kind === "sphere" && !(e.radius > 0)) out.push(`${tag}: raio inválido`);
    const L = meanRadiance(e);
    if (L.some((v) => !Number.isFinite(v) || v < 0)) out.push(`${tag}: radiância negativa ou inválida`);
  });
  if (spec.ambient.some((v) => !Number.isFinite(v) || v < 0)) out.push("ambient inválido");
  return out;
}
