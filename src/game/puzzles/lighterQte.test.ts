import { describe, expect, it } from "vitest";
import { createLighterQte, QTE } from "./lighterQte";

describe("QTE do isqueiro", () => {
  it("três riscadas em compasso acendem", () => {
    const q = createLighterQte({ reduced: () => false });
    expect(q.strike(0).phase).toBe("faisca");
    expect(q.strike(0.5).phase).toBe("faisca");
    expect(q.strike(1.0).phase).toBe("aceso");
  });

  it("fora do ritmo a conta recomeça, sem castigo", () => {
    const q = createLighterQte({ reduced: () => false });
    q.strike(0);
    q.strike(0.5);
    const lenta = q.strike(3);
    expect(lenta).toMatchObject({ phase: "faisca", streak: 1 });
    q.strike(3.05); // nervoso demais: recomeça de novo
    expect(q.streak).toBe(1);
    q.strike(3.5);
    expect(q.strike(4).phase).toBe("aceso");
  });

  it("com movimento reduzido, uma riscada acende", () => {
    const q = createLighterQte({ reduced: () => true });
    expect(q.strike(10).phase).toBe("aceso");
  });

  it("aceso fica aceso; reset volta ao começo", () => {
    const q = createLighterQte({ reduced: () => false, need: 1 });
    expect(q.strike(0).phase).toBe("aceso");
    expect(q.strike(QTE.min).phase).toBe("aceso");
    q.reset();
    expect(q.phase).toBe("pronto");
  });
});
