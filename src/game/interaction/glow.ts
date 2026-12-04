import type * as THREE from "three";
import type { InteractiveObject } from "../layers/types";

/**
 * Brilho pulsante do objeto mirado e ao alcance (protótipo 7, linha 2625): o `emissive` dos materiais do objeto sobe
 * e desce com `sin(t · 5,5)`. Os materiais são levantados UMA vez (na 1ª mira); por quadro só se escreve o emissivo
 * (`setRGB`, um uniform: sem alocar nem mudar de programa).
 *
 * - Material só do objeto: escrito direto.
 * - Material dividido com outro objeto ou com o cenário: clonado na 1ª mira (controles §3.3) e posto nas malhas do
 *   objeto só enquanto ele brilha; ao soltar, o original volta (o que a camada mudar nele continua valendo).
 * - Objeto mirado por caixa de acerto invisível (`registerGlow`): acendem as malhas soltas da peça e a "casca" da
 *   parte que foi para o lote estático (a mesma superfície com os clones dos materiais do lote, um passo à frente na
 *   profundidade), que nasce na 1ª mira e só é desenhada enquanto brilha.
 *
 * Movimento reduzido: realce fixo, sem pulso.
 */
export const GLOW = {
  /** Realce somado quando o pulso está no mínimo (RGB linear, como o protótipo). */
  base: [0.035, 0.022, 0.01],
  /** Quanto o pulso acrescenta no máximo. */
  pulse: [0.07, 0.05, 0.025],
  /** Rad/s do seno. */
  rate: 5.5,
} as const;

export type GlowSource = {
  /** A peça que a caixa de acerto representa: as malhas que ainda estão nela brilham junto. */
  source: THREE.Object3D;
  /** A parte da peça que foi para o lote: devolve a casca dela (escondida), com os materiais do lote (aqui clonados). */
  shell?: () => THREE.Object3D;
};

// WeakMap e não `userData`: o three serializa o `userData` ao clonar, e a peça contém a própria caixa.
const sources = new WeakMap<THREE.Object3D, GlowSource>();
export function registerGlow(root: THREE.Object3D, glow: GlowSource): void {
  sources.set(root, glow);
}

type WithEmissive = THREE.Material & { emissive: THREE.Color; color?: THREE.Color };
type Lit = { mat: WithEmissive; from: WithEmissive; r: number; g: number; b: number };
type Swap = { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; lit: THREE.Material | THREE.Material[] };
type Entry = { mats: Lit[]; swaps: Swap[]; shells: THREE.Object3D[] };

const hasEmissive = (m: THREE.Material): m is WithEmissive => (m as Partial<WithEmissive>).emissive !== undefined && (m as WithEmissive).emissive.isColor === true;
const materialsOf = (mesh: THREE.Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]);

/** Clone com os remendos de shader do kit (o `clone` do three não os leva): mesmo programa do original. */
function twinOf(m: WithEmissive): WithEmissive {
  const twin = m.clone() as WithEmissive;
  twin.onBeforeCompile = m.onBeforeCompile;
  twin.customProgramCacheKey = m.customProgramCacheKey;
  return twin;
}

export type Glow = {
  /** Objeto que brilha agora (null apaga). */
  set(id: string | null): void;
  update(t: number): void;
  readonly current: string | null;
  /** Intensidade do realce no último quadro, 0..1 (0 = apagado, 0,5 fixo com movimento reduzido). */
  readonly level: number;
  /** Quantos materiais o objeto acende. */
  materialCount(id: string): number;
  dispose(): void;
};

