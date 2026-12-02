import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../memory/store";
import { disconnectGame } from "./disconnect";
import { createSaveStore } from "./store";

const KEY = "lainciano:jogo:v1";
function storage(init: Record<string, string>) {
  const map = new Map(Object.entries(init));
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k), key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size; } } as unknown as Storage & { map: Map<string, string> };
}

describe("disconnect", () => {
  it("apaga lainciano:jogo:* menos a chave de ativação, na ordem memória, save, saída", () => {
    const s = storage({ [KEY]: "on", "lainciano:jogo:save:v1": "{}", "lainciano:jogo:memoria:v1": "{}", "lainciano:reliquias:v1": "x" });
    const order: string[] = [];
    const save = createSaveStore(s, () => 1);
    const memory = createMemoryStore(s, () => 1);
    disconnectGame(
      { wipe: () => (order.push("memory"), memory.wipe()) },
      { wipeGame: () => (order.push("save"), save.wipeGame()) },
      () => order.push("exit"),
    );
    expect(order).toEqual(["memory", "save", "exit"]);
    expect([...s.map.keys()].sort()).toEqual([KEY, "lainciano:reliquias:v1"].sort());
  });
});
