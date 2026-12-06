import { expect, test, type Page } from "@playwright/test";
import { lightGame } from "./helpers/light";

// T5b: o Episódio 1 jogado no hotel com o teclado de verdade (mira por `aimAt`, ações por E e pelo painel de foco do
// cadeado). O estado vem de `__cripta.game` (o redutor do episódio). Quadro leve (helpers/light.ts).

type Ep1 = { seen: string[]; digits: number[]; drawer: boolean; clockKey: boolean; hatch: boolean; key12: boolean; clock: boolean; rain: boolean; tape: number };
type CriptaWindow = Window & {
  __cripta?: {
    place: string | null;
    game: Ep1 | null;
    aimAt(id: string): boolean;
    renderer: { frames: number };
    save: { items: string[] };
    interact: { mode: string } | null;
    focus: { open: boolean; focused: string | null } | null;
  };
};

test.describe.configure({ timeout: 240_000 });
test.skip(({ isMobile }) => isMobile, "teclado: desktop");

test.beforeEach(async ({ page }) => {
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
});

const cripta = (page: Page) => page.evaluate(() => {
  const c = (window as unknown as CriptaWindow).__cripta;
  return c ? { frames: c.renderer.frames, place: c.place, items: c.save.items, focus: c.focus } : null;
});
const game = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.game ?? null);

async function openAt(page: Page, place: string) {
  await page.goto("/?jogo=1&debug=1");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => cripta(page).then((c) => c?.frames ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 20_000 }).toBe(place);
}

/** Vira para o objeto, espera o aviso com o verbo e aperta E. */
async function use(page: Page, id: string, verb: string) {
  expect(await page.evaluate((i) => (window as unknown as CriptaWindow).__cripta?.aimAt(i) ?? false, id)).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText(verb, { timeout: 40_000 });
  await page.keyboard.press("KeyE");
}

const reader = (page: Page) => page.locator("[data-game-reader]");
async function readAndClose(page: Page, text: string) {
  await expect(reader(page)).toBeVisible({ timeout: 30_000 });
  await expect(reader(page)).toContainText(text);
  await page.keyboard.press("KeyE");
  await expect(reader(page)).toHaveCount(0, { timeout: 20_000 });
}
const focusOpen = (page: Page) => cripta(page).then((c) => c?.focus?.open ?? false);
/**
 * Leitura em close (06/12): o E leva a câmera até a página (painel de foco); o R abre o leitor limpo; fechar o leitor
 * volta à página; ⌫ volta a andar.
 */
async function readClose(page: Page, text: string) {
  await expect.poll(() => focusOpen(page), { timeout: 30_000 }).toBe(true);
  await expect(reader(page)).toHaveCount(0);
  await page.keyboard.press("KeyR");
  await readAndClose(page, text);
  expect(await focusOpen(page)).toBe(true);
  await page.keyboard.press("Backspace");
  await expect.poll(() => focusOpen(page), { timeout: 20_000 }).toBe(false);
}

test("balcão: a tela mostra a reserva 0451, o livro de rondas termina em 04:44 e a secretária toca a 1ª mensagem", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "balcao" });
  await openAt(page, "balcao");
  await use(page, "monitor", "ler a tela");
  await readAndClose(page, "hóspede: 0451");
  await use(page, "rondas", "ler o livro de rondas");
  await readClose(page, "04:44.");
  await use(page, "secretaria", "ouvir");
  await expect(page.locator("[data-game-line]")).toContainText("Grande Hotel das Águas", { timeout: 30_000 });
  const g = await game(page);
  expect(g?.seen).toEqual(expect.arrayContaining(["reserva", "rondas"]));
  expect(g?.tape).toBe(1);
});

