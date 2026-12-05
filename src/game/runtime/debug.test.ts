import { afterEach, describe, expect, it, vi } from "vitest";
import { hdRequested } from "./debug";

afterEach(() => vi.unstubAllEnvs());

describe("hdRequested", () => {
  it("liga com hd=1 em desenvolvimento", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(hdRequested("?jogo=1&hd=1")).toBe(true);
    expect(hdRequested("?jogo=1")).toBe(false);
  });
  it("em produção só com debug=1", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(hdRequested("?jogo=1&hd=1")).toBe(false);
    expect(hdRequested("?jogo=1&debug=1&hd=1")).toBe(true);
  });
});
