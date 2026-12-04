import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { CONTRACTS } from "../src/game/layers/antessala/contracts";
import { ANTESSALA_PLACES, COUNTER, LAMP } from "../src/game/layers/antessala/places";
import { DEFAULT_SETTINGS } from "../src/game/save/schema";
import { lightGame } from "./helpers/light";

// V0.2.3: composição da Antessala provada por `__cripta.project` (fotografia §3.3, §5.2 e checklist §6), sem olhar pixel, nos
// modelos e no blockout (`?blockout=1`), em 16:9 e com o FOV padrão (95° h ≈ 63° v; nunca muda para compor, regra 6).
//   (a) entrada: a lâmpada com |NDC x| ≤ 0,33 e −0,2 ≤ NDC y ≤ 0,45;
//   (b) entrada: o cabideiro é a âncora de primeiro plano da borda ESQUERDA (alternativa 1 do dono): poste a < 1,2 m com
//       NDC x em [−1; −0,6], o casaco fora do centro; e uma âncora de fundo a ≥ 4 m no quadro (a porta norte);
//   (c) relógio: ponto de fuga do eixo (a normal da parede norte) em |NDC x| ≤ 0,03, rolagem 0;
//   (d) todo lugar com pitch em [−0,55; +0,1];
//   (e) sentado no sofá: olho a 1,12 ± 0,01 m em ≤ 0,8 s de jogo, o balcão e a lâmpada no terço central.
// Fotos das poses recompostas só com `CRIPTA_CAPTURAS=<pasta>` (nome `recomposto-<lugar>.png`; `-blockout` no cinza).

type Projected = { x: number; y: number; inFront: boolean };
type CriptaWindow = Window & {
  __cripta?: {
    layer: string;
    place: string | null;
    camera: { position: [number, number, number]; rotation: [number, number, number]; fov: number };
    renderer: { frames: number; frameErrors: number };
    project(x: number, y: number, z: number): Projected;
    aimAt(id: string): boolean;
    interact: { aimedId: string | null } | null;
    onFrame(fn: (dt: number, t: number) => void): () => void;
    hands(v: boolean): void;
  };
  __sit?: { sitting: boolean; t: number; reached: number | null };
};

const CAPTURES = process.env.CRIPTA_CAPTURAS ?? "";
// 95° na horizontal de 16:9 (V0.3.3)
const FOV = DEFAULT_SETTINGS.fov;
const pose = (id: string) => {
  const c = CONTRACTS.find((k) => k.id === id);
  if (!c?.pose) throw new Error(`contrato sem pose: ${id}`);
  return c.pose;
};
const RACK = pose("cabideiro");
const NORTH = pose("porta-norte");
const LAMP_AT: [number, number, number] = [LAMP.x, LAMP.bulbY, LAMP.z];
/** O tampo do balcão, no meio do corredor do L (a âncora do "balcão" no plano sentado). */
const COUNTER_AT: [number, number, number] = [(COUNTER.x0 + COUNTER.x1) / 2, COUNTER.top, -0.7];

const read = (page: Page) =>
  page.evaluate(() => {
    const c = (window as unknown as CriptaWindow).__cripta;
    return c ? { layer: c.layer, place: c.place, frames: c.renderer.frames, frameErrors: c.renderer.frameErrors, camera: c.camera } : null;
  });

const project = (page: Page, p: readonly [number, number, number]) =>
  page.evaluate(([x, y, z]) => (window as unknown as CriptaWindow).__cripta!.project(x, y, z), p as [number, number, number]);

async function open(page: Page, query: string) {
  await page.goto(`/?jogo=1&debug=1${query}`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 40_000 });
  await expect.poll(async () => (await read(page))?.frames ?? 0, { timeout: 30_000 }).toBeGreaterThan(3);
}