test("o relógio: portinhola trancada; 0444 no cadeado (painel de foco pelo teclado) abre a gaveta; a chave 12 sai do pêndulo e o relógio anda; a chuva vem", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "atras-balcao" });
  await openAt(page, "atras-balcao");
  // o cadeado: foco na 1ª roda; direita e 4× cima nas rodas 2–4; E puxa a argola
  await use(page, "cadeado", "girar as rodas");
  await expect.poll(() => cripta(page).then((c) => c?.focus?.open ?? false), { timeout: 30_000 }).toBe(true);
  for (let wheel = 1; wheel < 4; wheel++) {
    await page.keyboard.press("ArrowRight");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowUp");
  }
  await expect.poll(async () => (await game(page))?.digits, { timeout: 60_000 }).toEqual([0, 4, 4, 4]);
  // E puxa a argola de qualquer roda (cima/baixo numa roda a giram)
  await page.keyboard.press("KeyE");
  await expect.poll(async () => (await game(page))?.drawer, { timeout: 30_000 }).toBe(true);
  await expect.poll(() => cripta(page).then((c) => c?.focus?.open ?? false), { timeout: 30_000 }).toBe(false);
  await use(page, "gaveta", "pegar a chave");
  await expect.poll(async () => (await game(page))?.clockKey, { timeout: 30_000 }).toBe(true);
  expect((await cripta(page))?.items).toContain("chave-relogio");
  await use(page, "gaveta", "ler o bilhete");
  await readClose(page, "Era a hora de ir.");

  // o relógio fica do outro lado da sala: a lista de lugares leva até ele
  await page.evaluate(() => (window as unknown as { __cripta: { gameAct(a: unknown): void } }).__cripta.gameAct({ type: "look", fact: "relogio" }));
  await page.keyboard.press("KeyL");
  await page.locator("[data-game-places]").getByRole("button", { name: "o relógio alto" }).click();
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 60_000 }).toBe("relogio");
  await use(page, "relogio", "abrir a portinhola");
  await expect.poll(async () => (await game(page))?.hatch, { timeout: 30_000 }).toBe(true);
  await use(page, "relogio", "pegar a chave do pêndulo");
  await expect.poll(async () => (await game(page))?.clock, { timeout: 30_000 }).toBe(true);
  expect((await cripta(page))?.items).toContain("chave-12");
  // o pêndulo balança (o relógio anda) e, alguns segundos depois, chove
  const z0 = await page.evaluate(() => (window as unknown as { __cripta: { rotationZ(n: string): number | null } }).__cripta.rotationZ("pendulo"));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __cripta: { rotationZ(n: string): number | null } }).__cripta.rotationZ("pendulo")), { timeout: 30_000 }).not.toBe(z0);
  await expect.poll(async () => (await game(page))?.rain, { timeout: 90_000 }).toBe(true);
});

test("porta norte: sem chave, trancada; com a chave 12, entra e não gira", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "porta-norte" });
  await openAt(page, "porta-norte");
  await use(page, "porta-norte", "tentar a porta");
  await expect(page.locator("[data-game-line]")).toContainText("Trancada.", { timeout: 30_000 });
  // atalho: a chave 12 já na mão pelo redutor (o caminho até ela é o teste de cima)
  await page.evaluate(() => {
    const c = (window as unknown as { __cripta: { gameAct(a: unknown): void } }).__cripta;
    for (const a of [1, 2, 3].flatMap((i) => Array.from({ length: 4 }, () => ({ type: "wheel", index: i, dir: 1 })))) c.gameAct(a);
    for (const type of ["open-drawer", "take-clock-key", "open-hatch", "take-key12"]) c.gameAct({ type });
  });
  await expect.poll(async () => (await game(page))?.key12, { timeout: 20_000 }).toBe(true);
  await page.waitForTimeout(3500);
  await use(page, "porta-norte", "tentar a porta");
  await expect.poll(async () => (await game(page))?.seen, { timeout: 30_000 }).toContain("chave12-nao-gira");
});

test("o Vigia: com a tigela cheia e a pessoa no balcão, ele vai beber sozinho, a confiança sobe e ele espera na soleira", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "balcao" });
  await openAt(page, "balcao");
  const dog = () => page.evaluate(() => (window as unknown as { __cripta: { game: { trust: number; dog: { at: string; goal: string } | null } } }).__cripta.game);
  await expect.poll(async () => (await dog())?.dog?.at, { timeout: 30_000 }).toBe("varanda-degraus");
  // atalho: a caneca cheia no filtro e despejada na tigela (o caminho com as mãos é o mesmo redutor)
  await page.evaluate(() => {
    const c = (window as unknown as { __cripta: { gameAct(a: unknown): void } }).__cripta;
    c.gameAct({ type: "fill-mug" });
    c.gameAct({ type: "pour-bowl" });
  });
  await expect.poll(async () => (await dog())?.trust, { timeout: 150_000 }).toBeGreaterThanOrEqual(1);
  // depois de beber ele espera na soleira, ou já vem visitar quem está parada no balcão (confiança 1 → 2)
  await expect.poll(async () => (await dog())?.dog?.goal, { timeout: 30_000 }).toMatch(/^(entrada|balcao)$/);
});

