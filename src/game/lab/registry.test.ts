import { describe, expect, it } from "vitest";
import { classBudget } from "./classes";
import { LAB_IDS, LAB_MODELS } from "./registry";

describe("registro do laboratório", () => {
  it("o teto de regressão (`ceiling`) não some: peça acima da classe leva exceção escrita; a casca sempre", () => {
    for (const id of LAB_IDS) {
      const m = LAB_MODELS[id];
      const c = classBudget(m.class);
      const over = m.ceiling.triangles > c.triangles || c.calls === null || m.ceiling.calls > c.calls;
      if (over) expect(m.exception?.reason.length ?? 0, `${id}: acima da classe sem exceção`).toBeGreaterThan(20);
      else expect(m.exception, `${id}: exceção sem necessidade`).toBeUndefined();
    }
  });

  it("o `budget` é o da classe (a casca usa as chamadas do teto) e nunca passa do teto folgado da própria classe", () => {
    for (const id of LAB_IDS) {
      const m = LAB_MODELS[id];
      const c = classBudget(m.class);
      expect(m.budget.triangles, id).toBe(c.triangles);
      expect(m.budget.calls, id).toBe(c.calls ?? m.ceiling.calls);
    }
  });
});
