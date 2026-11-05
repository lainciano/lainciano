import { describe, expect, it } from "vitest";
import { COUNTER, COUNTER_RETURN, LAMP } from "../places";
import { FOOTPRINTS, GUESTBOOK_AT, LETTER_AT, PHONE_DOCK, SOCKET_AT, TOP, TYPEWRITER_AT } from "./onCounter";
import { LETTER } from "./letter.textures";

const overlap = (a: (typeof FOOTPRINTS)[number], b: (typeof FOOTPRINTS)[number]) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
const RIM = 0.016;

describe("sobre o balcão · pegadas", () => {
  it("cada coisa cabe no tampo (fora do aro de alumínio)", () => {
    for (const f of FOOTPRINTS) {
      expect(f.x0, f.id).toBeGreaterThanOrEqual(COUNTER.x0 + RIM);
      expect(f.x1, f.id).toBeLessThanOrEqual(COUNTER_RETURN.x1 - RIM);
      expect(f.z0, f.id).toBeGreaterThanOrEqual(COUNTER.z0 + RIM);
      expect(f.z1, f.id).toBeLessThanOrEqual(COUNTER.z1 - RIM);
    }
  });

  it("nada se sobrepõe, exceto a base do celular que fica em cima da carta", () => {
    for (let i = 0; i < FOOTPRINTS.length; i++) {
      for (let j = i + 1; j < FOOTPRINTS.length; j++) {
        const [a, b] = [FOOTPRINTS[i], FOOTPRINTS[j]];
        if ([a.id, b.id].sort().join() === "base,carta") continue;
        expect(overlap(a, b), `${a.id} × ${b.id}`).toBe(false);
      }
    }
  });

  it("a base do celular fica inteira em cima da carta e acima do topo dela (folga ≥ 0,4 mm)", () => {
    const base = FOOTPRINTS.find((f) => f.id === "base")!;
    const carta = FOOTPRINTS.find((f) => f.id === "carta")!;
    expect(base.x0).toBeGreaterThanOrEqual(carta.x0);
    expect(base.x1).toBeLessThanOrEqual(carta.x1);
    expect(base.z0).toBeGreaterThanOrEqual(carta.z0);
    expect(base.z1).toBeLessThanOrEqual(carta.z1);
    const cartaTop = TOP + LETTER.lift + LETTER.t + 0.0011;
    expect(PHONE_DOCK.y - cartaTop).toBeGreaterThanOrEqual(0.0004);
    expect(LETTER_AT.y).toBe(TOP);
  });

  it("a máquina fica sob a lâmpada e o livro ao norte dela; as frentes olham para o oeste", () => {
    const m = FOOTPRINTS.find((f) => f.id === "maquina")!;
    expect(LAMP.x).toBeGreaterThan(m.x0);
    expect(LAMP.x).toBeLessThan(m.x1);
    expect(LAMP.z).toBeGreaterThan(m.z0);
    expect(LAMP.z).toBeLessThan(m.z1);
    expect(GUESTBOOK_AT.z).toBeLessThan(TYPEWRITER_AT.z);
    for (const at of [TYPEWRITER_AT, GUESTBOOK_AT, PHONE_DOCK]) {
      // frente local (+z) → mundo: (sin ry, cos ry) = (−1, 0)
      expect(Math.sin(at.ry)).toBeCloseTo(-1, 9);
      expect(Math.cos(at.ry)).toBeCloseTo(0, 9);
    }
  });

  it("a tomada está na parede leste e acima do chão", () => {
    expect(SOCKET_AT.x).toBe(2.25);
    expect(SOCKET_AT.y).toBeGreaterThan(0.2);
  });
});