test("prólogo, horas antes: no ônibus a carta abre; depois da ponte a cordinha desce certo; o motorista fala e a pessoa chega à varanda", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "varanda", flags: {} });
  // todas as falas que passam pela tela (a fila troca uma pela outra rápido demais para a sonda)
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __lines: string[] }).__lines = seen;
    new MutationObserver(() => {
      const t = document.querySelector("[data-game-line]")?.textContent;
      if (t && seen.at(-1) !== t) seen.push(t);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const lines = () => page.evaluate(() => (window as unknown as { __lines: string[] }).__lines.join(" | "));
  await page.goto("/?jogo=1&debug=1&prologo=onibus");
  await page.waitForLoadState("networkidle");
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 90_000 }).toBe("onibus-banco");
  await use(page, "carta", "ler a carta");
  await readClose(page, "chegada: esta noite");
  await expect.poll(lines, { timeout: 120_000 }).toContain("ponte");
  // a cordinha é de segurar: mira, espera o aviso e segura E até o motorista falar
  expect(await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.aimAt("cordinha") ?? false)).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText("puxar a cordinha", { timeout: 40_000 });
  await page.keyboard.down("KeyE");
  await expect.poll(lines, { timeout: 60_000 }).toContain("Fechou em 2005.");
  await page.keyboard.up("KeyE");
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 60_000 }).toBe("varanda");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __cripta: { save: { flags: Record<string, boolean> } } }).__cripta.save.flags["ep1:inicio"]), { timeout: 20_000 }).toBe(true);
});

test("fecho: com a mestra a porta norte abre, a tela escurece e vem o cartão do fim com a noite e a hora", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "porta-norte" });
  await openAt(page, "porta-norte");
  await page.evaluate(() => {
    const c = (window as unknown as { __cripta: { gameAct(a: unknown): void } }).__cripta;
    for (const a of [1, 2, 3].flatMap((i) => Array.from({ length: 4 }, () => ({ type: "wheel", index: i, dir: 1 })))) c.gameAct(a);
    for (const type of ["open-drawer", "take-clock-key", "open-hatch", "take-key12", "rain", "fill-mug", "pour-bowl"]) c.gameAct({ type });
    for (const event of ["drank", "near", "trust"]) c.gameAct({ type: "dog", event });
    c.gameAct({ type: "take-master" });
  });
  await use(page, "porta-norte", "tentar a porta");
  await expect(reader(page)).toBeVisible({ timeout: 60_000 });
  await expect(reader(page)).toContainText("Fim do Episódio 1");
  await expect(reader(page)).toContainText(/noite 1 · 04:4\d/);
});

test("livro de hóspedes: escrever o nome e assinar; a tela de reservas passa a ter o nome; sentar ao computador abre o menu", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "balcao" });
  await openAt(page, "balcao");
  await use(page, "livro", "escrever no livro de hóspedes");
  // de perto: a página pintada; o E abre a versão limpa com o campo do nome
  await expect.poll(() => focusOpen(page), { timeout: 30_000 }).toBe(true);
  await page.keyboard.press("KeyE");
  await expect(reader(page)).toBeVisible({ timeout: 30_000 });
  const name = reader(page).locator("[data-guestbook-name]");
  await name.fill("Lain");
  // o adaptador do jogo ignora as teclas num campo de texto: nada anda nem fecha enquanto se escreve
  await name.press("KeyE");
  await expect(reader(page)).toBeVisible();
  await name.fill("Lain");
  await reader(page).locator("[data-guestbook-sign]").click();
  await expect.poll(async () => ((await game(page)) as unknown as { name: string | null })?.name, { timeout: 20_000 }).toBe("Lain");
  await page.locator("[data-reader-close]").click();
  await expect(reader(page)).toHaveCount(0, { timeout: 20_000 });
  await page.keyboard.press("Backspace");
  await expect.poll(() => focusOpen(page), { timeout: 20_000 }).toBe(false);
  await use(page, "monitor", "ler a tela");
  await readAndClose(page, "nome: Lain");
  await use(page, "computador", "sentar ao computador");
  await expect(page.getByRole("dialog", { name: "pausa" })).toBeVisible({ timeout: 30_000 });
});

