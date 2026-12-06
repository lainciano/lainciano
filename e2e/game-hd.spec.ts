import { expect, test, type Page } from "@playwright/test";
import { lightGame } from "./helpers/light";

/**
 * T0 · prova de alta fidelidade na sala cinza (`?hd=1`), no nível baixo (SwiftShader). Prova o caminho, não a aparência:
 * a cadeia de quadro roda, a luz assada é aplicada (nada preto, nada estourado), luz vencida avisa sem derrubar o jogo e
 * abrir/fechar não vaza. A aparência é do portão do dono.
 */

type Mem = { geometries: number; textures: number };
type CriptaWindow = Window & {
  __cripta?: {
    errors: { count: number; last: string | null };
    renderer: { frames: number; programs: number; memory: Mem; frame: { calls: number }; hd: { level: string; target: { width: number; height: number } } | null };
  };
};

const URL = "/?debug=1&camada=cinza&hd=1&nivel=baixo";
const cripta = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta ?? null);
const shell = (page: Page) => page.locator("[data-game-shell]");

test.describe.configure({ timeout: 600_000 });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "prova do caminho de render: só no desktop");
  await lightGame(page, testInfo);
  // a API do ranking fica fora do teste (o limitador em memória responde 429 em rodadas seguidas)
  await page.route("**/api/run", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
    localStorage.setItem("lainciano:jogo:v1", "on");
  });
});

async function live(page: Page) {
  await expect(page.locator("[data-game-stage] canvas")).toHaveCount(1, { timeout: 120_000 });
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 180_000 });
  await expect.poll(async () => (await cripta(page))?.renderer.frames ?? 0, { timeout: 120_000 }).toBeGreaterThan(5);
}

/** Luminância média (0–255) de um quadrado no centro da tela. */
async function centerLuma(page: Page): Promise<number> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    if (!g) throw new Error("sem 2D");
    g.drawImage(img, 0, 0);
    const s = 40;
    const d = g.getImageData(Math.round(img.width / 2 - s / 2), Math.round(img.height / 2 - s / 2), s, s).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return sum / (d.length / 4);
  }, png);
}

test("abre no nível baixo com a luz assada: quadros, nada preto nem estourado, sem erro", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(`${URL}&jogo=1`);
  await live(page);
  const c = await cripta(page);
  expect(c?.renderer.hd?.level).toBe("baixo");
  expect(c?.errors.count).toBe(0);
  expect(c?.renderer.frame.calls, "teto de chamadas olhando a sala do lugar inicial").toBeLessThanOrEqual(150);
  const luma = await centerLuma(page);
  expect(luma, "centro da tela não é preto").toBeGreaterThan(12);
  expect(luma, "centro da tela não é estourado").toBeLessThan(250);
  expect(errors).toEqual([]);
});

test("luz vencida (&luz=velha) avisa no console e o jogo segue com luz plana", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(`${URL}&jogo=1&luz=velha`);
  await live(page);
  expect(errors.some((e) => e.includes("luz assada"))).toBe(true);
  expect(await centerLuma(page)).toBeGreaterThan(6);
});

test("@slow 20 ciclos abrir/fechar na alta fidelidade: memória do renderer igual", async ({ page }) => {
  test.setTimeout(2_400_000);
  await page.goto(URL);
  await page.waitForLoadState("networkidle");
  const seen: Mem[] = [];
  for (let cycle = 1; cycle <= 20; cycle++) {
    await page.locator("body").press("/");
    const input = page.locator(".console-overlay input");
    await expect(input).toBeVisible();
    await input.fill("jogo");
    await input.press("Enter");
    await expect(shell(page)).toBeVisible();
    await live(page);
    let last = (await cripta(page))!.renderer.memory;
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(400);
      const now = (await cripta(page))!.renderer.memory;
      if (now.geometries === last.geometries && now.textures === last.textures) break;
      last = now;
    }
    seen.push({ ...last });
    await shell(page).getByRole("button", { name: "Sair do jogo" }).click();
    await expect(shell(page)).toHaveCount(0);
  }
  expect(new Set(seen.map((m) => m.textures)).size, "texturas iguais em todos os ciclos").toBe(1);
  const avg = (xs: Mem[]) => xs.reduce((n, m) => n + m.geometries, 0) / xs.length;
  expect(avg(seen.slice(-5)), "geometrias não crescem").toBeLessThanOrEqual(avg(seen.slice(1, 6)) + 1);
});
