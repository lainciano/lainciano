import { ellipsoid, noise3, orient, polygonize, roundCone, settle, simplify, skinWeight, smax, smin, v3, type Field, type Part, type Vec3 } from "../../../../player/sculpt";
import { BONE_INDEX, BONES, type BoneId } from "./skeleton";

/**
 * Corpo do Vigia esculpido (F4, 06/12): o "porco-espinho" de tubos e cartões vira uma superfície contínua só,
 * com a anatomia de um cachorro médio robusto (forma estudada no "Patient Pup Dog", cores do Tiago): caixa
 * torácica funda até o cotovelo, barriga recolhida, lombo, garupa, escápulas e ombros marcados, braço e
 * antebraço, coxa larga, jarrete angulado, patas com dedos, pescoço grosso, crânio largo com o stop, bochechas,
 * focinho afinando, trufa, mandíbula, orelhas semicaídas (sobem e dobram para a frente) e o rabo.
 * Tudo na pose de repouso do esqueleto (em pé), no referencial dele (+z frente, +y cima, +x esquerda do cachorro).
 * Pesos: osso da primitiva mais próxima, dividindo só com pai/filho. Cor por vértice: preto com caramelo nas
 * patas, peito, sobrancelhas e lateral do focinho, tigrado onde o preto encontra o caramelo. `aFur` leva a direção
 * do pelo (o osso, deitado para trás e para baixo) e o comprimento, para o shader desenhar os fios.
 */

/** Uma malha com ossos e pelo (o corpo, ou a versão leve das cascas). */
export type DogMesh = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  fur: Float32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  indices: Uint32Array;
};

export type SculptedDog = {
  /** A versão leve da malha, base das cascas de pelo. */
  shell: DogMesh;
  /** Centro dos olhos (esquerdo, direito), assentados nas órbitas esculpidas. */
  eyes: [Vec3, Vec3];
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  /** Direção do pelo (xyz) e comprimento (w, 0..1). */
  fur: Float32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  indices: Uint32Array;
};

const P = (id: BoneId): Vec3 => [...BONES[BONE_INDEX[id]].head] as Vec3;
const B = (id: BoneId) => BONE_INDEX[id];

/** `ratio`: quanto a distância aproximada da primitiva pode encolher em relação à real (elipsoide e forma achatada). */
type Prim = { d: Field; bone: number; k: number; ball: { c: Vec3; r: number }; ratio: number };

const cone = (a: Vec3, b: Vec3, ra: number, rb: number, bone: number, k: number, squash: Vec3 = [1, 1, 1]): Prim => {
  const c = v3.lerp(a, b, 0.5);
  return {
    d: (x, y, z) => {
      const sx = (x - c[0]) / squash[0] + c[0];
      const sy = (y - c[1]) / squash[1] + c[1];
      const sz = (z - c[2]) / squash[2] + c[2];
      return roundCone(sx, sy, sz, a, b, ra, rb) * Math.min(...squash);
    },
    bone,
    k,
    ball: { c, r: v3.len(v3.sub(b, a)) / 2 + Math.max(ra, rb) * Math.max(...squash) },
    ratio: Math.min(...squash) / Math.max(...squash),
  };
};
/** Aba achatada (orelha): cone arredondado num referencial, com a espessura (`n`) reduzida a `thin`. */
const flap = (a: Vec3, b: Vec3, ra: number, rb: number, n: Vec3, thin: number, bone: number, k: number): Prim => {
  const ex = v3.norm(v3.sub(b, a));
  const ey = v3.ortho(n, ex);
  const ez = v3.cross(ex, ey);
  const len = v3.len(v3.sub(b, a));
  return {
    d: (x, y, z) => {
      const dx = x - a[0];
      const dy = y - a[1];
      const dz = z - a[2];
      const lx = dx * ex[0] + dy * ex[1] + dz * ex[2];
      const ly = (dx * ey[0] + dy * ey[1] + dz * ey[2]) / thin;
      const lz = dx * ez[0] + dy * ez[1] + dz * ez[2];
      return roundCone(lx, ly, lz, [0, 0, 0], [len, 0, 0], ra, rb) * thin;
    },
    bone,
    k,
    ball: { c: v3.lerp(a, b, 0.5), r: len / 2 + ra },
    ratio: thin,
  };
};
const ell = (c: Vec3, r: Vec3, bone: number, k: number, ex: Vec3 = [1, 0, 0], ey: Vec3 = [0, 1, 0]): Prim => {
  const exn = v3.norm(ex);
  const eyn = v3.ortho(ey, exn);
  const ez = v3.cross(exn, eyn);
  return { d: (x, y, z) => ellipsoid(x, y, z, c, exn, eyn, ez, r), bone, k, ball: { c, r: Math.max(...r) }, ratio: Math.min(...r) / Math.max(...r) };
};