export function createGlow(objects: readonly InteractiveObject[], reduced: () => boolean): Glow {
  const entries = new Map<string, Entry>();
  const twins: THREE.Material[] = [];
  let users: Map<THREE.Material, Set<THREE.Mesh>> | null = null;

  /** Que malhas usam cada material, na árvore inteira onde os objetos moram (cálculo único, na 1ª mira). */
  const materialUsers = (): Map<THREE.Material, Set<THREE.Mesh>> => {
    if (users) return users;
    const tops = new Set<THREE.Object3D>();
    for (const o of objects) {
      for (const root of o.roots) {
        for (const start of [root, sources.get(root)?.source]) {
          let n = start;
          while (n?.parent) n = n.parent;
          if (n) tops.add(n);
        }
      }
    }
    const out = new Map<THREE.Material, Set<THREE.Mesh>>();
    for (const top of tops) {
      top.traverse((n) => {
        const mesh = n as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const m of materialsOf(mesh)) {
          const set = out.get(m);
          if (set) set.add(mesh);
          else out.set(m, new Set([mesh]));
        }
      });
    }
    return (users = out);
  };

  /** Malhas do objeto: as dos `roots` e as soltas das peças atrás das caixas de acerto (sem entrar na peça de outro objeto). */
  const meshesOf = (o: InteractiveObject): Set<THREE.Mesh> => {
    const others = new Set<THREE.Object3D>();
    for (const x of objects) {
      if (x.id === o.id) continue;
      for (const root of x.roots) {
        others.add(root);
        const source = sources.get(root)?.source;
        if (source) others.add(source);
      }
    }
    const out = new Set<THREE.Mesh>();
    const walk = (n: THREE.Object3D, top: THREE.Object3D) => {
      if (n !== top && others.has(n)) return;
      if ((n as THREE.Mesh).isMesh) out.add(n as THREE.Mesh);
      for (const child of n.children) walk(child, top);
    };
    for (const root of o.roots) {
      walk(root, root);
      const source = sources.get(root)?.source;
      if (source) walk(source, source);
    }
    return out;
  };

  const entryOf = (id: string): Entry => {
    const cached = entries.get(id);
    if (cached) return cached;
    const entry: Entry = { mats: [], swaps: [], shells: [] };
    const o = objects.find((x) => x.id === id);
    if (o) {
      const meshes = meshesOf(o);
      const shared = materialUsers();
      const lit = new Map<THREE.Material, WithEmissive>();
      const light = (m: THREE.Material, copy = false): THREE.Material => {
        if (!hasEmissive(m)) return m;
        let target = lit.get(m);
        if (!target) {
          const outside = copy || [...(shared.get(m) ?? [])].some((mesh) => !meshes.has(mesh));
          target = outside ? twinOf(m) : m;
          if (outside) twins.push(target);
          lit.set(m, target);
          entry.mats.push({ mat: target, from: m, r: 0, g: 0, b: 0 });
        }
        return target;
      };
      for (const mesh of meshes) {
        const before = materialsOf(mesh);
        const after = before.map((m) => light(m));
        if (after.some((m, i) => m !== before[i])) entry.swaps.push({ mesh, original: mesh.material, lit: Array.isArray(mesh.material) ? after : after[0] });
      }
      for (const root of o.roots) {
        const shell = sources.get(root)?.shell?.();
        if (!shell) continue;
        entry.shells.push(shell);
        shell.traverse((n) => {
          const mesh = n as THREE.Mesh;
          if (!mesh.isMesh) return;
          // a casca é a mesma superfície do lote: o clone ganha a frente na profundidade
          const own = materialsOf(mesh).map((m) => {
            const twin = light(m, true);
            if (twin !== m) Object.assign(twin, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
            return twin;
          });
          mesh.material = Array.isArray(mesh.material) ? own : own[0];
        });
      }
    }
    entries.set(id, entry);
    return entry;
  };

  /** Liga: o clone copia o original como ele está agora, e o emissivo de base é o deste momento. */
  const lightUp = (id: string) => {
    const e = entryOf(id);
    for (const l of e.mats) {
      if (l.mat !== l.from) {
        l.mat.emissive.copy(l.from.emissive);
        if (l.mat.color && l.from.color) l.mat.color.copy(l.from.color);
        l.mat.visible = l.from.visible;
      }
      ({ r: l.r, g: l.g, b: l.b } = l.mat.emissive);
    }
    for (const s of e.swaps) {
      s.original = s.mesh.material;
      s.mesh.material = s.lit;
    }
    for (const shell of e.shells) shell.visible = true;
  };

  const putOut = (id: string) => {
    const e = entryOf(id);
    for (const l of e.mats) l.mat.emissive.setRGB(l.r, l.g, l.b);
    for (const s of e.swaps) if (s.mesh.material === s.lit) s.mesh.material = s.original;
    for (const shell of e.shells) shell.visible = false;
  };

  let current: string | null = null;
  let level = 0;
  return {
    set(id) {
      if (id === current) return;
      if (current !== null) putOut(current);
      current = id;
      if (id === null) level = 0;
      else lightUp(id);
    },
    update(t) {
      if (current === null) return;
      const k = reduced() ? 0.5 : 0.5 + 0.5 * Math.sin(t * GLOW.rate);
      level = k;
      const dr = GLOW.base[0] + GLOW.pulse[0] * k;
      const dg = GLOW.base[1] + GLOW.pulse[1] * k;
      const db = GLOW.base[2] + GLOW.pulse[2] * k;
      for (const l of entryOf(current).mats) l.mat.emissive.setRGB(l.r + dr, l.g + dg, l.b + db);
    },
    get current() {
      return current;
    },
    get level() {
      return level;
    },
    materialCount: (id) => entryOf(id).mats.length,
    dispose() {
      if (current !== null) putOut(current);
      current = null;
      level = 0;
      entries.clear();
      for (const twin of twins.splice(0)) twin.dispose();
    },
  };
}
