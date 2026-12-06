import { expect, test, type Locator, type Page } from "@playwright/test";
import { DEFAULT_SETTINGS } from "../src/game/save/schema";
import { BASELINE_FOV, lightGame } from "./helpers/light";
import { bigEnough, fingerDrag, swipeDown } from "./helpers/touch";

// T11: celular de 2005 (desde a B15 o slider; o comportamento é o mesmo do flip). Desktop com teclado e mouse (o toque tem os mesmos botões; o marco mobile roda no fim da
// fase). `window.__cripta.interact.phone` (debug) dá a tela, o item e onde está a tela do aparelho; a pilha vem de
// `mode`/`panels`; o resto é a tela de `[data-game-phone]`/`[data-lcd-*]`. Quadro leve (helpers/light.ts).

type Interact = {
  panels: number;
  mode: string;
  phone: { open: boolean; screen: string | null; index: number; detail: string | null; rect: { x: number; y: number; w: number; h: number } | null };
  reader: { open: boolean; id: string | null; returnTo: string | null };
};
type CriptaWindow = Window & {
  __cripta?: {
    place: string | null;
    interact: Interact | null;
    camera: { fov: number; position: [number, number, number] };
    save: { settings: { fov: number; quality: unknown; subtitles: boolean } };
    renderer: { frames: number; programs: number; memory: { geometries: number; textures: number } };
    handsState: { mode: string; phone: string } | null;
  };
  __lock?: { requests: number; exits: number };
};

test.describe.configure({ timeout: 150_000 });

test.beforeEach(async ({ page }) => {
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
});

const w = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta);
const interact = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.interact ?? null);
const hands = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.handsState ?? null);
const phoneDialog = (page: Page) => page.getByRole("dialog", { name: "celular" });
const lcd = (page: Page) => page.locator("[data-phone-lcd]");
const selected = (page: Page) => page.locator("[data-lcd-body] [data-selected]");
const focusedRow = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-row-id") ?? null);

async function hydrated(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return !!main && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
}

async function openGame(page: Page) {
  await page.goto("/?jogo=1&debug=1&camada=cinza");
  await hydrated(page);
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => (await w(page))?.renderer.frames ?? 0, { timeout: 30_000 }).toBeGreaterThan(3);
}

/** Tab abre; espera a tampa abrir e o LCD aparecer. */
async function openPhone(page: Page) {
  await page.keyboard.press("Tab");
  await expect(phoneDialog(page)).toBeVisible({ timeout: 20_000 });
  await expect(lcd(page)).toBeVisible({ timeout: 30_000 });
}

/**
 * Desce até a linha `id` (pelas setas) e aperta Enter. O LCD responde quando a tecla chega ao fundo (~0,1–0,2 s):
 * cada seta espera o item marcado mudar antes da próxima.
 */
async function choose(page: Page, id: string) {
  await mark(page, id);
  await page.keyboard.press("Enter");
}

/** Desce pelas setas até a linha `id` ficar marcada. */
async function mark(page: Page, id: string) {
  for (let i = 0; i < 20; i++) {
    const now = await selected(page).getAttribute("data-row-id");
    if (now === id) break;
    await page.keyboard.press("ArrowDown");
    await expect(selected(page)).not.toHaveAttribute("data-row-id", now ?? "", { timeout: 10_000 });
  }
  await expect(selected(page)).toHaveAttribute("data-row-id", id);
}

/** Simula o travamento do ponteiro (conta pedidos e solturas) antes da página carregar. */
async function fakePointerLock(page: Page) {
  await page.addInitScript(() => {
    const win = window as unknown as CriptaWindow;
    win.__lock = { requests: 0, exits: 0 };
    let locked: Element | null = null;
    Object.defineProperty(document, "pointerLockElement", { get: () => locked, configurable: true });
    Element.prototype.requestPointerLock = function (this: Element) {
      (win.__lock as { requests: number }).requests += 1;
      [locked] = [this];
      queueMicrotask(() => document.dispatchEvent(new Event("pointerlockchange")));
      return Promise.resolve() as never;
    };
    document.exitPointerLock = () => {
      (win.__lock as { exits: number }).exits += 1;
      if (!locked) return;
      locked = null;
      queueMicrotask(() => document.dispatchEvent(new Event("pointerlockchange")));
    };
  });
}
const lock = (page: Page) => page.evaluate(() => ({ ...(window as unknown as CriptaWindow).__lock!, locked: !!document.pointerLockElement }));