/** As primitivas de um lado (x > 0) e as do meio; o outro lado é o espelho. */
function primitives(): Prim[] {
  const mid: Prim[] = [];
  const side = (s: 1 | -1): Prim[] => {
    const L = s === 1 ? "L" : "R";
    const X = (p: Vec3): Vec3 => [p[0] * s, p[1], p[2]];
    const id = (base: string) => B(`${base}${L}` as BoneId);
    return [
      // escápula e ombro
      ell(X([0.062, 0.455, 0.235]), [0.03, 0.085, 0.06], id("scapula"), 0.03, [0, 0.4, 1], [0.15, 1, -0.3]),
      ell(X([0.075, 0.415, 0.262]), [0.044, 0.05, 0.05], id("upperArm"), 0.025),
      // braço e antebraço
      cone(X([0.078, 0.425, 0.258]), X([0.08, 0.305, 0.178]), 0.047, 0.036, id("upperArm"), 0.022, [0.85, 1, 1]),
      cone(X([0.08, 0.3, 0.178]), X([0.08, 0.09, 0.212]), 0.031, 0.024, id("foreArm"), 0.014, [0.85, 1, 1]),
      // metacarpo e pata (dedos juntos, almofada)
      cone(X([0.08, 0.09, 0.212]), X([0.08, 0.032, 0.23]), 0.023, 0.022, id("pawF"), 0.012),
      ell(X([0.08, 0.021, 0.247]), [0.031, 0.022, 0.039], id("pawF"), 0.012),
      ...[-1.5, -0.5, 0.5, 1.5].map((t) => ell(X([0.08 + t * 0.0112, 0.0135, 0.272 - Math.abs(t) * 0.007]), [0.0088, 0.0125, 0.0135], id("pawF"), 0.003)),
      // cotovelo (olécrano) atrás da junta e a almofada do carpo atrás do metacarpo
      ell(X([0.08, 0.305, 0.152]), [0.019, 0.026, 0.02], id("foreArm"), 0.012),
      ell(X([0.08, 0.075, 0.195]), [0.012, 0.012, 0.01], id("pawF"), 0.006),
      // coxa (larga, musculosa), perna e jarrete
      ell(X([0.064, 0.405, -0.215]), [0.055, 0.11, 0.09], id("thigh"), 0.035, [0, 0.35, 1], [0, 1, -0.35]),
      cone(X([0.072, 0.32, -0.18]), X([0.075, 0.155, -0.295]), 0.043, 0.024, id("shin"), 0.02, [0.8, 1, 1]),
      cone(X([0.075, 0.155, -0.3]), X([0.075, 0.035, -0.27]), 0.023, 0.021, id("hock"), 0.012),
      ell(X([0.075, 0.02, -0.255]), [0.029, 0.021, 0.036], id("pawH"), 0.012),
      ...[-1.5, -0.5, 0.5, 1.5].map((t) => ell(X([0.075 + t * 0.0105, 0.0125, -0.23 + Math.abs(t) * 0.005]), [0.0083, 0.0118, 0.0128], id("pawH"), 0.003)),
      // jarrete: o calcâneo marca a ponta de trás da junta
      ell(X([0.075, 0.162, -0.318]), [0.015, 0.022, 0.016], id("hock"), 0.01),
      // bochecha e orelha semicaída: sobe da base e dobra para a frente e para baixo
      ell(X([0.04, 0.664, 0.498]), [0.042, 0.036, 0.044], B("head"), 0.018),
      // orelha semicaída: a base sobe para fora, o terço de cima dobra para a frente e para baixo
      // uma folha só, com a mesma normal nos dois trechos (duas abas de normais diferentes se cruzavam em "X" de perfil)
      // orelha semicaída: a base sobe para fora e o terço de cima dobra para a frente; ponta grossa e junção macia
      // (fina, a ponta dobrada virava espinho de perfil)
      flap(X([0.044, 0.726, 0.448]), X([0.063, 0.755, 0.463]), 0.027, 0.022, X([0.5, -0.1, 0.85]), 0.32, id("ear"), 0.012),
      flap(X([0.063, 0.755, 0.463]), X([0.079, 0.726, 0.494]), 0.022, 0.015, X([0.45, 0.5, 0.75]), 0.42, id("ear"), 0.014),
    ];
  };
  mid.push(
    // tronco: caixa torácica funda (até o cotovelo), barriga recolhida, lombo e garupa
    ell([0, 0.43, 0.17], [0.108, 0.14, 0.125], B("chest"), 0.04),
    ell([0, 0.442, 0.06], [0.104, 0.128, 0.12], B("spine2"), 0.04),
    ell([0, 0.465, -0.08], [0.09, 0.092, 0.13], B("spine1"), 0.04),
    ell([0, 0.472, -0.235], [0.098, 0.104, 0.112], B("hips"), 0.04),
    // peito (o esterno na frente, entre as pernas)
    ell([0, 0.39, 0.262], [0.06, 0.07, 0.05], B("chest"), 0.035),
    // pescoço grosso, da cernelha à nuca
    cone([0, 0.5, 0.29], [0, 0.585, 0.375], 0.088, 0.074, B("neck1"), 0.035, [0.88, 1, 1]),
    cone([0, 0.585, 0.375], [0, 0.655, 0.44], 0.074, 0.06, B("neck2"), 0.03, [0.9, 1, 1]),
    // crânio largo, stop, focinho afinando e trufa
    ell([0, 0.692, 0.468], [0.07, 0.058, 0.066], B("head"), 0.024),
    cone([0, 0.668, 0.512], [0, 0.66, 0.582], 0.045, 0.034, B("head"), 0.02, [1, 0.88, 1]),
    ell([0, 0.665, 0.607], [0.023, 0.017, 0.014], B("head"), 0.008),
    // mandíbula (boca fechada sem os lábios colarem: o `min` deixa a linha da boca)
    cone([0, 0.636, 0.5], [0, 0.637, 0.584], 0.031, 0.024, B("jaw"), 0.012, [1, 0.8, 1]),
    // rabo, grosso na base, afinando
    cone(P("tail1"), P("tail2"), 0.026, 0.022, B("tail1"), 0.02),
    cone(P("tail2"), P("tail3"), 0.022, 0.018, B("tail2"), 0.012),
    cone(P("tail3"), P("tail4"), 0.018, 0.013, B("tail3"), 0.01),
    cone(P("tail4"), [0, 0.2, -0.445], 0.013, 0.007, B("tail4"), 0.008),
  );
  return [...mid, ...side(1), ...side(-1)];
}