test("beta: filtro → caneca → tigela pela mira; casaco dá o maço; os fósforos acendem o último cigarro (cena por camadas)", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "copa-filtro" });
  await openAt(page, "copa-filtro");
  // o 1º uso do filtro enche a chaleira; o 2º, a caneca
  await use(page, "filtro", "encher a chaleira");
  await expect.poll(async () => ((await game(page)) as unknown as { coffee: string })?.coffee, { timeout: 30_000 }).toBe("chaleira");
  await use(page, "filtro", "encher a caneca");
  await expect.poll(async () => ((await game(page)) as unknown as { water: boolean })?.water, { timeout: 30_000 }).toBe(true);
  await page.keyboard.press("KeyL");
  await page.locator("[data-game-places]").getByRole("button", { name: "o cabideiro" }).click();
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 90_000 }).toBe("cabideiro");
  await use(page, "casaco", "pegar o maço");
  await expect.poll(async () => ((await game(page)) as unknown as { pack: string })?.pack, { timeout: 30_000 }).toBe("mao");
  await page.keyboard.press("KeyL");
  await page.locator("[data-game-places]").getByRole("button", { name: "a varanda", exact: true }).click();
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 90_000 }).toBe("varanda");
  await use(page, "tigela", "despejar a água");
  await expect.poll(async () => ((await game(page)) as unknown as { bowl: boolean })?.bowl, { timeout: 30_000 }).toBe(true);
});

test("beta: a secretária toca as três mensagens apertando E e a última volta a fita; o quadro de chaves e o relógio se miram", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "balcao" });
  await openAt(page, "balcao");
  for (let i = 1; i <= 3; i++) {
    await use(page, "secretaria", "ouvir");
    await expect.poll(async () => (await game(page))?.tape, { timeout: 30_000 }).toBe(i);
    await page.waitForTimeout(500);
  }
  await use(page, "secretaria", "voltar a fita");
  await expect.poll(async () => (await game(page))?.tape, { timeout: 30_000 }).toBe(0);
  await page.keyboard.press("KeyL");
  await page.locator("[data-game-places]").getByRole("button", { name: "o quadro de chaves" }).click();
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 90_000 }).toBe("quadro-chaves");
  await use(page, "quadro-chaves", "olhar o quadro de chaves");
  await readAndClose(page, "fica com o Vigia");
});

test("beta: o prólogo começa na portaria (não na varanda) e segurar Enter pula para a varanda", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "varanda", flags: {} });
  await page.goto("/?jogo=1&debug=1");
  await page.waitForLoadState("networkidle");
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 90_000 }).toBe("centro");
  await page.keyboard.down("Enter");
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 60_000 }).toBe("varanda");
  await page.keyboard.up("Enter");
  await expect.poll(async () => ((await game(page)) as unknown as { prologue: string })?.prologue, { timeout: 20_000 }).toBe("jogo");
});

type Visual = { guide: { beat: string | null; target: string | null; opacity: number }; book: { name: string; face: boolean } | null; lighter: { armed: boolean; phase: string } };
const visual = (page: Page) => page.evaluate(() => ((window as unknown as { __cripta?: { game: { visual: Visual } | null } }).__cripta?.game?.visual ?? null));
const act = (page: Page, actions: unknown[]) =>
  page.evaluate((list) => {
    const c = (window as unknown as { __cripta: { gameAct(a: unknown): void } }).__cripta;
    for (const a of list) c.gameAct(a);
  }, actions);

