import { expect, test } from "@playwright/test";
import { lightGame } from "./helpers/light";

// V0.1.3: painel `?debug=1&hud=1` (celular 390×844). Números iguais a `__cripta` (±1), sem `debug=1` nada monta e o
// chunk do painel não é pedido, e o painel não cobre os botões de toque.
type W = Window & { __cripta?: { fps: { p50: number; p95: number }; renderer: { frame: { calls: number; triangles: number } } } };
test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "painel pensado para o celular");
  await page.addInitScript(() => localStorage.setItem("lainciano:som:v1", "off"));
  await lightGame(page, testInfo);
});

test("hud=1 com debug=1 mostra os números de __cripta e não cobre os botões de toque", async ({ page }) => {
  await page.goto("/?jogo=1&debug=1&hud=1");
  const hud = page.locator("[data-game-hud]");
  await expect(hud).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__cripta?.renderer.frame.calls ?? 0), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(page.locator('[data-hud="frame"]')).toContainText("calls");
  const nums = (t: string) => (t.match(/\d+[.,]?\d*/g) ?? []).map((n) => Number(n.replace(",", ".")));
  await expect
    .poll(async () => {
      const text = await page.locator('[data-hud="frame"]').innerText();
      const real = await page.evaluate(() => (window as unknown as W).__cripta!.renderer.frame);
      const [calls] = nums(text.replace(/\./g, ""));
      return Math.abs(calls - real.calls) <= 1;
    })
    .toBe(true);
  // O painel lê a cada 0,5 s e o motor muda a cada quadro: compara na hora em que o painel acabou de repintar.
  const pair = await page.evaluate(
    () =>
      new Promise<{ text: string; fps: { p50: number; p95: number } }>((resolve) => {
        const el = document.querySelector('[data-hud="fps"]')!;
        const mo = new MutationObserver(() => {
          mo.disconnect();
          resolve({ text: el.textContent ?? "", fps: { ...(window as unknown as W).__cripta!.fps } });
        });
        mo.observe(el, { childList: true, characterData: true, subtree: true });
      }),
  );
  const m = /p50 ([\d.,]+) ms.*p95 ([\d.,]+) ms/.exec(pair.text)!;
  const [p50, p95] = [m[1], m[2]].map((v) => Number(v.replace(/\./g, "").replace(",", ".")));
  expect(Math.abs(p50 - pair.fps.p50)).toBeLessThanOrEqual(1);
  expect(Math.abs(p95 - pair.fps.p95)).toBeLessThanOrEqual(1);
  const copy = page.locator("[data-hud-copy]");
  const b = (await copy.boundingBox())!;
  expect(b.height).toBeGreaterThanOrEqual(44);
  expect(b.width).toBeGreaterThanOrEqual(44);
  const box = (await hud.boundingBox())!;
  for (const sel of ["[data-game-exit]", "[data-game-touch-tools] button"]) {
    for (const el of await page.locator(sel).all()) {
      const o = await el.boundingBox();
      if (!o) continue;
      const hit = box.x < o.x + o.width && o.x < box.x + box.width && box.y < o.y + o.height && o.y < box.y + box.height;
      expect(hit, sel).toBe(false);
    }
  }
});

test("sem debug=1, hud=1 não monta nada e o código do painel não é baixado", async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().includes(".js")) scripts.push(r.text().catch(() => ""));
  });
  await page.goto("/?jogo=1&hud=1");
  await expect(page.locator("[data-game-shell]")).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  await expect(page.locator("[data-game-hud]")).toHaveCount(0);
  const all = (await Promise.all(scripts)).join("\n");
  expect(all).not.toContain("números de desempenho (debug)");
});
