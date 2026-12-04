import { expect, test, type Page } from "@playwright/test";
import { STRINGS } from "../src/game/shell/strings";
import { lightGame } from "./helpers/light";

// V0.3.3 (controles R5): FOV Hor+ pela janela e o convite "gire o celular para ver mais" no toque em pé.

type CriptaWindow = Window & { __cripta?: { camera: { fov: number }; renderer: { frames: number } } };

const fov = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.camera.fov ?? null);
const invite = (page: Page) => page.locator("[data-game-rotate]");

async function open(page: Page) {
  await page.goto("/?jogo=1&debug=1");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 40_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.renderer.frames ?? 0), { timeout: 30_000 }).toBeGreaterThan(3);
}

test.describe.configure({ timeout: 150_000 });

test.beforeEach(async ({ page }, testInfo) => {
  await page.route("**/api/run", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
  // `once`: o que o jogo grava (a marca do convite) fica ao recarregar
  await lightGame(page, testInfo, {}, { once: true });
});

test("celular em pé: vertical 78, o convite aparece uma vez, some sozinho e não volta; deitado não aparece", async ({ page, isMobile }) => {
  test.skip(!isMobile, "toque");
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  expect(await fov(page)).toBe(78);
  await expect(invite(page)).toHaveText(STRINGS.rotatePhone, { timeout: 30_000 });
  // não bloqueia: o toque atravessa
  expect(await invite(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  await expect(invite(page)).toHaveCount(0, { timeout: 30_000 });
  await open(page);
  await page.waitForTimeout(2000);
  await expect(invite(page)).toHaveCount(0);
});

test("celular deitado: sem convite, vertical do ajuste com o teto horizontal de 105", async ({ page, isMobile }) => {
  test.skip(!isMobile, "toque");
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page);
  await page.waitForTimeout(2000);
  await expect(invite(page)).toHaveCount(0);
  const aspect = 844 / 390;
  const v = (await fov(page))!;
  expect((2 * Math.atan(Math.tan((v * Math.PI) / 360) * aspect) * 180) / Math.PI).toBeCloseTo(105, 1);
});

test("desktop: o FOV só muda com a janela (estreita em pé sem convite; larga com teto)", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop");
  await open(page);
  expect(await fov(page)).toBe(63.1);
  await page.keyboard.press("l");
  await expect(page.locator("[data-game-places]")).toBeVisible();
  expect(await fov(page)).toBe(63.1);
  // o 1º gesto pede tela cheia (useGameSession), e janela em tela cheia não se redimensiona
  await page.evaluate(() => (document.fullscreenElement ? document.exitFullscreen() : undefined));
  await page.setViewportSize({ width: 450, height: 800 });
  await expect.poll(() => fov(page)).toBe(78);
  await page.waitForTimeout(1000);
  await expect(invite(page)).toHaveCount(0);
  await page.setViewportSize({ width: 960, height: 400 });
  await expect.poll(async () => Math.round((await fov(page))! * 10) / 10).toBeLessThan(63.1);
  await page.setViewportSize({ width: 800, height: 500 });
  await expect.poll(() => fov(page)).toBe(63.1);
});