test("livro de hóspedes (06/12): o retrato e o nome entram na página da cena na hora; apagar o retrato e assinar de novo o tira", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "balcao" });
  await openAt(page, "balcao");
  await use(page, "livro", "escrever no livro de hóspedes");
  await expect.poll(() => focusOpen(page), { timeout: 30_000 }).toBe(true);
  await page.keyboard.press("KeyR");
  await expect(reader(page)).toBeVisible({ timeout: 30_000 });
  await reader(page).locator("[data-guestbook-name]").fill("Lain");
  const box = (await reader(page).locator("[data-guestbook-face]").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, { steps: 6 });
  await page.mouse.up();
  await reader(page).locator("[data-guestbook-sign]").click();
  await expect.poll(async () => (await visual(page))?.book, { timeout: 20_000 }).toEqual({ name: "Lain", face: true });
  expect(((await game(page)) as unknown as { face: boolean }).face).toBe(true);
  // riscou errado: apaga o retrato e assina de novo (o botão reabre)
  await reader(page).locator("[data-guestbook-erase]").click();
  await expect(reader(page).locator("[data-guestbook-sign]")).toBeEnabled();
  await reader(page).locator("[data-guestbook-sign]").click();
  await expect.poll(async () => (await visual(page))?.book, { timeout: 20_000 }).toEqual({ name: "Lain", face: false });
  expect(((await game(page)) as unknown as { face: boolean }).face).toBe(false);
});

test("o isqueiro (06/12): na copa, no lugar dos fósforos", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "copa-fogareiro" });
  await openAt(page, "copa-fogareiro");
  await use(page, "isqueiro", "pegar o isqueiro");
  await expect.poll(async () => ((await game(page)) as unknown as { lighter: boolean })?.lighter, { timeout: 30_000 }).toBe(true);
  expect((await cripta(page))?.items).toContain("isqueiro");
});

test("o isqueiro (06/12): sentado na cadeira da varanda com o maço, E em compasso acende o último cigarro", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "varanda-cadeira" });
  await openAt(page, "varanda-cadeira");
  // o isqueiro e o maço pelo redutor (os gestos estão provados no teste de cima e no do beta)
  await act(page, [{ type: "take-lighter" }, { type: "take-pack" }]);
  await use(page, "cadeira", "sentar e acender");
  await expect.poll(async () => (await visual(page))?.lighter.armed, { timeout: 30_000 }).toBe(true);
  // três E em compasso (0,5 s), disparados dentro da página: com a máquina carregada o vaivém do Playwright passa de
  // 0,95 s entre teclas e cada riscada sairia fora do ritmo (o que o QTE trata, certo, como faísca)
  const strikes = await page.evaluate(async () => {
    const out: string[] = [];
    await new Promise((r) => setTimeout(r, 400));
    for (let i = 0; i < 3; i++) {
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", key: "e" }));
      window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyE", key: "e" }));
      const v = (window as unknown as { __cripta?: { game: { visual: { lighter: { phase: string; streak: number } } } | null } }).__cripta?.game?.visual.lighter;
      out.push(`${v?.phase}:${v?.streak}@${Math.round(performance.now())}`);
      await new Promise((r) => setTimeout(r, 500));
    }
    return out;
  });
  expect(strikes.at(-1), strikes.join(" ")).toMatch(/^aceso:3@/);
  await expect.poll(async () => ((await game(page)) as unknown as { pack: string })?.pack, { timeout: 30_000 }).toBe("aceso");
});

test("condução (06/12): na varanda o mundo chama o Vigia; chamado, o ponto passa à tela; depois da chave 12 e da chuva, o Vigia vai à tigela", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { place: "varanda" });
  await openAt(page, "varanda");
  await expect.poll(async () => (await visual(page))?.guide.beat, { timeout: 30_000 }).toBe("vigia");
  await act(page, [{ type: "look", fact: "vigia" }]);
  await expect.poll(async () => (await visual(page))?.guide.beat, { timeout: 20_000 }).toBe("reserva");
  await act(page, [
    ...[1, 2, 3].flatMap((i) => Array.from({ length: 4 }, () => ({ type: "wheel", index: i, dir: 1 }))),
    { type: "open-drawer" },
    { type: "take-clock-key" },
    { type: "open-hatch" },
    { type: "take-key12" },
    { type: "rain" },
  ]);
  await expect.poll(async () => (await visual(page))?.guide.beat, { timeout: 20_000 }).toBe("agua");
  await expect.poll(async () => (await visual(page))?.guide.target, { timeout: 20_000 }).not.toBeNull();
  const dog = () => page.evaluate(() => ((window as unknown as { __cripta?: { game: { dog: { goal: string; look: string } | null } | null } }).__cripta?.game?.dog ?? null));
  await expect.poll(async () => (await dog())?.look, { timeout: 20_000 }).toBe("fact");
  await expect.poll(async () => (await dog())?.goal, { timeout: 20_000 }).toBe("varanda");
});
