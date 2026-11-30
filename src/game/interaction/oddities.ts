/**
 * Estranhezas (B19): eventos pequenos, cada um UMA vez por save, com gatilho por tempo de jogo, olhar, visita ao site,
 * "ficou longe por um tempo" e encadeamento. Genérico: a camada só traz os dados (`layers/antessala/oddities.ts`); a Fase 2
 * reusa. Lógica pura: nada aqui toca three, DOM, áudio ou relógio; quem chama entrega a vista (olho e direção) por quadro.
 *
 * Regras de todas: a flag do save (`flag`) marca que já aconteceu (recarregar não repete); `settings.scares` desligado cala
 * só as que declaram `scare: true` (o padrão é não ser susto); a chave global (`enabled`, ex.: foto de referência) cala todas; `force` (debug) dispara na
 * hora, sem condição nenhuma, e grava a flag do mesmo jeito.
 */

export type Vec3 = { x: number; y: number; z: number };
/** Vista do jogador: posição do olho e direção para onde ele olha (não precisa ser unitária). */
export type View = { eye: Vec3; fwd: Vec3 };
/** Cone de visão: o ponto `at` está a no máx. `reach` m e dentro do ângulo de cosseno `cos`. `flat` compara só no chão (sem altura). */
export type Cone = { at: Vec3; cos: number; reach: number; flat?: boolean };

/** O ponto do cone está à vista (dentro do ângulo e do alcance)? */
export function inView(view: View, cone: Cone): boolean {
  const { eye, fwd } = view;
  const dx = cone.at.x - eye.x;
  const dy = cone.flat ? 0 : cone.at.y - eye.y;
  const dz = cone.at.z - eye.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > cone.reach) return false;
  if (dist < 1e-6) return true;
  const fy = cone.flat ? 0 : fwd.y;
  const len = Math.hypot(fwd.x, fy, fwd.z);
  if (len < 1e-6) return false;
  return (dx * fwd.x + dy * fy + dz * fwd.z) / (dist * len) >= cone.cos;
}

export type OdditySpec = {
  id: string;
  /** Flag do save que marca "já aconteceu" (uma vez por save). */
  flag: string;
  /** Conta como susto: `settings.scares` desligado a cala. Padrão: NÃO (estranheza não é susto). */
  scare?: boolean;
  /** Segundos de jogo (desde a entrada na camada) antes de poder disparar. */
  after?: number;
  /** Visitas ao site (memória) a partir das quais pode disparar. */
  visits?: number;
  /** Precisa estar olhando para isto agora. */
  look?: Cone;
  /** Precisa NÃO estar olhando para isto agora (com `awayFor`, por tanto tempo seguido). */
  away?: Cone;
  awayFor?: number;
  /** O tempo longe só começa a contar depois de ter visto isto uma vez. */
  seen?: Cone;
  /** Só depois que outra estranheza disparou, há pelo menos `seconds` (disparada num save anterior conta da carga). */
  following?: { id: string; seconds: number };
  /** Condição extra da camada (onde o jogador está, por exemplo). */
  when?(view: View, t: number): boolean;
};

export type OddityCtx = {
  flags(): Record<string, boolean>;
  mark(flag: string): void;
  scares(): boolean;
  visits(): number;
  /** Chave global (foto de referência, debug): falso cala todas. Ausente = ligada. */
  enabled?(): boolean;
};

export type Oddities = {
  /** Um quadro: devolve as que dispararam agora (no máx. uma vez cada, por save). */
  update(dt: number, view: View): string[];
  /** Debug: dispara agora, sem condição. Devolve se o id existe. */
  force(id: string): boolean;
  /** As que já aconteceram neste save. */
  fired(): string[];
  /** Segundos de jogo desde a criação. */
  time(): number;
};

export function createOddities(list: readonly OdditySpec[], ctx: OddityCtx): Oddities {
  let t = 0;
  const firedAt = new Map<string, number>();
  const seen = new Set<string>();
  const awayMs = new Map<string, number>();
  for (const o of list) if (ctx.flags()[o.flag] === true) firedAt.set(o.id, 0);

  const done = (o: OdditySpec) => ctx.flags()[o.flag] === true;
  const fire = (o: OdditySpec) => {
    ctx.mark(o.flag);
    firedAt.set(o.id, t);
  };
  const ready = (o: OdditySpec, view: View, dt: number): boolean => {
    if (o.seen && !seen.has(o.id) && inView(view, o.seen)) seen.add(o.id);
    if (o.away && o.awayFor !== undefined) {
      const counting = !o.seen || seen.has(o.id);
      const away = counting && !inView(view, o.away);
      awayMs.set(o.id, away ? (awayMs.get(o.id) ?? 0) + dt : 0);
    }
    if (o.after !== undefined && t < o.after) return false;
    if (o.visits !== undefined && ctx.visits() < o.visits) return false;
    if (o.following) {
      const at = firedAt.get(o.following.id);
      if (at === undefined || t - at < o.following.seconds) return false;
    }
    if (o.look && !inView(view, o.look)) return false;
    if (o.away) {
      if (o.awayFor !== undefined) {
        if ((awayMs.get(o.id) ?? 0) < o.awayFor) return false;
      } else if (inView(view, o.away)) return false;
    }
    if (o.when && !o.when(view, t)) return false;
    return true;
  };

  return {
    update(dt, view) {
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      t += step;
      if (ctx.enabled && !ctx.enabled()) return [];
      const scares = ctx.scares();
      const out: string[] = [];
      for (const o of list) {
        if (done(o)) continue;
        if (o.scare === true && !scares) continue;
        if (!ready(o, view, step)) continue;
        fire(o);
        out.push(o.id);
      }
      return out;
    },
    force(id) {
      const o = list.find((x) => x.id === id);
      if (!o) return false;
      fire(o);
      return true;
    },
    fired: () => list.filter(done).map((o) => o.id),
    time: () => t,
  };
}

/** O que a camada pode ler da memória do site: só a contagem de visitas (nunca horas de chegada: nada narra a pessoa). */
export function memoryView(m: { visits: number }): { visits: number } {
  return { visits: m.visits };
}
