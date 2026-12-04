import { describe, expect, it, vi } from "vitest";
import { createPointerLock } from "./pointerLock";

// Travamento do mouse sobre falsos: `unadjustedMovement` (R6) e a volta ao pedido simples.

type Options = { unadjustedMovement?: boolean } | undefined;

function rig(behave: (options: Options, grant: () => void, error: () => void) => Promise<void> | undefined) {
  const doc = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, exitPointerLock() {} });
  const grant = () => {
    doc.pointerLockElement = target;
    doc.dispatchEvent(new Event("pointerlockchange"));
  };
  const error = () => doc.dispatchEvent(new Event("pointerlockerror"));
  const request = vi.fn((options?: Options) => behave(options, grant, error));
  const target = { requestPointerLock: request } as unknown as HTMLElement;
  const paused: boolean[] = [];
  let walking = true;
  const lock = createPointerLock({
    target,
    doc: doc as unknown as Document,
    coarse: () => false,
    walking: () => walking,
    onPause: (p) => paused.push(p),
    onGrab: () => {},
    onLost: () => {},
    on: (el, type, fn) => el.addEventListener(type, fn),
  });
  return { lock, request, paused, error, setWalking: (v: boolean) => (walking = v) };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const unsupported = () => Promise.reject(Object.assign(new Error("unadjusted"), { name: "NotSupportedError" }));

describe("pointer lock · movimento sem aceleração (R6)", () => {
  it("pede com unadjustedMovement", async () => {
    const r = rig((_o, grant) => {
      grant();
      return Promise.resolve();
    });
    r.lock.request();
    await tick();
    expect(r.request.mock.calls).toEqual([[{ unadjustedMovement: true }]]);
    expect(r.lock.locked()).toBe(true);
  });

  it("pointer lock: rejeição de unadjustedMovement cai no pedido simples", async () => {
    const r = rig((o, grant, error) => {
      if (o?.unadjustedMovement) {
        error(); // o navegador também dispara o evento: não conta como falha
        return unsupported();
      }
      grant();
      return Promise.resolve();
    });
    r.lock.request();
    await tick();
    expect(r.request.mock.calls).toEqual([[{ unadjustedMovement: true }], []]);
    expect(r.lock.locked()).toBe(true);
    expect(r.lock.dragLook()).toBe(false);
    expect(r.paused).toEqual([false]);
  });

  it("os dois pedidos recusados contam uma falha só", async () => {
    const r = rig((_o, _g, error) => {
      error();
      return Promise.reject(new Error("recusado"));
    });
    r.lock.request();
    await tick();
    expect(r.request).toHaveBeenCalledTimes(2);
    expect(r.paused, "uma queda para arrastar-olha, um aviso").toEqual([false]);
    expect(r.lock.dragLook()).toBe(true);
  });

  it("um painel aberto (ou o jogo fechado) antes da resposta não pede de novo", async () => {
    const closed = rig(() => unsupported());
    closed.lock.request();
    closed.lock.release();
    await tick();
    expect(closed.request).toHaveBeenCalledTimes(1);
    const panel = rig(() => unsupported());
    panel.lock.request();
    panel.setWalking(false);
    await tick();
    expect(panel.request).toHaveBeenCalledTimes(1);
  });

  it("navegador sem promessa: um pedido só, e o evento de erro vale", async () => {
    const r = rig((_o, _g, error) => {
      error();
      return undefined;
    });
    r.lock.request();
    await tick();
    expect(r.request).toHaveBeenCalledTimes(1);
    expect(r.lock.dragLook()).toBe(true);
  });
});
