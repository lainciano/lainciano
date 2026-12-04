import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { LAB_IDS, LAB_MODELS, type LabMeta } from "../src/game/lab/registry";
import { AUDIT_ITEMS, type AuditResult } from "../src/game/lab/audit";
import { lightGame } from "./helpers/light";

// B2: laboratório de modelos (só debug). O orçamento de CADA modelo do registro é conferido aqui: o teste itera
// `LAB_MODELS`, então cresce sozinho a cada modelo novo (e um modelo que passa do próprio `ceiling` quebra o teste).
// Movimento reduzido (sem inércia, sem luz girando) é coberto no unit de `orbit`: com ele o site entra em modo leitura
// e o jogo (e o laboratório) nem abre.

type LabSnap = {
  id: string | null;
  status: string;
  stats: { triangles: number; calls: number; meshes: number; materials: number; textures: unknown[] } | null;
  sizeCm: [number, number, number] | null;
  withinBudget: boolean | null;
  wireframe: boolean;
  post: number;
  spin: boolean;
};
type LabApi = {
  snapshot(): LabSnap;
  inspect(): { originals: { count: number; wireframe: number }; clones: { count: number; wireframe: number }; meshes: { clone: boolean; wireframe: boolean }[] };
  live(): { calls: number; triangles: number; geometries: number; textures: number };
  view(): { yaw: number; pitch: number; dist: number };
  setView(view: string): Promise<void>;
  shot(): Promise<{ view: string | null; tris: number; calls: number; sizeCm: [number, number, number] }>;
  audit(id?: string): Promise<AuditResult[]>;
};
type LabWindow = Window & { __criptaLab?: LabApi; __cripta?: unknown };

test.describe.configure({ timeout: 180_000 });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "laboratório é ferramenta de desktop");
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
  await lightGame(page, testInfo);
});

const snap = (page: Page) => page.evaluate(() => (window as unknown as LabWindow).__criptaLab?.snapshot() ?? null);

async function openLab(page: Page, extra = "") {
  await page.goto(`/?jogo=1&debug=1&lab=1${extra}`);
  await expect(page.locator("[data-lab-panel]")).toBeVisible({ timeout: 40_000 });
  await expect.poll(() => page.evaluate(() => !!(window as unknown as LabWindow).__criptaLab), { timeout: 40_000 }).toBe(true);
}

/** Escolhe o modelo pelo botão e espera ficar pronto. */
async function pick(page: Page, id: string) {
  await page.locator(`[data-lab-model="${id}"]`).click();
  await expect.poll(async () => ((await snap(page))?.id === id ? (await snap(page))?.status : null), { timeout: 60_000, message: id }).toBe("ready");
}

test("sem debug=1 o lab=1 é ignorado: o jogo abre normal e o código do laboratório nem é baixado", async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(".js") || r.url().includes(".js?")) scripts.push(r.text().catch(() => ""));
  });
  await page.goto("/?jogo=1&lab=1");
  await expect(page.locator("[data-game-stage] canvas")).toBeVisible({ timeout: 40_000 });
  await expect(page.locator("[data-lab-panel]")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as LabWindow).__criptaLab)).toBeUndefined();
  expect(await page.evaluate(() => (window as unknown as LabWindow).__cripta)).toBeUndefined();
  const bodies = await Promise.all(scripts);
  expect(bodies.length).toBeGreaterThan(3);
  expect(bodies.some((b) => b.includes("laboratório de modelos"))).toBe(false);
});

test("com debug a lista tem todos os ids do registro e clicar num id mostra os números", async ({ page }) => {
  await openLab(page);
  await expect(page.locator("[data-lab-model]")).toHaveCount(LAB_IDS.length);
  for (const id of LAB_IDS) await expect(page.locator(`[data-lab-model="${id}"]`)).toHaveCount(1);

  await pick(page, "lapis");
  const triangles = Number(await page.locator('[data-lab-stat="triangles"]').innerText());
  expect(triangles).toBeGreaterThan(0);
  expect(Number(await page.locator('[data-lab-stat="calls"]').innerText())).toBeGreaterThan(0);
  await expect(page.locator('[data-lab-stat="size"]')).toContainText("cm");
  await expect(page.locator('[data-lab-model="lapis"]')).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).searchParams.get("model")).toBe("lapis");
  expect((await snap(page))?.stats?.triangles).toBe(triangles);
});

