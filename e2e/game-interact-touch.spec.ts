import { expect, test, type Page } from "@playwright/test";
import { initialSave } from "../src/game/save/schema";

// T9 · toque: o rótulo do segurar e o cartão do exame não mostram tecla em ponteiro grosso. Tocar num objeto ao
// alcance age (o exame abre); num objeto de segurar mostra a dica por toque. O segurar por toque (dedo parado no
// objeto) e a pinça do exame (T12) estão em game-complete.spec.ts.

type CriptaWindow = Window & { __cripta?: { aimAt(id: string): boolean; renderer: { frames: number }; place: string | null; interact: { aimedId: string | null } | null } };

test.describe.configure({ timeout: 120_000 });
test.skip(({ isMobile }) => !isMobile, "só no projeto mobile (ponteiro grosso)");

async function openAt(page: Page, place: string, extra: Partial<ReturnType<typeof initialSave>> = {}, url = "/?jogo=1&debug=1&camada=cinza") {
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  const save = { ...initialSave(0), place, ...extra };
  await page.addInitScript((json) => {
    localStorage.setItem("lainciano:som:v1", "off");
    localStorage.setItem("lainciano:jogo:save:v1", json);
  }, JSON.stringify(save));
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.renderer.frames ?? 0), { timeout: 30_000 }).toBeGreaterThan(3);
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.place), { timeout: 10_000 }).toBe(place);
}

async function aimAndTap(page: Page, id: string) {
  await page.evaluate((i) => (window as unknown as CriptaWindow).__cripta?.aimAt(i), id);
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.interact?.aimedId), { timeout: 40_000 }).toBe(id);
  const box = await page.locator("[data-game-stage]").boundingBox();
  if (!box) throw new Error("sem palco");
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

test("tocar no caderno abre o exame sem glifos de tecla; o botão guarda", async ({ page }) => {
  await openAt(page, "mesa");
  await aimAndTap(page, "caderno");
  const card = page.locator("[data-game-examine]");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card.locator("kbd")).toHaveCount(0);
  await card.getByRole("button", { name: "guardar" }).tap();
  await expect(card).toHaveCount(0);
});

test("tocar na porta (de segurar, depois da 3ª pista) mostra a dica por toque, sem 'E'", async ({ page }) => {
  await openAt(page, "porta", { puzzles: { cinza: { hints: 3 } } });
  await aimAndTap(page, "porta");
  const line = page.locator("[data-game-line]");
  await expect(line).toContainText("mantenha o dedo para forçar a porta", { timeout: 20_000 });
  await expect(line).not.toContainText("segure E");
});

test("no toque: \"mira maior\" fica à vista, e chegar pela lista de lugares anuncia o alvo", async ({ page }) => {
  await openAt(page, "entrada", { settings: { ...initialSave(0).settings, bigReticle: true } });
  await expect(page.locator("[data-game-reticle]")).toBeVisible();
  await expect(page.locator("[data-game-reticle]")).toHaveAttribute("data-big", "");
  await page.getByRole("button", { name: "lugares" }).tap();
  const region = page.locator("[data-game-announce]");
  await expect(region).toContainText("aberto: lugares", { timeout: 20_000 });
  await page.locator("[data-game-places] button", { hasText: /porta/i }).tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.place), { timeout: 60_000 }).toBe("porta");
  await expect(region).toContainText(/alvo: .+ · toque/, { timeout: 30_000 });
});

test("sem \"mira maior\", o toque não mostra mira", async ({ page }) => {
  await openAt(page, "mesa");
  await expect(page.locator("[data-game-reticle]")).toBeHidden();
});

test("o último ponteiro manda (V0.3.6a): o mouse tira os botões do toque e põe a tecla; o dedo os devolve", async ({ page }) => {
  await openAt(page, "mesa");
  const tools = page.locator("[data-game-touch-tools]");
  await expect(tools).toBeVisible();
  const box = await page.locator("[data-game-stage]").boundingBox();
  if (!box) throw new Error("sem palco");
  await page.mouse.click(box.x + box.width / 2, box.y + 80, { button: "right" });
  await expect(tools).toHaveCount(0, { timeout: 20_000 });
  await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.aimAt("bilhete"));
  await expect(page.locator("[data-game-prompt] kbd")).toHaveText("E", { timeout: 40_000 });
  await page.touchscreen.tap(box.x + box.width / 2, box.y + 80);
  await expect(tools).toBeVisible({ timeout: 20_000 });
});

test("\"tocar duas vezes\" no toque: um toque na porta enche o anel sozinho até forçar", async ({ page }) => {
  await openAt(page, "porta", { puzzles: { cinza: { hints: 3 } }, settings: { ...initialSave(0).settings, holdMode: "toggle" } });
  await aimAndTap(page, "porta");
  await expect(page.locator("[data-game-line]")).toContainText("A fechadura estala e cede", { timeout: 60_000 });
});

test("pegar o rádio: o aviso no alto traz só o nome e some sozinho (V0.3.6b)", async ({ page }) => {
  // o aviso dura 2,4 s: um observador anota o que apareceu e quando saiu, sem depender do ritmo da sonda
  await page.addInitScript(() => {
    const log: { text: string; at: number; gone?: number }[] = [];
    (window as unknown as { __pickups: typeof log }).__pickups = log;
    new MutationObserver(() => {
      const el = document.querySelector("[data-game-pickup]");
      const last = log.at(-1);
      if (el && (!last || last.gone)) log.push({ text: el.textContent ?? "", at: performance.now() });
      else if (!el && last && !last.gone) last.gone = performance.now();
    }).observe(document, { childList: true, subtree: true });
  });
  await openAt(page, "sofa", {}, "/?jogo=1&debug=1");
  await aimAndTap(page, "radio");
  const pickups = () => page.evaluate(() => (window as unknown as { __pickups: { text: string; at: number; gone?: number }[] }).__pickups);
  await expect.poll(async () => (await pickups())[0]?.gone ?? 0, { timeout: 60_000 }).toBeGreaterThan(0);
  const [first] = await pickups();
  expect(first.text).toBe("rádio");
  expect(first.gone! - first.at).toBeGreaterThanOrEqual(2300);
});