async function nextFrames(page: Page, n = 2) {
  const before = (await read(page))?.frames ?? 0;
  await expect.poll(async () => (await read(page))?.frames ?? 0).toBeGreaterThan(before + n);
}

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test.beforeEach(async ({ page }, testInfo) => {
  await page.route("**/api/run", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
  await lightGame(page, testInfo);
  // 16:9 (a moldura da regra), leve
  await page.setViewportSize({ width: 800, height: 450 });
});

test("(d) todo lugar da Antessala tem pitch em [−0,55; +0,1] rad", () => {
  for (const p of Object.values(ANTESSALA_PLACES)) {
    expect(p.pitch, p.id).toBeGreaterThanOrEqual(-0.55);
    expect(p.pitch, p.id).toBeLessThanOrEqual(0.1);
  }
});

for (const mode of ["modelos", "blockout"] as const) {
  const extra = mode === "blockout" ? "&blockout=1" : "";

  test.describe(`antessala · composição (${mode})`, () => {
    test.describe.configure({ timeout: 150_000 });
    test.skip(({ isMobile }) => isMobile, "moldura 16:9 do desktop");

    test("(a)(b) plano de entrada: lâmpada no terço central, cabideiro na borda esquerda, porta norte ao fundo", async ({ page }) => {
      await open(page, `&shot=antessala-entrada${extra}`);
      await nextFrames(page);
      const c = await read(page);
      expect(c?.place).toBe("entrada");
      expect(c?.camera.fov).toBe(FOV);
      const eye = c!.camera.position;
      const lamp = await project(page, LAMP_AT);
      expect(lamp.inFront).toBe(true);
      expect(Math.abs(lamp.x), `lâmpada x ${lamp.x}`).toBeLessThanOrEqual(0.33);
      expect(lamp.y, `lâmpada y ${lamp.y}`).toBeGreaterThanOrEqual(-0.2);
      expect(lamp.y, `lâmpada y ${lamp.y}`).toBeLessThanOrEqual(0.45);
      // perto, à esquerda: o poste do cabideiro na altura do olho
      const post: [number, number, number] = [RACK.at[0], 1.6, RACK.at[2]];
      const near = await project(page, post);
      expect(dist(post, eye), "cabideiro perto").toBeLessThan(1.2);
      expect(near.inFront).toBe(true);
      expect(near.x, `cabideiro x ${near.x}`).toBeLessThanOrEqual(-0.6);
      expect(near.x, `cabideiro x ${near.x}`).toBeGreaterThanOrEqual(-1);
      expect(Math.abs(near.y)).toBeLessThanOrEqual(1);
      // o casaco (17 cm a oeste do poste) nunca no centro do quadro: de perfil, cortado pela borda
      const coat = await project(page, [RACK.at[0] - 0.17, 1.3, RACK.at[2]]);
      expect(coat.x, `casaco x ${coat.x}`).toBeLessThanOrEqual(-0.6);
      // fundo: a porta norte, no quadro, a ≥ 4 m
      const door: [number, number, number] = [NORTH.at[0], 1.0, NORTH.at[2]];
      const far = await project(page, door);
      expect(dist(door, eye)).toBeGreaterThanOrEqual(4);
      expect(far.inFront).toBe(true);
      expect(Math.abs(far.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(far.y)).toBeLessThanOrEqual(1);
      expect((await read(page))?.frameErrors).toBe(0);
    });

    test("(c) relógio: ponto de fuga do eixo no centro e rolagem 0", async ({ page }) => {
      await open(page, `&shot=antessala-relogio${extra}`);
      await nextFrames(page);
      const c = await read(page);
      expect(c?.place).toBe("relogio");
      const [x, y, z] = c!.camera.position;
      // o eixo do plano de um ponto: a normal da parede norte (−z) que passa pelo olho
      const vanish = await project(page, [x, y, z - 1000]);
      expect(Math.abs(vanish.x), `fuga x ${vanish.x}`).toBeLessThanOrEqual(0.03);
      expect(Math.abs(c!.camera.rotation[2])).toBeLessThan(1e-9);
    });

    test("(e) sentado no sofá: olho a 1,12 m em ≤ 0,8 s, balcão e lâmpada no terço central", async ({ page, isMobile }, testInfo) => {
      test.skip(isMobile, "teclado");
      // sem `shot` (a foto prende o tempo): nasce no lugar do sofá pelo save
      await lightGame(page, testInfo, { place: "sofa" });
      await page.setViewportSize({ width: 800, height: 450 });
      await open(page, extra);
      expect((await read(page))?.place).toBe("sofa");
      await page.evaluate(() => {
        const w = window as unknown as CriptaWindow;
        w.__sit = { sitting: false, t: 0, reached: null };
        w.__cripta!.onFrame((dt) => {
          const s = w.__sit!;
          const y = w.__cripta!.camera.position[1];
          if (!s.sitting && y < 1.59) s.sitting = true;
          if (!s.sitting || s.reached !== null) return;
          s.t += dt;
          if (Math.abs(y - 1.12) <= 0.01) s.reached = s.t;
        });
      });
      expect(await page.evaluate(() => (window as unknown as CriptaWindow).__cripta!.aimAt("sofa"))).toBe(true);
      await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.interact?.aimedId ?? null), { timeout: 30_000 }).toBe("sofa");
      await page.keyboard.press("e");
      await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__sit?.reached ?? null), { timeout: 60_000 }).not.toBeNull();
      const reached = await page.evaluate(() => (window as unknown as CriptaWindow).__sit!.reached!);
      expect(reached, `olho a 1,12 m em ${reached.toFixed(3)} s de jogo`).toBeLessThanOrEqual(0.8);
      // espera o giro assentar (R4: até 0,9 s de jogo)
      await page.waitForTimeout(1500);
      await nextFrames(page, 4);
      const c = await read(page);
      expect(Math.abs(c!.camera.position[1] - 1.12)).toBeLessThanOrEqual(0.01);
      expect(c?.camera.fov).toBe(FOV);
      for (const [name, at] of [["lâmpada", LAMP_AT], ["balcão", COUNTER_AT]] as const) {
        const p = await project(page, at);
        expect(p.inFront, name).toBe(true);
        expect(Math.abs(p.x), `${name} x ${p.x}`).toBeLessThanOrEqual(1 / 3);
        expect(Math.abs(p.y), `${name} y ${p.y}`).toBeLessThanOrEqual(1);
      }
    });

    test("fotos das poses recompostas (só com CRIPTA_CAPTURAS)", async ({ page }) => {
      test.skip(!CAPTURES, "defina CRIPTA_CAPTURAS=<pasta>");
      test.setTimeout(600_000);
      await page.setViewportSize({ width: 1280, height: 720 });
      mkdirSync(CAPTURES, { recursive: true });
      const shots = ["entrada", "centro", "balcao", "relogio", "janela", "sofa-sentado", "cabideiro", "cadeado", "porta-aberta", "porta-norte"];
      const suffix = mode === "blockout" ? "-blockout" : "";
      const metrics: Record<string, unknown> = {};
      for (const s of shots) {
        // `centro` não tem foto registrada: a câmera do lugar pelo próprio shot da entrada não serve; usa o save
        const query = s === "centro" ? `&shot=antessala-entrada${extra}` : `&shot=antessala-${s}${extra}`;
        await open(page, query);
        if (s === "centro") {
          const p = ANTESSALA_PLACES.centro;
          await page.evaluate(([x, z, yaw, pitch]) => (window as unknown as { __cripta: { setCamera(p: object): void } }).__cripta.setCamera({ x, y: 1.6, z, yaw, pitch }), [p.x, p.z, Math.atan2(-p.face.x, -p.face.z), p.pitch] as const);
        }
        await page.addStyleTag({ content: "[data-game-exit] { visibility: hidden !important; }" });
        await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.hands(false));
        // ações (sentar, painel) assentam em 1,5 s de jogo antes do tempo prender
        await page.waitForTimeout(s === "sofa-sentado" || s === "cadeado" ? 6000 : 0);
        await nextFrames(page, 3);
        writeFileSync(`${CAPTURES}/recomposto-${s}${suffix}.png`, await page.screenshot());
        metrics[s] = await read(page);
      }
      writeFileSync(`${CAPTURES}/recomposto${suffix}-metricas.json`, `${JSON.stringify(metrics, null, 2)}\n`);
    });
  });
}