test("&model=<id> abre direto naquele modelo", async ({ page }) => {
  await openLab(page, "&model=tapete");
  await expect.poll(async () => (await snap(page))?.status, { timeout: 60_000 }).toBe("ready");
  expect((await snap(page))?.id).toBe("tapete");
  await expect(page.locator('[data-lab-model="tapete"]')).toHaveAttribute("aria-pressed", "true");
});

test("cada modelo do registro respeita o próprio orçamento (e o desenhado de verdade também)", async ({ page }) => {
  await openLab(page);
  const report: string[] = [];
  for (const id of LAB_IDS) {
    await test.step(id, async () => {
      const meta: LabMeta = LAB_MODELS[id];
      await pick(page, id);
      const s = await snap(page);
      const stats = s?.stats;
      expect(stats, id).toBeTruthy();
      report.push(`${id}: ${stats!.triangles} tri, ${stats!.calls} chamadas, ${stats!.meshes} malhas, ${stats!.materials} materiais, ${stats!.textures.length} texturas, ${s!.sizeCm?.join("×")} cm`);
      expect(stats!.triangles, `${id}: triângulos`).toBeLessThanOrEqual(meta.ceiling.triangles);
      expect(stats!.calls, `${id}: chamadas de desenho`).toBeLessThanOrEqual(meta.ceiling.calls);
      expect(s!.withinBudget, id).toBe(true);
      await expect(page.locator("[data-lab-verdict]")).toHaveAttribute("data-state", "ok");
      // o que o three desenhou no quadro não passa do orçamento (a poda de frustum só pode baixar o número)
      await expect.poll(async () => (await page.evaluate(() => (window as unknown as LabWindow).__criptaLab?.live().calls)) ?? 0, { timeout: 30_000, message: `${id}: quadro` }).toBeGreaterThan(0);
      const live = await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.live());
      expect(live.calls, `${id}: chamadas no quadro`).toBeLessThanOrEqual(meta.ceiling.calls);
      expect(live.triangles, `${id}: triângulos no quadro`).toBeLessThanOrEqual(meta.ceiling.triangles);
      if (meta.size) {
        meta.size.forEach((cm, i) => expect(Math.abs(s!.sizeCm![i] - cm), `${id}: medida ${i}`).toBeLessThanOrEqual(Math.max(1, cm * 0.05)));
      }
    });
  }
  test.info().annotations.push({ type: "medidas", description: report.join(" | ") });
  console.log(report.join("\n"));
});

test("wireframe liga só nos clones do laboratório, nunca nos materiais compartilhados do kit", async ({ page }) => {
  await openLab(page, "&model=mesa");
  await expect.poll(async () => (await snap(page))?.status, { timeout: 60_000 }).toBe("ready");
  const inspect = () => page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.inspect());

  let before = await inspect();
  expect(before.clones.count).toBe(0);
  expect(before.originals.count).toBeGreaterThan(0);
  expect(before.originals.wireframe).toBe(0);

  await page.locator('[data-lab-tool="wireframe"]').click();
  await expect(page.locator('[data-lab-tool="wireframe"]')).toHaveAttribute("aria-pressed", "true");
  let on = await inspect();
  expect(on.clones.count).toBeGreaterThan(0);
  expect(on.clones.wireframe).toBe(on.clones.count);
  expect(on.originals.wireframe).toBe(0);
  expect(on.meshes.every((m) => m.clone && m.wireframe)).toBe(true);

  // trocar de modelo com o wireframe ligado mantém o wireframe (e os originais do novo modelo seguem intactos)
  await pick(page, "lapis");
  on = await inspect();
  expect(on.meshes.length).toBeGreaterThan(0);
  expect(on.meshes.every((m) => m.clone && m.wireframe)).toBe(true);
  expect(on.originals.wireframe).toBe(0);

  await page.locator('[data-lab-tool="wireframe"]').click();
  const off = await inspect();
  expect(off.meshes.every((m) => !m.clone && !m.wireframe)).toBe(true);
  expect(off.originals.wireframe).toBe(0);
  before = await inspect();
  expect(before.originals.wireframe).toBe(0);
});

