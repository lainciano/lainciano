import { describe, expect, it, vi } from "vitest";
import { createPostControl } from "./post";

const fake = () => ({ setPostMode: vi.fn(), setFade: vi.fn(), glitch: vi.fn() });

describe("ctx.post", () => {
  it("mode e glitch passam ao engine (glitch: força e duração na ordem do engine)", () => {
    const e = fake();
    const post = createPostControl(e);
    post.mode(0);
    post.glitch(0.5, 2);
    expect(e.setPostMode).toHaveBeenCalledWith(0);
    expect(e.glitch).toHaveBeenCalledWith(2, 0.5);
  });

  it("fade com duração é rampa linear pelo tick; sem duração é na hora", () => {
    const e = fake();
    const post = createPostControl(e);
    post.fade(0, 2);
    post.tick(1);
    expect(e.setFade).toHaveBeenLastCalledWith(0.5);
    post.tick(5);
    expect(e.setFade).toHaveBeenLastCalledWith(0);
    post.fade(1, 0);
    expect(e.setFade).toHaveBeenLastCalledWith(1);
  });

  it("reset volta ao PSX, fade 1 e cancela a rampa", () => {
    const e = fake();
    const post = createPostControl(e);
    post.mode(0);
    post.fade(0, 4);
    post.reset();
    expect(e.setPostMode).toHaveBeenLastCalledWith(1);
    expect(e.setFade).toHaveBeenLastCalledWith(1);
    e.setFade.mockClear();
    post.tick(1);
    expect(e.setFade).not.toHaveBeenCalled();
  });
});
