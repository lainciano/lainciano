import type * as THREE from "three";
import type { Dog } from "../antessala/pieces/vigia";
import { isFree, type Box2 } from "../../world/collision";
import { pathBetween, type PlaceGraph } from "../../world/places";
import type { GameCtx, Own } from "../types";
import { DOG_HOME, createDogBrain, type DogPlan } from "./dog";

/**
 * O corpo do Vigia na portaria (T5c): o modelo do T1 no degrau B (poses assentadas; só anda longe da câmera, a mais de
 * 4 m ou fora da vista), guiado pelo cérebro (`dog.ts`). Anda de lugar em lugar pelo grafo do hotel (nunca atravessa
 * parede) e fica um pouco à frente do ponto da pessoa, num lugar livre. O modelo chega por `import()` (fica fora do
 * chunk da camada até ela abrir).
 */

const WALK = 0.85;
const TURN = 4;
const FAR = 4;
const DOG_R = 0.28;
const NO_BOUNDS: Box2 = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };

export type DogRigSense = { player: string; sitting: boolean; still: number; trust: 0 | 1 | 2 | 3; bowl: boolean; clock: boolean; rain: boolean };

export async function createDogRig(ctx: GameCtx, own: Own, root: THREE.Group, o: { graph: PlaceGraph; colliders: readonly Box2[]; clockAt: { x: number; z: number } }) {
  const T = ctx.three;
  const hd = ctx.hd;
  if (!hd) return null;
  const { createDog } = await import("../antessala/pieces/vigia");
  const dog: Dog = createDog(T, hd.kit, own, "B");
  const rig = new T.Group();
  rig.name = "vigia-rig";
  rig.add(dog.root);
  root.add(rig);
  const brain = createDogBrain();

  /** Onde o cachorro fica num lugar: um pouco à frente do ponto da pessoa, ou ao lado, ou no próprio ponto. */
  const spotOf = (id: string): { x: number; z: number } => {
    const p = o.graph.places[id];
    if (!p) return { x: 0, z: 0 };
    const side = { x: -p.face.z, z: p.face.x };
    // nunca no ponto da pessoa (achado do beta tester): os candidatos ficam a ≥ 0,6 m; o último recua meio metro
    for (const [f, s] of [[0.8, 0.35], [0.6, -0.5], [0.3, 0.7], [0.3, -0.7], [1.0, 0], [-0.5, 0.6], [-0.5, -0.6], [-0.7, 0]] as const) {
      const c = { x: p.x + p.face.x * f + side.x * s, z: p.z + p.face.z * f + side.z * s };
      if (isFree(c, DOG_R, o.colliders, NO_BOUNDS)) return c;
    }
    return { x: p.x - p.face.x * 0.7, z: p.z - p.face.z * 0.7 };
  };

  let at = DOG_HOME;
  let path: string[] = [];
  let goal = DOG_HOME;
  const home = spotOf(DOG_HOME);
  rig.position.set(home.x, 0, home.z);
  let plan: DogPlan = { target: DOG_HOME, pose: "deitado", look: "player", bark: false, events: [] };
  let lookFact: { x: number; z: number } | null = null;
  const eye = new T.Vector3();
  const look = new T.Vector3();
  const tmp = new T.Vector3();
  let barkHold = 0;

  return {
    root: rig,
    get place() {
      return at;
    },
    setKey: (visible: boolean) => dog.setKey(visible),
    /** "Chamar": vai ao lugar do fato (com confiança) e olha para lá. */
    call(fact: string, trust: number, factAt: { x: number; z: number } | null) {
      lookFact = factAt;
      return brain.call(fact, trust);
    },
    bark() {
      brain.bark();
    },
    /** Um passo: devolve os eventos de confiança para o redutor. */
    update(s: DogRigSense, dt: number, t: number): DogPlan["events"] {
      const arrived = path.length === 0 && at === goal;
      plan = brain.step({ dt, player: s.player, sitting: s.sitting, still: s.still, dogAt: at, arrived, trust: s.trust, bowl: s.bowl, clock: s.clock, rain: s.rain });
      if (plan.target !== goal) {
        goal = plan.target;
        path = pathBetween(o.graph, at, goal, () => true) ?? [];
      }
      // anda só longe da câmera ou fora da vista (degrau B: de perto as patas não convencem)
      ctx.camera.getWorldPosition(eye);
      const distance = eye.distanceTo(rig.position);
      // visto ou não só pelo ângulo no chão (achado do beta tester: quem olha o tampo do balcão "via" o cachorro no chão)
      ctx.camera.getWorldDirection(look);
      look.y = 0;
      look.normalize();
      tmp.copy(rig.position).sub(eye);
      tmp.y = 0;
      tmp.normalize();
      const unseen = look.dot(tmp) < 0.35;
      let speed = 0;
      if (path.length > 0 && (distance > FAR || unseen)) {
        const next = path.length === 1 ? spotOf(path[0]) : o.graph.places[path[0]];
        const dx = next.x - rig.position.x;
        const dz = next.z - rig.position.z;
        const d = Math.hypot(dx, dz);
        const yaw = Math.atan2(dx, dz);
        let dy = yaw - rig.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        rig.rotation.y += Math.sign(dy) * Math.min(Math.abs(dy), TURN * dt);
        const stepLen = Math.min(d, WALK * dt);
        if (d < 0.05) {
          at = path.shift() ?? at;
        } else {
          rig.position.x += (dx / d) * stepLen;
          rig.position.z += (dz / d) * stepLen;
          speed = WALK;
        }
      }
      // para onde olha: a pessoa, o relógio ou o fato apontado (no referencial do corpo)
      let lookAt: [number, number, number] | null = null;
      const target =
        plan.look === "player" ? { x: eye.x, y: eye.y, z: eye.z } : plan.look === "clock" ? { x: o.clockAt.x, y: 1.6, z: o.clockAt.z } : plan.look === "fact" && lookFact ? { x: lookFact.x, y: 1.0, z: lookFact.z } : null;
      if (target) {
        tmp.set(target.x, target.y, target.z);
        rig.worldToLocal(tmp);
        lookAt = [tmp.x, tmp.y, tmp.z];
      }
      if (plan.bark) barkHold = 0.1;
      dog.update(
        { pose: speed > 0 ? "em-pe" : plan.pose, speed, turn: 0, lookAt, wag: s.trust >= 2 ? 0.6 : 0.2, ears: plan.look === "player" ? 0.3 : 0.6, bark: barkHold > 0, breathing: 0.25 },
        dt,
        t,
        distance,
      );
      barkHold = Math.max(0, barkHold - dt);
      return plan.events;
    },
    state: () => ({ at, goal, path: [...path], pose: plan.pose, look: plan.look, x: rig.position.x, z: rig.position.z }),
    dispose() {
      dog.dispose();
      rig.removeFromParent();
    },
  };
}

export type DogRig = NonNullable<Awaited<ReturnType<typeof createDogRig>>>;
