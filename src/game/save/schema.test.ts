import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, SAVE_VERSION, initialSave, isValidSave, migrate, parseSave } from "./schema";

const NOW = 1_700_000_000_000;

describe("save schema", () => {
  it("usa a versão 2 e os ajustes padrão do contrato", () => {
    expect(SAVE_VERSION).toBe(2);
    expect(DEFAULT_SETTINGS).toEqual({
      fov: 63.1,
      bob: true,
      scares: true,
      subtitles: true,
      quality: "auto",
      sensitivity: 1,
      touchSensitivity: 1,
      bigReticle: false,
      volume: 1,
      holdMode: "hold",
      keyPreset: "wasd",
      motion: "system",
      inertia: true,
      invertY: false,
      sprintMode: "hold",
    });
  });

  it("volume (T11) é opcional no save gravado antes dele: entra como 1, sem virar save quebrado", () => {
    const old = { ...initialSave(NOW), settings: { fov: 70, bob: false, scares: true, subtitles: true, quality: "medio", sensitivity: 1.5 } };
    const { save, broken } = parseSave(JSON.stringify(old), NOW);
    expect(broken).toBeNull();
    expect(save.settings).toEqual({ fov: 70, bob: false, scares: true, subtitles: true, quality: "medio", sensitivity: 1.5, volume: 1, touchSensitivity: 1, bigReticle: false, holdMode: "hold", keyPreset: "wasd", motion: "system", inertia: true, invertY: false, sprintMode: "hold" });
    const bad = { ...initialSave(NOW), settings: { ...DEFAULT_SETTINGS, volume: 2 } };
    expect(parseSave(JSON.stringify(bad), NOW).broken).not.toBeNull();
  });

  it("save sem `cartaoUsado` é válido e lê falso", () => {
    const { save, broken } = parseSave(JSON.stringify(initialSave(NOW)), NOW);
    expect(broken).toBeNull();
    expect(save.cartaoUsado === true).toBe(false);
    const com = parseSave(JSON.stringify({ ...initialSave(NOW), cartaoUsado: true }), NOW);
    expect(com.broken).toBeNull();
    expect(com.save.cartaoUsado).toBe(true);
  });

  it("estado inicial: o hotel, na varanda, sem progresso", () => {
    expect(initialSave(NOW)).toEqual({
      version: 2,
      layer: "hotel",
      place: "varanda",
      items: [],
      flags: {},
      puzzles: {},
      relics: [],
      settings: DEFAULT_SETTINGS,
      startedAt: NOW,
      playMs: 0,
    });
  });

  it("ausente vira o estado inicial, sem quebrado", () => {
    expect(parseSave(null, NOW)).toEqual({ save: initialSave(NOW), broken: null });
  });

  it("JSON inválido vira inicial e devolve o texto original em broken", () => {
    const raw = "{nao eh json";
    expect(parseSave(raw, NOW)).toEqual({ save: initialSave(NOW), broken: raw });
  });

  it("versão desconhecida vira inicial e broken", () => {
    const raw = JSON.stringify({ version: 99 });
    expect(parseSave(raw, NOW)).toEqual({ save: initialSave(NOW), broken: raw });
  });

  it("FOV fora de 50-80 é rejeitado e cai no inicial", () => {
    const bad = { ...initialSave(NOW), settings: { ...DEFAULT_SETTINGS, fov: 120 } };
    const raw = JSON.stringify(bad);
    expect(parseSave(raw, NOW)).toEqual({ save: initialSave(NOW), broken: raw });
  });

  it("FOV vertical (V0.3.3): aceita 50 e o 62 de saves antigos, rejeita 49", () => {
    const withFov = (fov: number) => parseSave(JSON.stringify({ ...initialSave(NOW), settings: { ...DEFAULT_SETTINGS, fov } }), NOW);
    for (const fov of [50, 62]) {
      expect(withFov(fov).broken).toBeNull();
      expect(withFov(fov).save.settings.fov).toBe(fov);
    }
    expect(withFov(49).broken).not.toBeNull();
  });

  it("qualidade fora de auto/alto/medio/baixo é rejeitada", () => {
    const bad = { ...initialSave(NOW), settings: { ...DEFAULT_SETTINGS, quality: 720 } };
    const raw = JSON.stringify(bad);
    expect(parseSave(raw, NOW).broken).toBe(raw);
  });

  it("camada desconhecida é rejeitada", () => {
    const raw = JSON.stringify({ ...initialSave(NOW), layer: "porao" });
    expect(parseSave(raw, NOW).broken).toBe(raw);
  });

  it("save válido volta igual", () => {
    const save = {
      ...initialSave(NOW),
      layer: "hotel" as const,
      place: "mesa",
      items: ["chave"],
      flags: { porta: true },
      puzzles: { gaveta: { digits: [1, 2, 3] } },
      relics: [{ id: "limiar", clean: true }],
      settings: { ...DEFAULT_SETTINGS, quality: "medio" as const, fov: 70 },
      playMs: 1234,
    };
    expect(parseSave(JSON.stringify(save), NOW)).toEqual({ save, broken: null });
  });

  it("campos extras são ignorados (versões futuras da mesma major)", () => {
    const raw = JSON.stringify({ ...initialSave(NOW), futuro: 1 });
    const { save, broken } = parseSave(raw, NOW);
    expect(broken).toBeNull();
    expect(save).toEqual(initialSave(NOW));
  });

  it("v1 → v2: ajustes ficam (qualidade numérica vira auto), o progresso da sala antiga zera, nasce no hotel", () => {
    const v1 = { version: 1, layer: "antessala", place: "balcao", items: ["cartao"], flags: { "lido:carta": true }, puzzles: { antessalaMain: {} }, relics: [{ id: "limiar", clean: true }], settings: { ...DEFAULT_SETTINGS, quality: 360, fov: 70, volume: 0.3 }, startedAt: 5, playMs: 900 };
    const out = migrate(v1) as Record<string, unknown>;
    expect(out).toMatchObject({ version: 2, layer: "hotel", place: "varanda", items: [], flags: {}, puzzles: {}, relics: [{ id: "limiar", clean: true }], startedAt: 5, playMs: 900 });
    expect(out.settings).toMatchObject({ quality: "auto", fov: 70, volume: 0.3 });
    expect(parseSave(JSON.stringify(v1), 0).broken).toBeNull();
  });

  it("a qualidade v2 é auto, alto, medio ou baixo", () => {
    expect(isValidSave({ ...initialSave(0), settings: { ...DEFAULT_SETTINGS, quality: "baixo" } })).toBe(true);
    expect(isValidSave({ ...initialSave(0), settings: { ...DEFAULT_SETTINGS, quality: 240 } })).toBe(false);
  });

  it("migrate devolve o mesmo objeto na versão atual", () => {
    const data = { ...initialSave(NOW) };
    expect(migrate(data)).toBe(data);
  });

  it("migrate deixa passar o que não conhece", () => {
    expect(migrate(null)).toBeNull();
    const futuro = { version: 99 };
    expect(migrate(futuro)).toBe(futuro);
  });
});