test.describe("celular de 2005", () => {
  test.skip(({ isMobile }) => isMobile, "celular com teclado e mouse: desktop");
  test("a roda rola os ajustes do LCD", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    await openPhone(page);
    await choose(page, "ajustes");
    await expect(page.locator("[data-lcd-title]")).toHaveText("ajustes", { timeout: 20_000 });
    const body = page.locator("[data-lcd-body]");
    expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    await body.evaluate((el) => (el.scrollTop = 0));
    await body.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => body.evaluate((el) => el.scrollTop), { timeout: 20_000 }).toBeGreaterThan(0);
  });

  test("Tab abre (modal, lanterna guardada, LCD sobre a tela do aparelho); setas e Enter navegam; FOV 100 muda a câmera e fica depois de recarregar; sair do jogo fecha", async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await lightGame(page, testInfo, { place: "mesa" }, { once: true });
    await openGame(page);
    expect((await w(page))?.camera.fov).toBe(63.1);

    await openPhone(page);
    const s = await interact(page);
    expect(s?.mode).toBe("phone");
    expect(s?.panels).toBe(1);
    expect(s?.phone).toMatchObject({ open: true, screen: "menu", index: 0 });
    await expect.poll(async () => (await hands(page))?.mode, { timeout: 20_000 }).toBe("holstered");
    expect((await hands(page))?.phone).toBe("holding");
    // modal de verdade; o palco e o botão de sair ficam inertes; sem mira
    expect(await phoneDialog(page).evaluate((el) => (el as HTMLDialogElement).matches(":modal"))).toBe(true);
    expect(await page.locator("[data-game-exit]").evaluate((el) => {
      (el as HTMLElement).focus();
      return document.activeElement === el;
    })).toBe(false);
    await expect(page.locator("[data-game-reticle]")).toHaveCount(0);
    // o LCD fica onde a tela do aparelho está (a sessão mede a projeção dos cantos)
    const rect = s!.phone.rect!;
    const box = (await lcd(page).boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - rect.x)).toBeLessThan(3);
    expect(Math.abs(box.y + box.height / 2 - rect.y)).toBeLessThan(3);
    expect(box.height).toBeGreaterThan(100);
    // o item marcado tem o foco
    expect(await focusedRow(page)).toBe("mensagens");

    // setas dão a volta; o mapa está apagado sem o item mapa
    await page.keyboard.press("ArrowUp");
    await expect(selected(page)).toHaveAttribute("data-row-id", "ajustes");
    await page.keyboard.press("ArrowDown");
    await expect(selected(page)).toHaveAttribute("data-row-id", "mensagens");
    await expect(page.locator('[data-row-id="mapa"]')).toHaveAttribute("aria-disabled", "true");

    await choose(page, "ajustes");
    await expect(page.locator("[data-lcd-title]")).toHaveText("ajustes");
    await choose(page, "fov");
    await expect(page.locator('[data-row-id="fov"]')).toContainText("100°");
    await expect.poll(async () => (await w(page))?.camera.fov).toBe(67.7);
    expect((await w(page))?.save.settings.fov).toBe(67.7);
    // o celular segue no mesmo item
    expect(await focusedRow(page)).toBe("fov");

    // recarregar a página com o jogo: o FOV gravado volta
    await openGame(page);
    expect((await w(page))?.camera.fov).toBe(67.7);

    // sair do jogo pelo celular
    await openPhone(page);
    await choose(page, "ajustes");
    await choose(page, "exit");
    await expect(page.locator("[data-game-shell]")).toHaveCount(0, { timeout: 20_000 });
    expect(errors).toEqual([]);
  });

  test("V0.0.5: WASD e setas movem a seleção do celular, Enter confirma e o jogador não anda; o cursor do site não aparece com o jogo aberto", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" }, { once: true });
    await openGame(page);
    // cursor do site: o anel nunca fica visível com o jogo aberto, nem depois de mover e clicar na cena
    const ring = page.locator(".cursor-cripta");
    await page.mouse.move(300, 200);
    await page.mouse.click(300, 200);
    await page.mouse.move(320, 220);
    await expect(ring).toBeHidden();

    await openPhone(page);
    const before = (await w(page))!.camera.position;
    await expect(selected(page)).toHaveAttribute("data-row-id", "mensagens");
    for (const [key, id] of [["KeyS", "itens"], ["ArrowDown", "mapa"], ["KeyD", "arquivo"], ["KeyW", "mapa"], ["ArrowUp", "itens"], ["KeyA", "mensagens"]] as const) {
      await page.keyboard.press(key);
      await expect(selected(page)).toHaveAttribute("data-row-id", id, { timeout: 10_000 });
    }
    await page.keyboard.press("KeyS");
    await expect(selected(page)).toHaveAttribute("data-row-id", "itens");
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-lcd-title]")).toHaveText("itens");
    await page.keyboard.press("KeyE");
    await expect(page.locator("[data-lcd-title]")).not.toHaveText("itens");
    // x e z: o jogador não andou (o y respira com a câmera)
    const after = (await w(page))!.camera.position;
    expect([after[0], after[2]]).toEqual([before[0], before[2]]);
    await expect(page.locator("[data-lcd-hint]")).toHaveText("setas ou wasd");
  });

  test("Arquivo: o documento abre em tela cheia como o celular; E volta ao celular (mesma tela e item); E, E fecha; o mouse só re-trava com a pilha vazia; a lanterna volta", async ({ page }, testInfo) => {
    await fakePointerLock(page);
    await lightGame(page, testInfo, { place: "mesa", flags: { "lido:bilhete": true } });
    await openGame(page);
    await page.mouse.click(400, 250);
    await expect.poll(() => lock(page)).toMatchObject({ requests: 1, locked: true });

    await openPhone(page);
    await expect.poll(() => lock(page)).toMatchObject({ locked: false });
    await expect(page.locator('[data-row-id="arquivo"]')).toContainText("1");
    await choose(page, "arquivo");
    await choose(page, "doc:bilhete");

    // o leitor por cima, na variante do celular; a pilha tem os dois
    const reader = page.getByRole("dialog", { name: "bilhete" });
    await expect(reader).toBeVisible({ timeout: 20_000 });
    await expect(reader).toHaveAttribute("data-variant", "phone");
    expect(await reader.evaluate((el) => (el as HTMLDialogElement).matches(":modal"))).toBe(true);
    let s = await interact(page);
    expect(s).toMatchObject({ mode: "read", panels: 2, reader: { open: true, id: "bilhete", returnTo: "phone" } });
    // ocupa a tela inteira, deitado (largura > altura)
    await expect.poll(async () => (await reader.boundingBox())?.width).toBe(800);

    // E: volta ao celular, no Arquivo, no bilhete; o mouse não trava (o celular ainda está aberto)
    await page.keyboard.press("KeyE");
    await expect(reader).toHaveCount(0);
    s = await interact(page);
    expect(s).toMatchObject({ mode: "phone", panels: 1, phone: { open: true, screen: "arquivo", index: 0 } });
    await expect(lcd(page)).toBeVisible();
    await expect.poll(() => focusedRow(page)).toBe("doc:bilhete");
    expect(await lock(page)).toMatchObject({ requests: 1, locked: false });

    // E volta ao menu; E fecha; o mouse trava de novo no mesmo gesto
    await page.keyboard.press("KeyE");
    await expect(page.locator("[data-lcd-title]")).toHaveText("menu");
    await expect(selected(page)).toHaveAttribute("data-row-id", "arquivo");
    await page.keyboard.press("KeyE");
    await expect(phoneDialog(page)).toHaveCount(0);
    s = await interact(page);
    expect(s).toMatchObject({ mode: "walk", panels: 0, phone: { open: false } });
    await expect.poll(() => lock(page)).toMatchObject({ requests: 2, locked: true });
    // a lanterna volta à mão depois de o aparelho descer
    await expect.poll(async () => (await hands(page))?.mode, { timeout: 20_000 }).toBe("held");
    expect((await hands(page))?.phone).toBe("none");
  });

  test("V0.3.2: a sensibilidade volta e avança, pelas setas e pelos botões − e +", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    await openPhone(page);
    await choose(page, "ajustes");
    await expect(page.locator("[data-lcd-title]")).toHaveText("ajustes");
    await mark(page, "sensitivity");
    const sensitivity = () => page.evaluate(() => (window as unknown as { __cripta: { save: { settings: { sensitivity: number } } } }).__cripta.save.settings.sensitivity);
    for (const [key, value] of [["ArrowLeft", 0.9], ["ArrowRight", 1]] as const) {
      await page.keyboard.press(key);
      await expect.poll(sensitivity, { timeout: 10_000 }).toBe(value);
    }
    for (const [name, value] of [["diminuir", 0.9], ["aumentar", 1]] as const) {
      await lcd(page).getByRole("button", { name }).click();
      await expect.poll(sensitivity, { timeout: 10_000 }).toBe(value);
    }
    await expect(selected(page)).toHaveAttribute("data-row-id", "sensitivity");
  });

  test("V0.3.6b: ajustes voltam e avançam; movimento reduzido no jogo; restaurar; modo leitura sai do jogo", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    const shell = page.locator("[data-game-shell]");
    const settings = () => page.evaluate(() => (window as unknown as { __cripta: { save: { settings: Record<string, unknown> } } }).__cripta.save.settings);
    await expect(shell).toHaveAttribute("data-motion", "full");
    await openPhone(page);
    await choose(page, "ajustes");
    await mark(page, "motion");
    await page.keyboard.press("ArrowLeft");
    await expect(shell).toHaveAttribute("data-motion", "reduced", { timeout: 10_000 });
    await expect(selected(page)).toContainText("reduzido");
    expect(await lcd(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    // a lista rola dentro do LCD: a linha marcada fica inteira à vista
    await mark(page, "keyPreset");
    await page.keyboard.press("ArrowRight");
    await expect(selected(page)).toContainText("setas, uma mão", { timeout: 10_000 });
    expect(
      await selected(page).evaluate((row) => {
        const body = row.closest("[data-lcd-body]") as HTMLElement;
        const top = (row as HTMLElement).offsetTop - body.offsetTop;
        return top >= body.scrollTop && top + (row as HTMLElement).offsetHeight <= body.scrollTop + body.clientHeight + 1;
      }),
    ).toBe(true);
    await mark(page, "bigReticle");
    await expect(selected(page)).toContainText("mira maior");
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => (await settings()).bigReticle, { timeout: 10_000 }).toBe(true);
    await page.keyboard.press("Tab");
    await expect(page.locator("[data-game-reticle]")).toHaveAttribute("data-big", "", { timeout: 20_000 });
    await openPhone(page);
    await choose(page, "ajustes");
    await choose(page, "restore");
    await expect.poll(async () => (await settings()).keyPreset, { timeout: 10_000 }).toBe("wasd");
    expect(await settings()).toEqual(DEFAULT_SETTINGS);
    await expect(shell).toHaveAttribute("data-motion", "full");
    await choose(page, "reading");
    await expect(shell).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator("html")).toHaveAttribute("data-reading", "on");
  });

  test("botão direito volta; Tab fecha de qualquer tela; ok num lugar do mapa (com o item mapa) leva até ele", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "entrada", items: ["mapa"] });
    await openGame(page);
    await openPhone(page);
    await choose(page, "ajustes");
    await page.mouse.click(400, 250, { button: "right" });
    await expect(page.locator("[data-lcd-title]")).toHaveText("menu");
    await choose(page, "itens");
    await page.keyboard.press("Tab");
    await expect(phoneDialog(page)).toHaveCount(0);
    expect((await interact(page))?.mode).toBe("walk");

    await openPhone(page);
    await choose(page, "mapa");
    await choose(page, "place:mesa");
    await expect(phoneDialog(page)).toHaveCount(0);
    await expect.poll(async () => (await w(page))?.place, { timeout: 30_000 }).toBe("mesa");
  });

  test("movimento reduzido: o documento abre em tela cheia sem animação de giro", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa", flags: { "lido:bilhete": true } });
    await openGame(page);
    // depois de abrir: com o movimento reduzido desde o carregamento o site entra em modo leitura e o jogo não abre
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openPhone(page);
    await choose(page, "arquivo");
    await choose(page, "doc:bilhete");
    const reader = page.getByRole("dialog", { name: "bilhete" });
    await expect(reader).toBeVisible({ timeout: 20_000 });
    const turning = await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "game-phone-turn").length);
    expect(turning).toBe(0);
    await page.keyboard.press("KeyE");
    const returning = await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "game-lcd-return").length);
    expect(returning).toBe(0);
  });

  test("@slow vazamento: 20 aberturas do celular não fazem crescer geometrias, texturas nem programas", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    // abrir e fechar em ≤ 120 ms cada (as mãos seguem a preferência ao vivo)
    await page.emulateMedia({ reducedMotion: "reduce" });
    // sem ociosas sorteadas (a mão esquerda "ajeitando" sobe geometrias que nunca tinham aparecido, uma vez só, em
    // ciclos aleatórios): o que sobra é só o celular
    await page.evaluate(() => (window as unknown as { __cripta: { handsDebug(o: { still: boolean }): void } }).__cripta.handsDebug({ still: true }));
    const cycle = async () => {
      await page.keyboard.press("Tab");
      await expect.poll(async () => (await hands(page))?.phone, { timeout: 20_000 }).toBe("holding");
      await expect(lcd(page)).toBeVisible();
      await page.keyboard.press("Tab");
      await expect.poll(async () => (await hands(page))?.phone, { timeout: 20_000 }).toBe("none");
    };
    const seen: { geometries: number; textures: number; programs: number }[] = [];
    for (let i = 0; i < 20; i++) {
      await cycle();
      const r = (await w(page))!.renderer;
      seen.push({ geometries: r.memory.geometries, textures: r.memory.textures, programs: r.programs });
    }
    testInfo.annotations.push({ type: "memória por ciclo", description: JSON.stringify(seen) });
    // O aparelho já nasce e compila no ocioso, antes do 1º ciclo (T11, rodada 1). Texturas e programas ficam planos do
    // 2º ciclo em diante. As geometrias ainda sobem alguns pontos (145 → 148 até o 10º ciclo) e estabilizam: é a 1ª vez
    // que uma peça da mão entra no quadro numa pose amostrada (o WebGL só sobe a geometria quando a desenha), não o
    // celular, que é um só (hands.test.ts: mesmo modelo e mesma contagem em 20 aberturas). Vazamento seria crescer até
    // o fim: a média dos 5 últimos ciclos não pode passar a dos ciclos 2–6 em mais de 2.
    for (const k of ["textures", "programs"] as const) expect(new Set(seen.slice(1).map((x) => x[k])).size, k).toBe(1);
    const mean = (xs: { geometries: number }[]) => xs.reduce((a, x) => a + x.geometries, 0) / xs.length;
    expect(mean(seen.slice(-5)), "geometrias: média dos 5 últimos ciclos").toBeLessThanOrEqual(mean(seen.slice(1, 6)) + 2);
    expect((await interact(page))?.panels).toBe(0);
  });

  test("o pincel do papel não chega (rede): o leitor abre mesmo assim, no texto limpo, com a dica; E fecha e o mouse trava de novo", async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await fakePointerLock(page);
    // derruba só o chunk do papel (o leitor mora na casca: um chunk próprio que falhasse ficaria falho para sempre,
    // porque o navegador guarda o import() que falhou — medido na rodada 2: a 2ª tentativa nem pedia de novo)
    let paperRequests = 0;
    await page.route("**/_next/static/chunks/*.js", async (route) => {
      const res = await route.fetch();
      const body = await res.text();
      if (body.includes("rgba(168,52,42,0.34)")) {
        paperRequests += 1;
        return route.abort();
      }
      return route.fulfill({ response: res, body });
    });
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    await page.mouse.click(400, 250);
    await expect.poll(() => lock(page)).toMatchObject({ requests: 1, locked: true });
    expect(await page.evaluate(() => (window as unknown as { __cripta: { aimAt(id: string): boolean } }).__cripta.aimAt("bilhete"))).toBe(true);
    await expect(page.locator("[data-game-prompt]")).toContainText("ler o bilhete", { timeout: 30_000 });
    await page.keyboard.press("KeyE");
    const reader = page.getByRole("dialog", { name: "bilhete" });
    await expect(reader).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[data-reader-clean]")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[data-reader-clean]")).toContainText("na prateleira de cima");
    await expect(page.locator("[data-reader-paper]")).toBeHidden();
    await expect(page.locator("[data-game-subtitles]")).toContainText("o papel não abriu", { timeout: 20_000 });
    expect(paperRequests).toBeGreaterThan(0);
    expect(await interact(page)).toMatchObject({ mode: "read", panels: 1 });
    await page.keyboard.press("KeyE");
    await expect(reader).toHaveCount(0);
    expect(await interact(page)).toMatchObject({ mode: "walk", panels: 0 });
    await expect.poll(() => lock(page)).toMatchObject({ requests: 2, locked: true });
    expect(errors).toEqual([]);
  });

  test("voltar + voltar rápido no Arquivo (o 1º ainda na fila): o celular fecha e o mouse trava de novo no gesto", async ({ page }, testInfo) => {
    await fakePointerLock(page);
    await lightGame(page, testInfo, { place: "mesa", flags: { "lido:bilhete": true } });
    await openGame(page);
    await page.mouse.click(400, 250);
    await expect.poll(() => lock(page)).toMatchObject({ requests: 1, locked: true });
    await openPhone(page);
    await choose(page, "arquivo");
    await expect(page.locator("[data-lcd-title]")).toHaveText("arquivo");
    await page.keyboard.press("KeyE");
    await page.keyboard.press("KeyE");
    await expect(phoneDialog(page)).toHaveCount(0);
    expect((await interact(page))?.mode).toBe("walk");
    await expect.poll(() => lock(page)).toMatchObject({ requests: 2, locked: true });
  });

  // B15: estúdio do slider (fundo liso, sem sala): modelo, pintura e o curso da lâmina
  for (const [name, lid] of [["fechado", 0], ["aberto", 1]] as const) {
    test(`@slow estúdio do slider ${name}`, async ({ page }, testInfo) => {
      // a foto aceita é anterior à V0.3.3: mesmo FOV dela
      await lightGame(page, testInfo, { place: "mesa", settings: { ...DEFAULT_SETTINGS, quality: "baixo", fov: BASELINE_FOV } });
      await openGame(page);
      await page.evaluate((l) => (window as unknown as { __cripta: { handsDebug(o: unknown): void } }).__cripta.handsDebug({ still: true, paused: true, view: { hand: "phone", angle: "front", lid: l } }), lid);
      await page.evaluate(() => (window as unknown as { __cripta: { handsDebug(o: unknown): void } }).__cripta.handsDebug({ step: 1 / 60 }));
      const f0 = (await w(page))!.renderer.frames;
      await expect.poll(async () => (await w(page))!.renderer.frames, { timeout: 20_000 }).toBeGreaterThan(f0 + 3);
      await expect(page).toHaveScreenshot(`celular-slider-${name}.png`, { clip: { x: 200, y: 60, width: 400, height: 380 }, threshold: 0.05, maxDiffPixelRatio: 0.002, animations: "disabled" });
    });
  }

  test("@slow celular em movimento: só os pixels do aparelho, dois quadros com a câmera deslocada, não nadam nem cintilam", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    await page.evaluate(() => (window as unknown as { __cripta: { handsDebug(o: { still: boolean }): void } }).__cripta.handsDebug({ still: true }));
    await openPhone(page);
    // o LCD é DOM (igual em qualquer quadro): esconde, para medir só o modelo 3D
    await page.addStyleTag({ content: "[data-phone-lcd] { visibility: hidden !important; }" });
    const cam = (await w(page)) as unknown as { camera: { position: [number, number, number]; rotation: [number, number, number] } };
    const [x, y, z] = cam.camera.position;
    const [pitch, yaw] = cam.camera.rotation;
    const hands = (v: boolean) => page.evaluate((on) => (window as unknown as { __cripta: { hands(v: boolean): void } }).__cripta.hands(on), v);
    const shot = async (pose: { x: number; y: number; z: number; yaw: number; pitch: number }) => {
      await page.evaluate((p) => (window as unknown as { __cripta: { setCamera(p: unknown): void } }).__cripta.setCamera(p), pose);
      const frame = async () => {
        const f0 = (await w(page))!.renderer.frames;
        await expect.poll(async () => (await w(page))!.renderer.frames).toBeGreaterThan(f0 + 2);
        return (await page.screenshot()).toString("base64");
      };
      await hands(true);
      const withPhone = await frame();
      await hands(false);
      const without = await frame();
      await hands(true);
      return { withPhone, without };
    };
    const a = await shot({ x, y, z, yaw, pitch });
    const b = await shot({ x: x + 0.05, y, z: z + 0.03, yaw: yaw + 0.02, pitch });
    // máscara: pixels em que o aparelho (e a mão) aparecem nos DOIS quadros (comparado com o mesmo quadro sem as mãos);
    // a sala atrás fica fora, então o parallax dela não conta; o que sobra é o celular, que anda com a câmera
    const r = await page.evaluate(
      async ({ a, b }) => {
        const pixels = async (b64: string) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          const g = c.getContext("2d")!;
          g.drawImage(img, 0, 0);
          return g.getImageData(0, 0, c.width, c.height).data;
        };
        const [aw, ao, bw, bo] = await Promise.all([pixels(a.withPhone), pixels(a.without), pixels(b.withPhone), pixels(b.without)]);
        const d = (p: Uint8ClampedArray, q: Uint8ClampedArray, i: number) => (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3;
        let n = 0;
        let sum = 0;
        let big = 0;
        for (let i = 0; i < aw.length; i += 4) {
          if (d(aw, ao, i) < 12 || d(bw, bo, i) < 12) continue;
          n += 1;
          const v = d(aw, bw, i);
          sum += v;
          if (v > 40) big += 1;
        }
        return { pixels: n, mean: n ? sum / n : 0, flicker: n ? big / n : 0 };
      },
      { a: a, b: b },
    );
    testInfo.annotations.push({ type: "aparelho em movimento", description: JSON.stringify(r) });
    expect(r.pixels, "o aparelho ocupa uma parte boa do quadro").toBeGreaterThan(20_000);
    expect(r.mean, "diferença média nos pixels do aparelho").toBeLessThan(4);
    expect(r.flicker, "fração de pixels do aparelho que trocam muito (cintilação)").toBeLessThan(0.02);
  });
});

