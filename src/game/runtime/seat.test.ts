import { describe, expect, it, vi } from "vitest";
import { createSeatWatch } from "./seat";

describe("createSeatWatch", () => {
  it("avisa ao sentar e ao levantar, uma vez cada", () => {
    const hush = vi.fn();
    const w = createSeatWatch(hush);
    w.update(false);
    w.update(true);
    w.update(true);
    w.update(false);
    w.update(false);
    expect(hush.mock.calls).toEqual([[true], [false]]);
  });
  it("reset levanta quem ficou sentado e não avisa de novo", () => {
    const hush = vi.fn();
    const w = createSeatWatch(hush);
    w.update(true);
    w.reset();
    w.reset();
    expect(hush.mock.calls).toEqual([[true], [false]]);
  });
});
