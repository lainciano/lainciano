// Quadros de uma animação do Vigia no laboratório (F4): node scripts/vigia-anim-shot.mjs <prefixo> <cena> [quadros] [intervalo_s]
// cenas: andar, sentar, deitar, levantar, parado, carinho, trote
import { chromium } from "@playwright/test";

const [prefix, scene, nFrames = "8", every = "0.15"] = process.argv.slice(2);
const base = process.env.SHOT_BASE ?? "http://localhost:3010";
const orbit = process.env.ORBIT ?? "{yaw:1.35,pitch:0.12,dist:1.5}";
// GPU de verdade (Vulkan): o MSAA e o alfa em cobertura do pelo só existem fora do render em software; SHOT_SOFT=1 volta ao SwiftShader
const browser = await chromium.launch({ args: process.env.SHOT_SOFT ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=vulkan", "--enable-features=Vulkan"] });
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.on("pageerror", (e) => console.error("pageerror", e.message));
  await page.addInitScript(() => {
    localStorage.setItem("lainciano:som:v1", "off");
    localStorage.setItem("lainciano:jogo:v1", "on");
  });
  await page.goto(`${base}/?jogo=1&debug=1&lab=1&model=vigia`);
  await page.waitForFunction(() => !!window.__criptaLab?.snapshot?.() && !!window.__vigiaLab, null, { timeout: 240_000 });
  await page.waitForTimeout(1500);
  await page.evaluate(`__criptaLab.setOrbit(${orbit})`);
  // simulação em tempo fixo: cada quadro avança `every` segundos em passos de 1/60
  await page.evaluate((scene) => {
    const IDLE = { pose: "em-pe", speed: 0, turn: 0, lookAt: [0.8, 0.9, 1.6], wag: 0.2, ears: 0.3, bark: false, breathing: 0.25 };
    const S = {
      andar: { start: "em-pe", input: { ...IDLE, speed: 0.85, lookAt: null } },
      trote: { start: "em-pe", input: { ...IDLE, speed: 2.0, lookAt: null } },
      sentar: { start: "em-pe", input: { ...IDLE, pose: "sentado" } },
      levantar: { start: "sentado", input: { ...IDLE, pose: "em-pe" } },
      deitar: { start: "sentado", input: { ...IDLE, pose: "deitado" } },
      parado: { start: "em-pe", input: IDLE },
      carinho: { start: "sentado", input: { ...IDLE, pose: "sentado", pet: true } },
    }[scene];
    const dog = window.__vigiaLab;
    dog.animator.reset(S.start);
    window.__simT = 0;
    window.__simStep = (secs) => {
      const n = Math.round(secs * 60);
      for (let i = 0; i < n; i++) {
        window.__simT += 1 / 60;
        const input = { ...S.input };
        if (scene === "carinho") input.pet = window.__simT > 0.3 && window.__simT < 0.5;
        dog.update(input, 1 / 60, window.__simT);
      }
    };
    window.__simStep(0.02);
  }, scene);
  // $EXTRA_JS roda depois de montar a cena (ex.: esconder o pelo para comparar)
  if (process.env.EXTRA_JS) await page.evaluate(process.env.EXTRA_JS);
  for (let i = 0; i < Number(nFrames); i++) {
    await page.evaluate((s) => window.__simStep(s), Number(every));
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${prefix}-${String(i).padStart(2, "0")}.png`, clip: { x: 330, y: 60, width: 570, height: 520 } });
  }
  console.log("ok", scene);
} finally {
  await browser.close();
}