test.describe("celular por toque (mobile)", () => {
  test.skip(({ isMobile }) => !isMobile, "só no projeto mobile (ponteiro grosso)");
  test.describe.configure({ timeout: 180_000 });

  test("botões de toque: o celular abre, navega por toque, abre o arquivo e fecha; os lugares abrem e levam até o lugar", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "entrada", flags: { "lido:bilhete": true } });
    await openGame(page);
    await page.getByRole("button", { name: "abrir o celular" }).tap();
    await expect(lcd(page)).toBeVisible({ timeout: 40_000 });
    await page.locator('[data-row-id="arquivo"]').tap();
    await expect(page.locator("[data-lcd-title]")).toHaveText("arquivo", { timeout: 10_000 });
    await page.locator('[data-row-id="doc:bilhete"]').tap();
    const reader = page.getByRole("dialog", { name: "bilhete" });
    await expect(reader).toBeVisible({ timeout: 20_000 });
    await expect(reader).toHaveAttribute("data-variant", "phone");
    await page.locator("[data-reader-close]").tap();
    await expect(reader).toHaveCount(0);
    await expect(page.locator("[data-lcd-title]")).toHaveText("arquivo");
    await page.locator("[data-lcd-soft] button").last().tap();
    await expect(page.locator("[data-lcd-title]")).toHaveText("menu", { timeout: 10_000 });
    await page.locator("[data-lcd-soft] button").last().tap();
    await expect(phoneDialog(page)).toHaveCount(0);
    expect((await interact(page))?.mode).toBe("walk");

    await page.getByRole("button", { name: "abrir os lugares" }).tap();
    const places = page.getByRole("navigation", { name: "Lugares" });
    await expect(places).toBeVisible();
    await places.getByRole("button", { name: /mesa/ }).tap();
    await expect.poll(async () => (await w(page))?.place, { timeout: 40_000 }).toBe("mesa");
  });
});