describe("ajustes de segurar e teclas (V0.3.6a)", () => {
  it("save antigo entra com \"manter\" e o padrão WASD; valores novos passam", () => {
    const old = JSON.parse(JSON.stringify(initialSave(0)));
    delete old.settings.holdMode;
    delete old.settings.keyPreset;
    const { save, broken } = parseSave(JSON.stringify(old), 1);
    expect(broken).toBeNull();
    expect(save.settings).toMatchObject({ holdMode: "hold", keyPreset: "wasd" });
    expect(isValidSave({ ...save, settings: { ...save.settings, holdMode: "toggle", keyPreset: "arrows" } })).toBe(true);
    expect(isValidSave({ ...save, settings: { ...save.settings, holdMode: "x" } })).toBe(false);
  });
});

describe("save · ajustes de movimento e controles (V0.3.6b, aditivos)", () => {
  it("save antigo ganha os padrões; valores fora da lista não passam", () => {
    const old = JSON.parse(JSON.stringify(initialSave(NOW))) as { settings: Record<string, unknown> };
    for (const key of ["motion", "inertia", "invertY", "sprintMode"]) delete old.settings[key];
    const { save, broken } = parseSave(JSON.stringify(old), NOW);
    expect(broken).toBeNull();
    expect(save.settings).toEqual(DEFAULT_SETTINGS);
    expect(isValidSave({ ...save, settings: { ...save.settings, motion: "reduced", invertY: true, inertia: false, sprintMode: "toggle" } })).toBe(true);
    expect(isValidSave({ ...save, settings: { ...save.settings, motion: "x" } })).toBe(false);
    expect(isValidSave({ ...save, settings: { ...save.settings, sprintMode: "x" } })).toBe(false);
  });
});