test("a roda rola o painel do laboratório (o Lenis parado não a cancela)", async ({ page }) => {
  await openLab(page);
  const panel = page.locator("[data-lab-panel]");
  expect(await panel.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
  await panel.hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => panel.evaluate((el) => el.scrollTop), { timeout: 20_000 }).toBeGreaterThan(0);
});

test("pós 0/1/2, luz e órbita: arrastar gira, a roda aproxima, os limites valem; trocar de modelo não vaza geometria", async ({ page }) => {
  await openLab(page, "&model=mesa");
  await expect.poll(async () => (await snap(page))?.status, { timeout: 60_000 }).toBe("ready");

  for (const mode of [0, 2, 1]) {
    await page.locator(`[data-lab-post="${mode}"]`).click();
    await expect(page.locator(`[data-lab-post="${mode}"]`)).toHaveAttribute("aria-pressed", "true");
    expect((await snap(page))?.post).toBe(mode);
  }

  await page.locator('[data-lab-tool="spin"]').click();
  await expect(page.locator('[data-lab-tool="spin"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-lab-tool="spin"]').click();

  const view = () => page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.view());
  const v0 = await view();
  const canvas = page.locator("[data-game-stage] canvas");
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width * 0.7;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy - 40, { steps: 6 });
  await page.mouse.up();
  const v1 = await view();
  expect(v1.yaw).not.toBeCloseTo(v0.yaw, 2);
  expect(v1.pitch).not.toBeCloseTo(v0.pitch, 2);

  await page.mouse.move(cx, cy);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await view()).dist).toBeLessThan(v0.dist);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, -1000);
  await expect.poll(async () => (await view()).dist).toBeCloseTo(0.15, 2);
  for (let i = 0; i < 80; i++) await page.mouse.wheel(0, 1000);
  await expect.poll(async () => (await view()).dist).toBeCloseTo(4, 2);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy + 4000, { steps: 4 });
  await page.mouse.up();
  expect((await view()).pitch).toBeLessThanOrEqual((85 * Math.PI) / 180 + 1e-6);

  // trocar de modelo e voltar: nada fica na GPU além do que o modelo tem
  const geometries = () => page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.live().geometries);
  await expect.poll(geometries).toBeGreaterThan(0);
  const first = await geometries();
  await pick(page, "armario");
  await pick(page, "mesa");
  await expect.poll(geometries, { timeout: 20_000 }).toBe(first);
});

