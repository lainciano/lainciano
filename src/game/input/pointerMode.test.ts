import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPointerMode, LABEL_DELAY_MS } from "./pointerMode";

describe("modo de entrada pelo último ponteiro (V0.3.6a, R26)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("pointerType mouse depois de touch troca rótulos após 300 ms", () => {
    const labels: boolean[] = [];
    const m = createPointerMode(false, (c) => labels.push(c));
    m.note("touch");
    vi.advanceTimersByTime(LABEL_DELAY_MS);
    expect(labels).toEqual([true]);
    m.note("mouse");
    expect(LABEL_DELAY_MS).toBe(300);
    // o comportamento (travar, gestos) é na hora; o rótulo espera
    expect(m.coarse()).toBe(false);
    expect(m.labelsCoarse()).toBe(true);
    vi.advanceTimersByTime(299);
    expect(labels).toEqual([true]);
    vi.advanceTimersByTime(1);
    expect(labels).toEqual([true, false]);
    expect(m.labelsCoarse()).toBe(false);
  });

  it("voltar antes dos 300 ms não pisca; repetir o mesmo ponteiro não adia a troca", () => {
    const labels: boolean[] = [];
    const m = createPointerMode(true, (c) => labels.push(c));
    m.note("mouse");
    vi.advanceTimersByTime(100);
    m.note("touch");
    vi.advanceTimersByTime(1000);
    expect(labels).toEqual([]);
    m.note("mouse");
    vi.advanceTimersByTime(200);
    m.note("mouse");
    vi.advanceTimersByTime(100);
    expect(labels).toEqual([false]);
  });

  it("caneta vale como toque; evento sem pointerType não muda nada; dispose cala o atraso", () => {
    const labels: boolean[] = [];
    const m = createPointerMode(false, (c) => labels.push(c));
    m.note("");
    expect(m.coarse()).toBe(false);
    m.note("pen");
    expect(m.coarse()).toBe(true);
    m.dispose();
    vi.advanceTimersByTime(1000);
    expect(labels).toEqual([]);
  });
});