test.describe("celular: fechar e sair (V0.3.5), desktop", () => {
  test.skip(({ isMobile }) => isMobile, "teclado e mouse: desktop");

  test("Tab/Tab, ⌫, E e botão direito fecham; L/L, ⌫ e botão direito (também sobre a lista) fecham os lugares", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    for (const how of ["Tab", "Backspace", "KeyE", "right"] as const) {
      await openPhone(page);
      if (how === "right") await page.mouse.click(30, 250, { button: "right" });
      else await page.keyboard.press(how);
      await expect(phoneDialog(page), `fecha (${how})`).toHaveCount(0, { timeout: 20_000 });
      expect((await interact(page))?.panels).toBe(0);
    }
    const list = page.locator("[data-game-places]");
    for (const how of ["KeyL", "Backspace", "right", "right-list"] as const) {
      await page.keyboard.press("KeyL");
      await expect(list, `abre (${how})`).toBeVisible({ timeout: 20_000 });
      if (how === "right") await page.mouse.click(600, 300, { button: "right" });
      else if (how === "right-list") await list.click({ button: "right", position: { x: 20, y: 10 } });
      else await page.keyboard.press(how);
      await expect(list, `fecha (${how})`).toHaveCount(0, { timeout: 20_000 });
    }
  });

  test("a lista de itens mostra nomes, e o botão \"sair do jogo\" (minúsculas) está no celular e sai", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa", items: ["chave-corda", "cartao"] });
    await openGame(page);
    expect(await page.locator("[data-game-exit]").evaluate((el) => getComputedStyle(el).textTransform)).toBe("none");
    await expect(page.locator("[data-game-exit]")).toHaveText("sair do jogo");
    await openPhone(page);
    await choose(page, "itens");
    await expect(page.locator('[data-row-id="item:chave-corda"]')).toHaveText("chave de corda");
    await expect(page.locator('[data-row-id="item:cartao"]')).toHaveText("cartão de reconhecimento");
    const exit = phoneDialog(page).getByRole("button", { name: "sair do jogo" });
    await expect(exit).toBeVisible();
    await expect(page.locator("[data-phone-close]")).toHaveCount(0);
    await exit.click();
    await expect(page.locator("[data-game-shell]")).toHaveCount(0, { timeout: 20_000 });
  });
});