test("V1.1: vistas fixas devolvem os números do painel; silhueta a 3 m; sala usa a luz da camada; texel e régua", async ({ page }) => {
  await openLab(page);
  const shotOf = () => page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.shot());
  for (const id of ["caneca", "relogio", "balcao"]) {
    await pick(page, id);
    const s = (await snap(page))!;
    for (const view of ["frente", "34", "topo", "silhueta"]) {
      await page.locator(`[data-lab-view="${view}"]`).click();
      await expect(page.locator(`[data-lab-view="${view}"]`)).toHaveAttribute("aria-pressed", "true");
      const shot = await shotOf();
      expect(shot.view, `${id}/${view}`).toBe(view);
      expect(shot.tris, `${id}/${view}: tris`).toBe(s.stats!.triangles);
      expect(shot.calls, `${id}/${view}: chamadas`).toBe(s.stats!.calls);
      expect(shot.sizeCm).toEqual(s.sizeCm);
      expect(Number(await page.locator('[data-lab-stat="triangles"]').innerText())).toBe(shot.tris);
      const v = await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.view());
      if (view === "silhueta") expect(v.dist).toBeCloseTo(3, 2);
      if (view === "topo") expect(v.pitch).toBeGreaterThan(1.4);
    }
    // sala: a luz da camada + o piso desenham mais do que a peça sozinha
    await page.locator('[data-lab-view="sala"]').click();
    await expect.poll(async () => (await snap(page))?.status).toBe("ready");
    await expect.poll(async () => (await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.live().calls)), { timeout: 40_000, message: `${id}: sala` }).toBeGreaterThan(s.stats!.calls);
  }
  // texel: ligar mostra as faixas e a densidade da tela; desligar volta aos materiais originais
  await pick(page, "caneca");
  await page.locator('[data-lab-tool="texel"]').click();
  await expect(page.locator("[data-lab-texel]")).toBeVisible();
  await page.locator('[data-lab-tool="texel"]').click();
  await expect(page.locator("[data-lab-texel]")).toHaveCount(0);
  expect((await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.inspect())).originals.wireframe).toBe(0);
  await page.locator('[data-lab-tool="ruler"]').click();
  await expect(page.locator('[data-lab-tool="ruler"]')).toHaveAttribute("aria-pressed", "true");
});

// V0.1.2: auditoria automática do registro inteiro. NÃO exige verde: grava `test-results/audit-antessala.json` e compara
// com as exceções conhecidas (`audit-baseline.json`: por modelo e item, `{ count, reason }`). A lista só encolhe: falha nova,
// `count` acima do registrado (regressão dentro de peça já listada), `count` abaixo (baixe o número no JSON) e entrada que já
// passa (tire do JSON) reprovam. A V0.4.0 esvazia a lista.
test("auditoria do registro: cada falha está na lista de exceções conhecidas, com o mesmo número e motivo", async ({ page }) => {
  type Entry = { count: number; reason: string };
  const baseline = JSON.parse(readFileSync("src/game/lab/audit-baseline.json", "utf8")) as { failures: Record<string, Record<string, Entry>> };
  await openLab(page);
  const results = await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.audit());
  expect(results.map((r) => r.id)).toEqual(LAB_IDS);
  for (const r of results) expect(r.items.map((i) => i.item), r.id).toEqual([...AUDIT_ITEMS]);

  const failures = results.flatMap((r) => r.items.filter((i) => !i.ok).map((i) => ({ id: r.id, item: i.item, detail: i.detail, count: i.count })));
  const known = (f: { id: string; item: string }) => baseline.failures[f.id]?.[f.item];
  const unknown = failures.filter((f) => !known(f));
  const grew = failures.filter((f) => known(f) && f.count > known(f)!.count);
  const shrank = failures.filter((f) => known(f) && f.count < known(f)!.count);
  const stale = Object.entries(baseline.failures).flatMap(([id, items]) => Object.keys(items).filter((item) => !failures.some((f) => f.id === id && f.item === item)).map((item) => `${id}/${item}`));
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/audit-antessala.json", JSON.stringify({ total: results.length, ok: results.filter((r) => r.ok).length, failures, unknown, grew, shrank, stale, results }, null, 2));

  for (const [id, items] of Object.entries(baseline.failures)) {
    expect(LAB_IDS as string[], `baseline: id "${id}" não está no registro`).toContain(id);
    for (const [item, entry] of Object.entries(items)) {
      expect(AUDIT_ITEMS as readonly string[], `baseline: item "${item}" de ${id}`).toContain(item);
      expect(entry.reason.trim().length, `baseline: ${id}/${item} sem motivo`).toBeGreaterThan(20);
      expect(entry.count, `baseline: ${id}/${item} sem count`).toBeGreaterThan(0);
    }
  }
  const line = (f: { id: string; item: string; detail: string; count: number }) => `${f.id}/${f.item} (count ${f.count}): ${f.detail}`;
  expect(unknown.map(line), "falha nova fora de audit-baseline.json").toEqual([]);
  expect(grew.map((f) => `${line(f)}; baseline ${known(f)!.count}`), "falha cresceu dentro de item já listado").toEqual([]);
  expect(shrank.map((f) => `${line(f)}; baseline ${known(f)!.count}: baixe o número no JSON`), "falha diminuiu").toEqual([]);
  expect(stale, "já passa: tire de audit-baseline.json").toEqual([]);

  // `audit(id)` devolve só aquele; id desconhecido é erro, não lista vazia
  const one = await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.audit("caneca"));
  expect(one.map((r) => r.id)).toEqual(["caneca"]);
  expect(await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.audit("nao-existe").then(() => "ok", () => "erro"))).toBe("erro");
});

