import { expect, test, type Page } from "@playwright/test";
import { lightGame } from "./helpers/light";

// T5g: o Episódio 1 de ponta a ponta, de um save novo ao cartão final. O prólogo corre no tempo dele (04:43 → apagão →
// ônibus); no ônibus a cordinha é puxada depois da ponte; no hotel, o caminho do relógio e da mestra vai pelas ações de
// debug (`__cripta.gameAct`: o mesmo redutor que as mãos usam, já provado gesto a gesto em game-hotel.spec.ts); a porta
// norte é aberta com o E de verdade e o cartão do fim aparece. Quadro leve (helpers/light.ts).

type CriptaWindow = Window & {
  __cripta?: {
    place: string | null;
    game: { prologue: string; north: boolean; ended: boolean; trust: number } | null;
    aimAt(id: string): boolean;
    gameAct(a: unknown): void;
    save: { flags: Record<string, boolean> };
  };
  __lines?: string[];
};

test.describe.configure({ timeout: 480_000 });
test.skip(({ isMobile }) => isMobile, "teclado: desktop");

const c = (page: Page) => page.evaluate(() => {
  const w = (window as unknown as CriptaWindow).__cripta;
  return w ? { place: w.place, game: w.game, flags: w.save.flags } : null;
});
const lines = (page: Page) => page.evaluate(() => ((window as unknown as CriptaWindow).__lines ?? []).join(" | "));

test("Episódio 1 inteiro: prólogo 04:43, apagão, ônibus, varanda, relógio, chuva, mestra, porta norte e o cartão do fim", async ({ page }, testInfo) => {
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    localStorage.setItem("lainciano:som:v1", "off");
    const seen: string[] = [];
    (window as unknown as CriptaWindow).__lines = seen;
    new MutationObserver(() => {
      const t = document.querySelector("[data-game-line]")?.textContent;
      if (t && seen.at(-1) !== t) seen.push(t);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  // save novo (sem o prólogo visto), no quadro leve
  await lightGame(page, testInfo, { place: null, flags: {} });
  // dtmax: o quadro do SwiftShader custa 0,3 s+ e o passo é limitado a 0,05 s; sem isto a linha do tempo do prólogo (46 s + ônibus) leva ~10 min
  await page.goto("/?jogo=1&debug=1&dtmax=0.4");
  await page.waitForLoadState("networkidle");

  // 1. o prólogo: a voz do Vigia na secretária, o apagão, o título e o ônibus
  await expect.poll(async () => (await c(page))?.game?.prologue, { timeout: 90_000 }).toBe("prologo");
  await expect.poll(() => lines(page), { timeout: 90_000 }).toContain("Se você está ouvindo isso");
  await expect.poll(() => lines(page), { timeout: 150_000 }).toContain("Grande Hotel das Águas");
  await expect.poll(async () => (await c(page))?.place, { timeout: 90_000 }).toBe("onibus-banco");

  // 2. o ônibus: depois da ponte, a cordinha (segurada) e a fala do motorista; a chegada à varanda
  await expect.poll(() => lines(page), { timeout: 150_000 }).toContain("ponte");
  expect(await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.aimAt("cordinha") ?? false)).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText("puxar a cordinha", { timeout: 40_000 });
  await page.keyboard.down("KeyE");
  await expect.poll(() => lines(page), { timeout: 60_000 }).toContain("Fechou em 2005.");
  await page.keyboard.up("KeyE");
  await expect.poll(async () => (await c(page))?.place, { timeout: 60_000 }).toBe("varanda");
  expect((await c(page))?.flags["ep1:inicio"]).toBe(true);

  // 3. o hotel: relógio, chuva, a confiança do Vigia e a mestra (o redutor das mãos)
  await page.evaluate(() => {
    const w = (window as unknown as CriptaWindow).__cripta!;
    for (const a of [1, 2, 3].flatMap((i) => Array.from({ length: 4 }, () => ({ type: "wheel", index: i, dir: 1 })))) w.gameAct(a);
    for (const type of ["open-drawer", "take-clock-key", "open-hatch", "take-key12", "rain", "fill-mug", "pour-bowl"]) w.gameAct({ type });
    for (const event of ["drank", "near", "trust"]) w.gameAct({ type: "dog", event });
    w.gameAct({ type: "take-master" });
  });
  await expect.poll(async () => (await c(page))?.game?.trust, { timeout: 20_000 }).toBe(3);

  // 4. a porta norte com o E de verdade: abre, escurece, o cartão do fim
  await page.keyboard.press("KeyL");
  await page.locator("[data-game-places]").getByRole("button", { name: "a porta norte" }).click();
  await expect.poll(async () => (await c(page))?.place, { timeout: 90_000 }).toBe("porta-norte");
  expect(await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.aimAt("porta-norte") ?? false)).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText("tentar a porta", { timeout: 40_000 });
  await page.keyboard.press("KeyE");
  await expect.poll(async () => (await c(page))?.game?.ended, { timeout: 30_000 }).toBe(true);
  const reader = page.locator("[data-game-reader]");
  await expect(reader).toBeVisible({ timeout: 60_000 });
  await expect(reader).toContainText("fim do episódio 1");
  await expect(reader).toContainText(/noite 1 · 04:\d\d/);
});
