import { describe, expect, it } from "vitest";
import { BUS, PROLOGUE, createPrologue, type PrologueFx } from "./prologue";

function fx() {
  const log: string[] = [];
  const fxs: PrologueFx = {
    say: (text, kind) => log.push(`say:${kind}:${text}`),
    fade: (v, s) => log.push(`fade:${v}:${s}`),
    weather: (w) => log.push(`weather:${w}`),
    travel: (p) => log.push(`travel:${p}`),
    sfx: (n) => log.push(`sfx:${n}`),
    lamp: (v) => log.push(`lamp:${v}`),
    bark: () => log.push("bark"),
    done: (o) => log.push(`done:${o.missed}`),
  };
  return { log, fxs };
}
const run = (p: ReturnType<typeof createPrologue>, seconds: number, dt = 0.25) => {
  for (let t = 0; t < seconds; t += dt) p.update(dt);
};

describe("prólogo 04:43 (espinha: portaria escura, a voz, o relógio, o apagão) e o ônibus", () => {
  it("abre na portaria com a lâmpada baixa; a voz grava; um latido; às 04:44 apaga, o título e o ônibus", () => {
    const { log, fxs } = fx();
    const p = createPrologue(fxs);
    p.start();
    expect(log[0]).toBe(`lamp:${PROLOGUE.lamp}`);
    expect(log).toContain(`travel:${PROLOGUE.place}`);
    run(p, PROLOGUE.blackout + 0.5);
    expect(log.some((l) => l.startsWith("say:speech:Se você está ouvindo"))).toBe(true);
    expect(log).toContain("bark");
    expect(log).toContain("fade:0:0.15");
    expect(log).toContain("weather:silencio");
    expect(p.clock()).toBe("04:44");
    run(p, 12);
    expect(log.some((l) => l.includes("Grande Hotel das Águas"))).toBe(true);
    expect(log).toContain(`travel:${BUS.seat}`);
    expect(p.stage()).toBe("onibus");
  });

  it("no ônibus: puxar a cordinha depois da ponte desce certo; o motorista diz que fechou em 2005; chega na varanda", () => {
    const { log, fxs } = fx();
    const p = createPrologue(fxs);
    p.start("onibus");
    run(p, BUS.bridge + 1);
    expect(log.some((l) => l.includes("ponte"))).toBe(true);
    p.pull();
    run(p, 10);
    expect(log.some((l) => l.includes("Fechou em 2005."))).toBe(true);
    expect(log).toContain("travel:varanda");
    expect(log).toContain("done:false");
    expect(p.stage()).toBe("jogo");
  });

  it("errar não pune: puxar antes da ponte faz o ônibus parar mais à frente, e chega do mesmo jeito", () => {
    const { log, fxs } = fx();
    const p = createPrologue(fxs);
    p.start("onibus");
    run(p, 3);
    p.pull();
    run(p, 12);
    expect(log.some((l) => l.includes("mais à frente"))).toBe(true);
    expect(log).toContain("done:true");
  });

  it("sem puxar, o ônibus para sozinho no fim da linha (nada prende a pessoa)", () => {
    const { log, fxs } = fx();
    const p = createPrologue(fxs);
    p.start("onibus");
    run(p, BUS.end + 12);
    expect(log).toContain("done:true");
    expect(p.stage()).toBe("jogo");
  });

  it("pular: vai direto à varanda", () => {
    const { log, fxs } = fx();
    const p = createPrologue(fxs);
    p.start();
    p.skip();
    run(p, 3);
    expect(log).toContain("travel:varanda");
    expect(p.stage()).toBe("jogo");
  });
});