test("o painel lista as falhas da auditoria do modelo escolhido", async ({ page }) => {
  await openLab(page, "&model=mesa");
  await expect.poll(async () => (await snap(page))?.status, { timeout: 60_000 }).toBe("ready");
  // o texto esperado vem da própria auditoria, não de um defeito específico de uma peça
  const [result] = await page.evaluate(() => (window as unknown as LabWindow).__criptaLab!.audit("mesa"));
  const failing = result.items.find((i) => !i.ok);
  expect(failing, "a mesa deve ter ao menos uma falha conhecida para este teste").toBeTruthy();
  const row = page.locator(`[data-lab-audit-item="${failing!.item}"]`);
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row).toContainText(failing!.detail);
  await pick(page, "caneca");
  await expect(page.locator("[data-lab-audit]")).toHaveAttribute("data-state", /ok|over/, { timeout: 30_000 });
});

// V0.1.4: mesa de sons (`som=1`). O pico vem do analisador em série com o barramento do site.
const countAudioContexts = () => {
  const w = window as unknown as { __ctxCount?: number; AudioContext: typeof AudioContext };
  w.__ctxCount = 0;
  const Native = w.AudioContext;
  w.AudioContext = class extends Native {
    constructor(...args: ConstructorParameters<typeof AudioContext>) {
      super(...args);
      w.__ctxCount = (w.__ctxCount ?? 0) + 1;
    }
  };
};

test("mesa de sons: com o som ligado e um gesto, tocar tick passa de -60 dBFS", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lainciano:som:v1", "on"));
  await page.addInitScript(countAudioContexts);
  await openLab(page, "&som=1");
  expect(await page.locator("[data-lab-sound]").count()).toBeGreaterThanOrEqual(7 + 9);
  const button = page.locator('[data-lab-sound-play="sfx:tick"]');
  await expect(button).toBeEnabled();
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.locator("[data-lab-panel] h2").click(); // o gesto que libera o áudio
  await button.click();
  const peak = page.locator('[data-lab-sound-peak="sfx:tick"]');
  await expect.poll(async () => parseFloat((await peak.textContent()) ?? "NaN"), { timeout: 10_000 }).toBeGreaterThan(-60);
  await expect(page.locator("[data-lab-sounds]")).toHaveAttribute("data-lab-sounds-audio", "ready");
});

test("mesa de sons: com o som desligado os botões ficam desabilitados e nenhum nó de áudio nasce", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lainciano:som:v1", "off"));
  await page.addInitScript(countAudioContexts);
  await openLab(page, "&som=1");
  const buttons = page.locator("[data-lab-sound-play]");
  expect(await buttons.count()).toBeGreaterThan(0);
  for (const b of await buttons.all()) await expect(b).toBeDisabled();
  await expect(page.locator("[data-lab-sounds]")).toHaveAttribute("data-lab-sounds-audio", "none");
  expect(await page.evaluate(() => (window as unknown as { __ctxCount?: number }).__ctxCount)).toBe(0);
});
