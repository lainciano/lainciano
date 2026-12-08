import { expect, test, type Page } from "@playwright/test";

// A entrada do site (spec 2026-12-07-entrada-tela-design): o computador da portaria no lugar do Limiar.
// O Playwright marca navigator.webdriver, então a entrada só abre forçada com ?entrada=1; `calmo` corta o mergulho
// e o recuo para o fade curto (o caminho do movimento reduzido), o que mantém o teste rápido no SwiftShader.

const GAME_KEY = "lainciano:jogo:v1";

// O 3D (e a portaria do jogo no Worker) custa caro no SwiftShader: um quadro passa de 100 ms.
test.setTimeout(90_000);

test.beforeEach(async ({ page }) => {
  // O site abre uma run em /api/run a cada visita nova; aqui isso só gastaria o limitador do servidor compartilhado.
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
});

const dialog = (page: Page) => page.locator("dialog#entrada");

// Escolhe pelo teclado (foco + Enter), um caminho real do visitante. O clique do mouse nos botões reais depende do
// artefato: entre o 3D entrar e os botões irem para cima dos itens do CriptaOS, eles não recebem ponteiro (~1 s numa
// máquina comum, mais de 10 s no SwiftShader).
async function choose(page: Page, name: RegExp) {
  const button = dialog(page).getByRole("button", { name });
  await button.focus();
  await page.keyboard.press("Enter");
}

// A abertura (o tubo que se abre sobre a Home ou o jogo) dura ~1,3 s: guarda quais tipos apareceram.
async function watchOpening(page: Page) {
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { __abertura: string[] }).__abertura = []);
    new MutationObserver(() => {
      const kind = document.documentElement.dataset.abertura;
      if (kind && !seen.includes(kind)) seen.push(kind);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-abertura"] });
  });
}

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

test("a imagem leve já vem no HTML com os dois botões, e ver o site abre a Home pela abertura", async ({ page }) => {
  await page.goto("/?entrada=1&calmo");
  await expect(dialog(page)).toHaveAttribute("open", "");
  await expect(page.locator("html")).toHaveAttribute("data-entrada", "open");
  const site = dialog(page).getByRole("button", { name: /ver o site/i });
  await expect(site).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: /jogar pernoite/i })).toBeVisible();
  await hydrated(page);
  await watchOpening(page);
  await choose(page, /ver o site/i);
  await expect(dialog(page)).not.toHaveAttribute("open", "", { timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { __abertura: string[] }).__abertura)).toContain("site");
  await expect(page.locator("html")).not.toHaveAttribute("data-abertura", /./, { timeout: 5_000 });
  await expect(page.locator("html")).not.toHaveAttribute("data-entrada", "open");
  await expect(page.locator("main")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("lainciano:entrada:v1"))).toBe("1");
});

test("jogar sem a chave do beta mostra a logo, em breve, e volta ao menu", async ({ page }) => {
  await page.goto("/?entrada=1&calmo");
  await hydrated(page);
  await choose(page, /jogar pernoite/i);
  const logo = dialog(page).locator('[data-e="jogo"]');
  await expect(logo).toBeVisible({ timeout: 30_000 });
  await expect(logo.getByText("Pernoite")).toBeVisible();
  await expect(logo.getByText("em breve")).toBeVisible();
  await logo.getByRole("button", { name: /voltar ao menu/i }).focus();
  await page.keyboard.press("Enter");
  await expect(logo).toBeHidden({ timeout: 15_000 });
  await expect(dialog(page)).toHaveAttribute("open", "");
  await expect(page.locator("[data-game-shell]")).toHaveCount(0);
});

test("jogar com a chave do beta: a logo cobre o carregamento, o jogo abre pela abertura e sem a porta em dobro", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "on"), GAME_KEY);
  await page.goto("/?entrada=1&calmo");
  await hydrated(page);
  // a logo segura até a sala do jogo estar na tela (ou 15 s) e some: aqui conta que ela apareceu (no SwiftShader o expect chega tarde)
  await page.evaluate(() => {
    const logo = document.querySelector('[data-e="jogo"]')!;
    new MutationObserver(() => {
      if (!(logo as HTMLElement).hidden) (window as unknown as { __logo: boolean }).__logo = true;
    }).observe(logo, { attributes: true });
  });
  await watchOpening(page);
  await choose(page, /jogar pernoite/i);
  // o jogo carrega por baixo da logo, com a entrada ainda aberta
  await expect(page.locator("[data-game-shell]")).toHaveCount(1, { timeout: 45_000 });
  expect(await page.evaluate(() => (window as unknown as { __logo?: boolean }).__logo)).toBe(true);
  await expect(dialog(page)).not.toHaveAttribute("open", "", { timeout: 40_000 });
  expect(await page.evaluate(() => (window as unknown as { __abertura: string[] }).__abertura)).toContain("jogo");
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

test("o botão tela cheia e a tecla F pedem a tela cheia do documento inteiro", async ({ page }) => {
  // O Chromium headless não entra em tela cheia de verdade: aqui se confere o pedido (no navegador real, a troca de
  // rótulo vem do evento fullscreenchange).
  await page.addInitScript(() => {
    const calls: string[] = ((window as unknown as { __fs: string[] }).__fs = []);
    Element.prototype.requestFullscreen = function () {
      calls.push(this === document.documentElement ? "html" : this.tagName);
      return Promise.resolve();
    };
    Object.defineProperty(document, "fullscreenEnabled", { get: () => true });
  });
  await page.goto("/?entrada=1&calmo");
  await hydrated(page);
  const full = dialog(page).getByRole("button", { name: /tela cheia/i });
  await expect(full).toBeVisible();
  await expect(full).toHaveAttribute("aria-pressed", "false");
  // primeiro clique da página: é nele que o artefato troca o rótulo do "som" (o "tela cheia" não pode sair do lugar)
  await full.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fs: string[] }).__fs), { timeout: 15_000 }).toEqual(["html"]);
  await full.focus();
  await page.keyboard.press("f");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fs: string[] }).__fs), { timeout: 15_000 }).toEqual(["html", "html"]);
});
