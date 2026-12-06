import { describe, expect, it } from "vitest";
import { BUS, PROLOGUE, createPrologue, type PrologueFx } from "./prologue";

function fx(walker = false) {
  const log: string[] = [];
  const fxs: PrologueFx = {
    ...(walker ? { walk: (p: string) => void log.push(`walk:${p}`) } : {}),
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
    run(p, BUS.bridge + BUS.end + 12);
    expect(log).toContain("done:true");
    expect(p.stage()).toBe("jogo");
  });

  it("a troca para o ônibus não é seca: o motor e a chuva chegam no escuro antes da imagem, que entra num fade longo", () => {
    const { log, fxs } = fx();
    const p = createPrologue(fxs);
    p.start();
    run(p, PROLOGUE.busAt + 0.5);
    const engine = log.indexOf("sfx:onibus-motor");
    const bus = log.indexOf(`travel:${BUS.seat}`);
    expect(engine).toBeGreaterThan(log.indexOf("fade:0:0.15"));
    expect(bus).toBeGreaterThan(engine);
    expect(log[bus + 2]).toBe(`fade:1:${BUS.fadeIn}`);
  });

  it("no ônibus há o que fazer: a carta escorrega cedo; lidas a carta e o mapa, a ponte não demora", () => {
    const { log, fxs } = fx();
    const p = createPrologue(fxs);
    p.start("onibus");
    expect(p.busBeat()).toBe("carta");
    run(p, BUS.slide + 0.5);
    expect(log.some((l) => l.includes("a carta escorrega"))).toBe(true);
    p.read("carta");
    expect(p.busBeat()).toBe("mapa");
    p.read("mapa");
    expect(p.bridgeAt()).toBe(BUS.minBridge);
    expect(p.busBeat()).toBeNull();
    run(p, BUS.minBridge);
    expect(log.some((l) => l.includes("ponte"))).toBe(true);
    expect(p.busBeat()).toBe("cordinha");
  });

  it("descer andando: o ônibus encosta, a porta abre, a pessoa anda até a porta; só lá escurece e vem a varanda", () => {
    const { log, fxs } = fx(true);
    const p = createPrologue(fxs);
    p.start("onibus");
    run(p, BUS.bridge + 1);
    p.pull();
    run(p, BUS.stop + 0.5);
    expect(log).toContain(`walk:${BUS.door}`);
    expect(log.some((l) => l.includes("a porta abre"))).toBe(true);
    expect(log).not.toContain("travel:varanda");
    const fades = log.filter((l) => l === "fade:0:1.2").length;
    expect(fades).toBe(0);
    p.atDoor();
    run(p, 0.5);
    expect(log).toContain("fade:0:1.2");
    expect(log.some((l) => l.includes("alameda"))).toBe(true);
    run(p, 3);
    expect(log).toContain("travel:varanda");
    expect(log.filter((l) => l.startsWith("travel:")).at(-1)).toBe("travel:varanda");
    expect(p.stage()).toBe("jogo");
  });

  it("se a caminhada não chega à porta, o fade vem mesmo assim (nada prende)", () => {
    const { log, fxs } = fx(true);
    const p = createPrologue(fxs);
    p.start("onibus");
    p.pull();
    run(p, BUS.stop + BUS.walkMax + 4);
    expect(log).toContain("travel:varanda");
    expect(log).toContain("done:true");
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
