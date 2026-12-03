import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { lightGame } from "./helpers/light";

// V0.2.2: o modo blockout (`?debug=1&blockout=1`): a sala em caixas cinza a partir dos contratos. O fluxo inteiro (celular, carta,
// leitor, porta, cadeado, gaveta, relógio) roda em cinza com `CRIPTA_BLOCKOUT=1` nos specs `game-antessala-main` e `-clock`.
// Aqui: abre sem erro, orçamento e as fotos das poses (só com `CRIPTA_CAPTURAS=<pasta>`).

type Frame = { calls: number; triangles: number };
type CriptaWindow = Window & { __cripta?: { layer: string; place: string | null; renderer: { frames: number; frameErrors: number; frame: Frame }; hands(v: boolean): void } };

const CAPTURES = process.env.CRIPTA_CAPTURAS ?? "";
const POSES = ["entrada", "balcao", "atras-balcao", "relogio", "quadro", "janela", "sofa", "cabideiro", "vitrine", "porta-norte", "porta-porao"];
const BENIGN = [/requestFullscreen/, /GL Driver Message/, /KHR_parallel_shader_compile/, /GPU stall/];

const cripta = (page: Page) => page.evaluate(() => {
  const c = (window as unknown as CriptaWindow).__cripta;
  return c ? { layer: c.layer, place: c.place, frames: c.renderer.frames, frameErrors: c.renderer.frameErrors, frame: c.renderer.frame } : null;
});

async function open(page: Page, query: string) {
  await page.goto(`/?jogo=1&debug=1&blockout=1${query}`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 40_000 });
  await expect.poll(async () => (await cripta(page))?.frames ?? 0, { timeout: 30_000 }).toBeGreaterThan(3);
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/run", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
});

test.describe("antessala · blockout", () => {
  test.describe.configure({ timeout: 150_000 });
  test.skip(({ isMobile }) => isMobile, "desktop");

  test("abre em cinza, na entrada, sem erro no console e com poucas chamadas", async ({ page }, testInfo) => {
    await lightGame(page, testInfo);
    const logs: string[] = [];
    page.on("console", (m) => {
      if ((m.type() === "error" || m.type() === "warning") && !BENIGN.some((re) => re.test(m.text()))) logs.push(m.text());
    });
    page.on("pageerror", (e) => logs.push(e.message));
    await open(page, "&shot=antessala-entrada");
    const c = await cripta(page);
    expect(c?.layer).toBe("antessala");
    expect(c?.place).toBe("entrada");
    expect(c?.frameErrors).toBe(0);
    await testInfo.attach("quadro.json", { body: JSON.stringify(c?.frame), contentType: "application/json" });
    expect(c?.frame.calls ?? Infinity).toBeLessThanOrEqual(120);
    expect(logs, logs.join("\n")).toEqual([]);
  });

  test("fotos das poses (só com CRIPTA_CAPTURAS)", async ({ page }) => {
    test.skip(!CAPTURES, "defina CRIPTA_CAPTURAS=<pasta>");
    mkdirSync(CAPTURES, { recursive: true });
    const metrics: Record<string, unknown> = {};
    for (const pose of POSES) {
      await open(page, `&shot=antessala-${pose}`);
      await page.addStyleTag({ content: "[data-game-exit] { visibility: hidden !important; }" });
      await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.hands(false));
      const before = (await cripta(page))?.frames ?? 0;
      await expect.poll(async () => (await cripta(page))?.frames ?? 0).toBeGreaterThan(before + 2);
      writeFileSync(`${CAPTURES}/blockout-${pose}.png`, await page.screenshot());
      metrics[pose] = (await cripta(page))?.frame;
    }
    writeFileSync(`${CAPTURES}/blockout-metricas.json`, `${JSON.stringify(metrics, null, 2)}\n`);
  });
});
