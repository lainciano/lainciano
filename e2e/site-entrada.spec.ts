import { expect, test, type Page } from "@playwright/test";

// A entrada do site (spec 2026-12-07-entrada-tela-design): o computador da portaria no lugar do Limiar.
// O Playwright marca navigator.webdriver, então a entrada só abre forçada com ?entrada=1; `calmo` corta o mergulho
// e o recuo para o fade curto (o caminho do movimento reduzido), o que mantém o teste rápido no SwiftShader.

const GAME_KEY = "lainciano:jogo:v1";

test.beforeEach(async ({ page }) => {
  // O site abre uma run em /api/run a cada visita nova; aqui isso só gastaria o limitador do servidor compartilhado.
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
});

const dialog = (page: Page) => page.locator("dialog#entrada");

async function hydrated(page: Page) {
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return !!main && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
}

test("sem ?entrada=1 (robô/webdriver) a Home abre direto, sem a entrada", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main")).toBeVisible();
  await expect(dialog(page)).not.toHaveAttribute("open", "");
});

test("fora da raiz a entrada não abre, nem forçada", async ({ page }) => {
  await page.goto("/work?entrada=1");
  await expect(page.locator("main")).toBeVisible();
  await expect(dialog(page)).not.toHaveAttribute("open", "");
});

test("a imagem leve já vem no HTML com os dois botões, e ver o site cai na Home", async ({ page }) => {
  await page.goto("/?entrada=1&calmo");
  await expect(dialog(page)).toHaveAttribute("open", "");
  await expect(page.locator("html")).toHaveAttribute("data-entrada", "open");
  const site = dialog(page).getByRole("button", { name: /ver o site/i });
  await expect(site).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: /jogar pernoite/i })).toBeVisible();
  await hydrated(page);
  await site.click();
  await expect(dialog(page)).not.toHaveAttribute("open", "", { timeout: 15_000 });
  await expect(page.locator("html")).not.toHaveAttribute("data-entrada", "open");
  await expect(page.locator("main")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("lainciano:entrada:v1"))).toBe("1");
});

test("jogar sem a chave do beta mostra a logo, em breve, e volta ao menu", async ({ page }) => {
  await page.goto("/?entrada=1&calmo");
  await hydrated(page);
  await dialog(page).getByRole("button", { name: /jogar pernoite/i }).click();
  const logo = dialog(page).locator('[data-e="jogo"]');
  await expect(logo).toBeVisible({ timeout: 15_000 });
  await expect(logo.getByText("Pernoite")).toBeVisible();
  await expect(logo.getByText("em breve")).toBeVisible();
  await logo.getByRole("button", { name: /voltar ao menu/i }).click();
  await expect(logo).toBeHidden();
  await expect(dialog(page)).toHaveAttribute("open", "");
  await expect(page.locator("[data-game-shell]")).toHaveCount(0);
});

test("jogar com a chave do beta: a logo cobre a entrada e o jogo abre sem a porta em dobro", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "on"), GAME_KEY);
  await page.goto("/?entrada=1&calmo");
  await hydrated(page);
  await dialog(page).getByRole("button", { name: /jogar pernoite/i }).click();
  await expect(dialog(page).locator('[data-e="jogo"]').getByText("Pernoite")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-game-shell]")).toHaveCount(1, { timeout: 20_000 });
  await expect(dialog(page)).not.toHaveAttribute("open", "");
  await expect(page.locator("[data-game-door]")).toHaveCount(0);
});

test("Esc no menu deixa ver o site; o comando entrada reabre", async ({ page }) => {
  await page.goto("/?entrada=1&calmo");
  await hydrated(page);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).not.toHaveAttribute("open", "");
  await page.keyboard.press("/");
  const input = page.getByRole("textbox").last();
  await input.fill("entrada");
  await input.press("Enter");
  await expect(dialog(page)).toHaveAttribute("open", "", { timeout: 5_000 });
});

test("o botão tela cheia liga e desliga a tela cheia (e a tecla F também)", async ({ page }) => {
  await page.goto("/?entrada=1&calmo");
  await hydrated(page);
  const full = dialog(page).getByRole("button", { name: /tela cheia/i });
  await expect(full).toBeVisible();
  await full.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(full).toHaveText(/sair da tela cheia/i);
  await page.keyboard.press("f");
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(false);
  await expect(full).toHaveAttribute("aria-pressed", "false");
});