test.describe("celular: fechar e sair (V0.3.5), toque", () => {
  test.skip(({ isMobile }) => !isMobile, "toque: projeto mobile");

  test("\"fechar\" ≥ 48 px e arrasto para baixo no LCD fecham; \"sair do jogo\" visível no celular, sem cobrir o LCD", async ({ page }, testInfo) => {
    await lightGame(page, testInfo, { place: "mesa" });
    await openGame(page);
    const open = async () => {
      await page.getByRole("button", { name: "abrir o celular" }).tap();
      await expect(lcd(page)).toBeVisible({ timeout: 30_000 });
    };
    await open();
    const close = page.locator("[data-phone-close]");
    const exit = page.locator("[data-phone-exit]");
    expect(await bigEnough(page, close)).toBe(true);
    await expect(exit).toBeVisible();
    // o LCD acabou de se posicionar: nenhum dos dois botões cai em cima dele
    await page.waitForTimeout(800);
    const screen = (await lcd(page).boundingBox())!;
    for (const button of [close, exit]) {
      const b = (await button.boundingBox())!;
      const apart = b.x + b.width <= screen.x || b.x >= screen.x + screen.width || b.y + b.height <= screen.y || b.y >= screen.y + screen.height;
      expect(apart).toBe(true);
    }
    await close.tap();
    await expect(phoneDialog(page)).toHaveCount(0, { timeout: 20_000 });

    await open();
    await page.waitForTimeout(800);
    await swipeDown(page, lcd(page));
    await expect(phoneDialog(page)).toHaveCount(0, { timeout: 20_000 });
    await expect.poll(async () => (await interact(page))?.mode, { timeout: 20_000 }).toBe("walk");

    await open();
    await exit.tap();
    await expect(page.locator("[data-game-shell]")).toHaveCount(0, { timeout: 20_000 });
  });
});

