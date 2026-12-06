import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../save/schema";
import { createSettingsApplier } from "./settingsApply";

function setup(initial = DEFAULT_SETTINGS) {
  const target = { fov: vi.fn(), quality: vi.fn(), volume: vi.fn(), player: vi.fn() };
  return { target, apply: createSettingsApplier(target, initial) };
}

describe("ajustes aplicados na hora (T11, revisão I1)", () => {
  it("alternar balanço, legendas ou sustos não mexe na qualidade nem no FOV (a descida do FpsGuard fica)", () => {
    const { target, apply } = setup();
    apply({ ...DEFAULT_SETTINGS, bob: false });
    apply({ ...DEFAULT_SETTINGS, bob: false, subtitles: false });
    apply({ ...DEFAULT_SETTINGS, bob: false, subtitles: false, scares: false });
    expect(target.quality).not.toHaveBeenCalled();
    expect(target.fov).not.toHaveBeenCalled();
    expect(target.player).toHaveBeenCalledTimes(3);
  });

  it("qualidade só quando muda; voltar a auto chama com auto", () => {
    const { target, apply } = setup();
    apply({ ...DEFAULT_SETTINGS, quality: "alto" });
    apply({ ...DEFAULT_SETTINGS, quality: "alto", fov: 70 });
    apply({ ...DEFAULT_SETTINGS, quality: "auto", fov: 70 });
    expect(target.quality.mock.calls).toEqual([["alto"], ["auto"]]);
    expect(target.fov.mock.calls).toEqual([[70]]);
  });

  it("o volume só chega ao áudio quando muda (e na hora)", () => {
    const { target, apply } = setup();
    apply({ ...DEFAULT_SETTINGS, bob: false });
    expect(target.volume).not.toHaveBeenCalled();
    apply({ ...DEFAULT_SETTINGS, volume: 0.4 });
    expect(target.volume).toHaveBeenCalledWith(0.4);
    apply({ ...DEFAULT_SETTINGS, volume: 0.4, fov: 70 });
    expect(target.volume).toHaveBeenCalledTimes(1);
  });
});
