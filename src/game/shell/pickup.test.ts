import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPickup, PICKUP_SECONDS, type Pickup } from "./pickup";
import { STRINGS } from "./strings";

describe("aviso ao pegar (controles §3.3, pendência #5)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("aviso ao pegar dura 2,4 s e não contém 'você'", () => {
    const seen: (Pickup | null)[] = [];
    const pickup = createPickup((p) => seen.push(p));
    pickup.show("rádio");
    expect(seen).toEqual([{ name: "rádio", seq: 1 }]);
    vi.advanceTimersByTime(2399);
    expect(seen).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(seen[1]).toBeNull();
    expect(PICKUP_SECONDS).toBe(2.4);
    expect(JSON.stringify([seen, STRINGS])).not.toMatch(/você/i);
  });

  it("outro item no meio recomeça os 2,4 s; limpar tira na hora", () => {
    const seen: (Pickup | null)[] = [];
    const pickup = createPickup((p) => seen.push(p));
    pickup.show("rádio");
    vi.advanceTimersByTime(2000);
    pickup.show("regador");
    vi.advanceTimersByTime(2000);
    expect(seen.at(-1)).toEqual({ name: "regador", seq: 2 });
    pickup.clear();
    expect(seen.at(-1)).toBeNull();
    const n = seen.length;
    vi.advanceTimersByTime(5000);
    expect(seen).toHaveLength(n);
  });
});