const parentOf = (b: number) => {
  const p = BONES[b].parent;
  return p === null ? -1 : BONE_INDEX[p];
};

/** Preto com caramelo (fotos do Tiago): patas, peito, sobrancelhas, lateral do focinho, tigrado na divisa. */
function coat(x: number, y: number, z: number): Vec3 {
  const ax = Math.abs(x);
  const sm = (e0: number, e1: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  let tan = 0;
  // divisa das patas quebrada por ruído (reta, lia como meia)
  const wob = noise3(x * 25, y * 18, z * 25) * 0.035;
  tan = Math.max(tan, sm(0.24 + wob, 0.15 + wob, y) * (z > 0 ? 1 : sm(0.27 + wob, 0.19 + wob, y)));
  tan = Math.max(tan, sm(0.07, 0.04, ax) * sm(0.24, 0.29, z) * sm(0.24, 0.3, y) * sm(0.44, 0.38, y) * 0.9);
  tan = Math.max(tan, Math.exp(-((y - 0.703) ** 2) / 0.00007 - ((ax - 0.03) ** 2) / 0.00012) * sm(0.48, 0.5, z));
  tan = Math.max(tan, sm(0.52, 0.55, z) * sm(0.66, 0.645, y) * sm(0.014, 0.026, ax) * 0.85);
  tan = Math.max(tan, sm(-0.16, -0.25, z) * sm(0.36, 0.28, y) * sm(0.04, 0.065, ax) * 0.8);
  // tigrado: listras de caramelo no preto perto da divisa e espalhadas nos flancos e ombros
  const stripes = Math.max(0, Math.sin(z * 180 + noise3(x * 30, y * 30, z * 30) * 4 + y * 60)) ** 3;
  const near = Math.min(1, tan * 2.5) * (1 - tan);
  const flank = sm(0.3, 0.42, y) * sm(0.55, 0.46, y) * sm(0.05, 0.08, ax) * 0.12;
  tan = Math.min(1, tan + stripes * (near * 0.7 + flank));
  const black: Vec3 = [0.012, 0.0105, 0.0105];
  const brown: Vec3 = [0.03, 0.021, 0.016];
  const caramel: Vec3 = v3.scale([0.25, 0.125, 0.05], 0.85 + 0.3 * (0.5 + 0.5 * noise3(x * 60, y * 60, z * 60)));
  const base = v3.lerp(black, brown, 0.5 + 0.5 * noise3(x * 14, y * 14, z * 14));
  return v3.lerp(base, caramel, tan);
}

/** Comprimento do pelo (0 curto … 1 longo): o mesmo mapa do `body.ts`. */
function furLength(x: number, y: number, z: number): number {
  // a coleira aperta o pelo: rente numa faixa em volta dela (senão o pelo longo a engole)
  const ca = (y - 0.555) * 0.659 + (z - 0.355) * 0.752;
  const band = Math.abs(ca) < 0.035 && Math.hypot(x, y - 0.555, z - 0.355) < 0.14 ? 1 - Math.max(0, Math.abs(ca) - 0.012) / 0.023 : 0;
  return furLengthRaw(x, y, z) * (1 - 0.85 * band);
}

function furLengthRaw(x: number, y: number, z: number): number {
  // orelhas e cabeça: pelo rente (comprido, as orelhas viravam bolotas contra o céu)
  if (y > 0.64 && z > 0.4) return 0.1;
  if (z > 0.5) return 0.12;
  // do joelho para baixo: o caramelo é curto (o Tiago); sobe macio até a franja da coxa e do braço
  const leg = Math.min(1, Math.max(0, (y - 0.13) / 0.12));
  const low = 0.12 + 0.88 * leg * leg * (3 - 2 * leg);
  // juba: do pescoço ao peito o pelo é o mais longo e armado (fotos do Tiago)
  if (z > 0.18 && y > 0.36 && y < 0.64) return 1;
  // calça das coxas e o rabo
  if (z < -0.36) return 1 * low;
  if (z < -0.2 && y > 0.18 && y < 0.5) return 0.95 * low;
  // franja da barriga e do peito por baixo (o pelo longo pende)
  if (y > 0.22 && y < 0.36 && z > -0.28 && z < 0.3) return 0.9 * low;
  // dorso e flancos
  return (0.72 + 0 * x) * low;
}

export const DOG_CELL = 0.0042;
export const DOG_TRIANGLES = 26000;
/** Malha das cascas de pelo (multiplicada pelo número de cascas). */
export const SHELL_TRIANGLES = 4200;

/** Raio do olho (a esfera da `body.ts`) e da órbita cavada em volta dele. */
const EYE_R = 0.0115;
const SOCKET_R = 0.0135;

export function sculptDog(cell = DOG_CELL, triangles = DOG_TRIANGLES): SculptedDog {
  const prims = primitives();
  const solid: Field = (x, y, z) => {
    let d = Infinity;
    for (const p of prims) {
      // descarte conservador: a distância aproximada pode ser `ratio` da real; pular só quando nem assim ela alcança
      if ((Math.hypot(x - p.ball.c[0], y - p.ball.c[1], z - p.ball.c[2]) - p.ball.r) * p.ratio > d + p.k) continue;
      d = smin(d, p.d(x, y, z), p.k);
    }
    return d;
  };
  // olhos: onde a superfície da cabeça cruza a linha dos olhos (de dentro do crânio para fora e para a frente); o
  // centro fica um pouco para dentro e a órbita é cavada em volta (a bochecha crescida os enterrava)
  const head: Vec3 = [0, 0.69, 0.47];
  const eyeAt = (s: 1 | -1): Vec3 => {
    const dir = v3.norm([0.6 * s, 0.06, 0.8]);
    let t = 0;
    while (t < 0.2 && solid(head[0] + dir[0] * t, head[1] + dir[1] * t, head[2] + dir[2] * t) < 0) t += 0.0005;
    return v3.add(head, v3.scale(dir, t - 0.0055));
  };
  const eyes: [Vec3, Vec3] = [eyeAt(1), eyeAt(-1)];
  const field: Field = (x, y, z) => {
    let d = solid(x, y, z);
    for (const e of eyes) d = smax(d, SOCKET_R - Math.hypot(x - e[0], y - e[1], z - e[2]), 0.004);
    // relevo leve do pelo (mechas largas): o fio fino é do shader
    if (d < 0.01) d += 0.0012 * noise3(x * 45, y * 45, z * 45);
    // nada passa do chão
    return Math.max(d, -y);
  };
  void EYE_R;
  const raw = polygonize(field, { min: [-0.15, 0, -0.5], max: [0.15, 0.78, 0.67], cell, raw: true });
  const keep = (x: number, y: number, z: number) => (z > 0.42 && y > 0.58 ? 1 : y < 0.05 ? 1 : 0);
  const simple = simplify(raw.positions, raw.indices, triangles, keep);
  const normals = settle(field, simple.positions, cell * 0.2);
  orient(simple.positions, normals, simple.indices);
  const paint = (positions: Float32Array, normals: Float32Array, indices: Uint32Array) => {
    const n = positions.length / 3;
    const parts: Part[] = prims.map((p) => ({ bone: p.bone, cls: 0, d: p.d }));
    const linked = (a: number, b: number) => parentOf(a) === b || parentOf(b) === a;
    const colors = new Float32Array(n * 3);
    const fur = new Float32Array(n * 4);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) {
      const x = positions[v * 3];
      const y = positions[v * 3 + 1];
      const z = positions[v * 3 + 2];
      const w = skinWeight(parts, linked, 0.03, x, y, z);
      si[v * 4] = w.a;
      si[v * 4 + 1] = w.b;
      sw[v * 4] = 1 - w.wb;
      sw[v * 4 + 1] = w.wb;
      // cavidade: escurece axila, virilha, entre os dedos e a dobra da orelha
      let ao = 1;
      const nx = normals[v * 3];
      const ny = normals[v * 3 + 1];
      const nz = normals[v * 3 + 2];
      for (const h of [0.006, 0.02]) ao *= Math.min(1, Math.max(0.2, field(x + nx * h, y + ny * h, z + nz * h) / h)) ** 0.5;
      let c = coat(x, y, z);
      // trufa e lábios: pretos e mais lisos
      const nose = Math.exp(-((z - 0.613) ** 2 + (y - 0.665) ** 2 + x * x) / 0.0003);
      c = v3.lerp(c, [0.012, 0.011, 0.012], Math.min(1, nose * 1.5));
      c = v3.scale(c, 0.45 + 0.55 * ao);
      colors.set(c, v * 3);
      // pelo deitado ao longo do osso dono, da cabeça para o rabo e de cima para baixo nas pernas
      const bone = BONES[w.a];
      const child = BONES.find((b) => b.parent === bone.id);
      let dir: Vec3 = child ? v3.norm(v3.sub(child.head as Vec3, bone.head as Vec3)) : [0, -0.3, -1];
      if (dir[2] > 0 && !bone.id.startsWith("tail")) dir = v3.scale(dir, -1);
      dir = v3.norm(v3.add(dir, [0, -0.35, -0.25]));
      fur.set([dir[0], dir[1], dir[2], furLength(x, y, z) * (1 - nose)], v * 4);
    }
    // a direção do pelo muda de golpe na divisa entre dois ossos (ombro, pescoço, peito): o desenho dos fios dava um
    // salto ali e o relevo estourava em linha serrilhada. Média com os vizinhos, várias passadas, projetada no plano
    // tangente (o comprimento w fica)
    const nb: number[][] = Array.from({ length: n }, () => []);
    const ix = indices;
    for (let t = 0; t < ix.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = ix[t + e];
        const b = ix[t + ((e + 1) % 3)];
        nb[a].push(b);
        nb[b].push(a);
      }
    const tmp = new Float32Array(n * 3);
    for (let pass = 0; pass < 12; pass++) {
      for (let v = 0; v < n; v++) {
        let x = fur[v * 4];
        let y = fur[v * 4 + 1];
        let z = fur[v * 4 + 2];
        for (const u of nb[v]) {
          x += fur[u * 4];
          y += fur[u * 4 + 1];
          z += fur[u * 4 + 2];
        }
        const nx = normals[v * 3];
        const ny = normals[v * 3 + 1];
        const nz = normals[v * 3 + 2];
        const k = x * nx + y * ny + z * nz;
        x -= nx * k;
        y -= ny * k;
        z -= nz * k;
        const l = Math.hypot(x, y, z) || 1;
        tmp[v * 3] = x / l;
        tmp[v * 3 + 1] = y / l;
        tmp[v * 3 + 2] = z / l;
      }
      for (let v = 0; v < n; v++) {
        fur[v * 4] = tmp[v * 3];
        fur[v * 4 + 1] = tmp[v * 3 + 1];
        fur[v * 4 + 2] = tmp[v * 3 + 2];
      }
    }
    return { colors, fur, skinIndex: si, skinWeight: sw };
  };
  const body = paint(simple.positions, normals, simple.indices);
  // a malha das cascas de pelo: a mesma forma, mais leve (as cascas multiplicam os triângulos)
  const lite = simplify(raw.positions, raw.indices, SHELL_TRIANGLES, keep);
  const liteNormals = settle(field, lite.positions, cell * 0.2);
  orient(lite.positions, liteNormals, lite.indices);
  const shell = paint(lite.positions, liteNormals, lite.indices);
  return {
    eyes,
    positions: simple.positions,
    normals,
    colors: body.colors,
    fur: body.fur,
    skinIndex: body.skinIndex,
    skinWeight: body.skinWeight,
    indices: simple.indices,
    shell: { positions: lite.positions, normals: liteNormals, colors: shell.colors, fur: shell.fur, skinIndex: shell.skinIndex, skinWeight: shell.skinWeight, indices: lite.indices },
  };

}