test.describe("celular: área segura e alvos no toque (V0.3.6b)", () => {
  test.skip(({ isMobile }) => !isMobile, "toque: projeto mobile");
  test.describe.configure({ timeout: 240_000 });

  /** Canto dos botões fixos (controles §5.3); a área segura do emulador é zero, então sobra a margem. */
  const CORNER = 11.9;

  /** Todos os botões de uma vez (um por um estoura o tempo no SwiftShader): tamanho do layout (sem o giro do LCD) e
   * caixa dentro da área visível menos a margem; com `scroll`, cada um é trazido à vista na sua lista. */
  async function targets(buttons: Locator, min: number, margin: number, scroll = false) {
    const all = await buttons.evaluateAll(
      (els, scroll) =>
        els.map((el) => {
          if (scroll) el.scrollIntoView({ block: "nearest", inline: "nearest" });
          const b = el.getBoundingClientRect();
          const view = window.visualViewport!;
          const e = el as HTMLElement;
          return { name: e.getAttribute("aria-label") ?? e.innerText, w: e.offsetWidth, h: e.offsetHeight, left: b.left, top: b.top, right: view.width - b.right, bottom: view.height - b.bottom };
        }),
      scroll,
    );
    expect(all.length).toBeGreaterThan(0);
    for (const b of all) {
      expect(b.w, `largura de ${b.name}`).toBeGreaterThanOrEqual(min);
      expect(b.h, `altura de ${b.name}`).toBeGreaterThanOrEqual(min);
      for (const side of ["left", "top", "right", "bottom"] as const) expect(b[side], `${side} de ${b.name}`).toBeGreaterThanOrEqual(margin);
    }
  }
  /** Menor letra entre os textos do LCD, em px. */
  const smallest = (page: Page) =>
    lcd(page).evaluate((el) => Math.min(...[el, ...el.querySelectorAll<HTMLElement>("*")].filter((n) => (n as HTMLElement).offsetParent && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim())).map((n) => parseFloat(getComputedStyle(n).fontSize))));
  /** Nada cortado de lado: barra, lista e rodapé têm a largura do LCD e o conteúdo cabe neles. */
  const fits = (page: Page) =>
    lcd(page).evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>("[data-lcd-bar], [data-lcd-body], [data-lcd-soft]")].every((n) => n.offsetWidth <= el.clientWidth && n.scrollWidth <= n.clientWidth + 1),
    );
  /** "fechar" e "sair do jogo" não cobrem o LCD. */
  const uncovered = (page: Page) =>
    phoneDialog(page).evaluate((el) => {
      const a = el.querySelector("[data-phone-lcd]")!.getBoundingClientRect();
      return [...el.querySelectorAll("[data-phone-close], [data-phone-exit]")].every((n) => {
        const b = n.getBoundingClientRect();
        return b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom;
      });
    });

  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    test(`${viewport.width}×${viewport.height}: botões na área segura e ≥ 44 px; LCD ≥ 14 px; − e + ≥ 48 px`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await lightGame(page, testInfo, { place: "entrada" });
      await openGame(page);
      await targets(page.locator("[data-game-shell] > [data-game-exit], [data-game-touch-tools] button"), 48, CORNER);

      await page.getByRole("button", { name: "abrir o celular" }).tap();
      await expect(lcd(page)).toBeVisible({ timeout: 40_000 });
      await page.waitForTimeout(1500);
      await targets(page.locator("[data-phone-close], [data-phone-exit]"), 48, CORNER);
      await targets(page.locator("[data-lcd-soft] button"), 44, 0);
      expect(await smallest(page)).toBeGreaterThanOrEqual(14);

      await page.locator('[data-row-id="ajustes"]').tap();
      await expect(page.locator("[data-lcd-title]")).toHaveText("ajustes", { timeout: 20_000 });
      await targets(page.locator("[data-lcd-body] button"), 44, 0, true);
      await page.locator('[data-row-id="touchSensitivity"]').tap();
      const less = lcd(page).getByRole("button", { name: "diminuir" });
      await expect(less).toBeVisible({ timeout: 20_000 });
      await targets(page.locator("[data-lcd-step] button"), 48, 0);
      await targets(page.locator("[data-lcd-soft] button"), 44, 0);
      expect(await fits(page)).toBe(true);
      expect(await uncovered(page)).toBe(true);
      expect(await smallest(page)).toBeGreaterThanOrEqual(14);
      const touch = () => page.evaluate(() => (window as unknown as { __cripta: { save: { settings: { touchSensitivity: number } } } }).__cripta.save.settings.touchSensitivity);
      await expect.poll(touch, { timeout: 20_000 }).toBe(1.1);
      await less.tap();
      await expect.poll(touch, { timeout: 20_000 }).toBe(1);
      await page.screenshot({ path: testInfo.outputPath("ajustes.png") });
      await page.locator("[data-phone-close]").tap();
      await expect(phoneDialog(page)).toHaveCount(0, { timeout: 20_000 });

      await page.getByRole("button", { name: "abrir os lugares" }).tap();
      await expect(page.locator("[data-game-places]")).toBeVisible({ timeout: 20_000 });
      await targets(page.locator("[data-game-places] button"), 44, CORNER, true);
    });
  }

  test("ajustes deitado (844×390): o LCD rola no dedo até o fim; rolado, arrastar volta; no topo, fecha", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await lightGame(page, testInfo, { place: "entrada" });
    await openGame(page);
    await page.getByRole("button", { name: "abrir o celular" }).tap();
    await expect(lcd(page)).toBeVisible({ timeout: 40_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-row-id="ajustes"]').tap();
    await expect(page.locator("[data-lcd-title]")).toHaveText("ajustes", { timeout: 20_000 });
    const body = page.locator("[data-lcd-body]");
    const scrollTop = () => body.evaluate((el) => el.scrollTop);
    /** A última linha dos ajustes está inteira dentro da lista. */
    const atEnd = () => body.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
    await body.evaluate((el) => (el.scrollTop = 0));
    expect(await atEnd()).toBe(false);
    await expect(async () => {
      const box = (await body.boundingBox())!;
      await fingerDrag(page, box.x + box.width / 2, box.y + box.height - 12, -(box.height - 30));
      await page.waitForTimeout(300);
      expect(await atEnd()).toBe(true);
    }).toPass({ timeout: 60_000 });
    expect(await body.evaluate((el) => getComputedStyle(el).touchAction)).toBe("pan-y");
    expect(await scrollTop()).toBeGreaterThan(0);
    // rolada: arrastar para baixo é rolar de volta, não fechar
    const box = (await body.boundingBox())!;
    await fingerDrag(page, box.x + box.width / 2, box.y + 12, 120);
    await page.waitForTimeout(800);
    await expect(phoneDialog(page)).toBeVisible();
    // no topo, o arrasto para baixo ainda fecha (V0.3.5)
    await body.evaluate((el) => (el.scrollTop = 0));
    await fingerDrag(page, box.x + box.width / 2, box.y + 12, 120);
    await expect(phoneDialog(page)).toHaveCount(0, { timeout: 20_000 });
  });
});
