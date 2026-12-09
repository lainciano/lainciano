// Entrada A, "a tela": o menu é o CriptaOS no monitor de tubo da portaria.
// É o main.js do artefato (docs/superpowers/specs/assets/cripta/entrada/a-tela/) com as trocas da spec
// 2026-12-07-entrada-tela-design.md §4: escopo no diálogo, desmontagem, logo no lugar do cartão, sem a página de mentira.
// Módulo preguiçoso: não importa react-dom nem copy.ts.
import * as THREE from "three";
import { createOS, OSW, OSH } from "./os.js";
import { createPhosphor, createGlass, osToGlass, uvToOs, GW, GH } from "./crt.js";
import { buildScene, DESK_Y, GLASS_Y } from "./scene.js";
import { createPortaria } from "./portaria"; // troca: cenário do jogo
import { createPost } from "./post.js";
import { createAudio } from "./audio.js";
import { HOURS, hourNow } from "./janela.js";

/**
 * @param {HTMLElement} root o <dialog> da entrada
 * @param {{ reduced?: boolean, muted: boolean, onSite(): void, onGame(): void, onBack?(): void, onSound(on: boolean): void }} hooks
 */
export function mount(root, hooks) {
const $ = (id) => root.querySelector(`[data-e="${id}"]`);
const q = new URLSearchParams(location.search);
const ac = new AbortController();
const sig = { signal: ac.signal };
let dead = false;
let raf = 0;
let renderer = null;
let dropRoom = null; // troca: cenário do jogo
const later = (fn, ms) => setTimeout(() => dead || fn(), ms);
const reduced = hooks.reduced || matchMedia("(prefers-reduced-motion: reduce)").matches || q.has("calmo");
const coarse = matchMedia("(pointer: coarse)").matches;
const hourName = HOURS[q.get("luz")] ? q.get("luz") : hourNow();
const hour = HOURS[hourName];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (k) => ((k = clamp(k)), k * k * (3 - 2 * k));
const inOut = (k) => ((k = clamp(k)), k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const rad = THREE.MathUtils.degToRad;
const SLOW = Math.max(1, +q.get("lento") || 1); // só para fotografar as transições

const body = root;
const buttons = [$("b-site"), $("b-jogo")];
const logo = $("jogo");
const audio = createAudio();
if (hooks.muted) audio.toggle();
const state = { mode: "menu", at: 0, live: false };
let world = null;

/* ---------- o que funciona mesmo sem 3D: escolher, chegar, voltar ---------- */
function finish(i) {
  state.mode = i === 0 ? "site" : "jogo";
  body.dataset.fim = state.mode;
  audio.duck(i === 0 ? 0.25 : 0.7);
  if (i === 0) return hooks.onSite();
  logo.hidden = false;
  requestAnimationFrame(() => logo.classList.add("on"));
  logo.querySelector("button")?.focus({ preventScroll: true });
  hooks.onGame();
}
function back() {
  if (state.mode !== "jogo") return;
  hooks.onBack?.();
  logo.classList.remove("on");
  later(() => (logo.hidden = true), 700);
  delete body.dataset.fim;
  state.mode = "menu";
  audio.duck(1);
  world?.reset();
  buttons[1].focus({ preventScroll: true });
}
function choose(i) {
  if (state.mode !== "menu") return;
  audio.start();
  audio.select();
  if (!state.live) return finish(i);
  world.go(i);
}
buttons.forEach((b, i) => {
  b.addEventListener("click", () => choose(i), sig);
  b.addEventListener("focus", () => world?.select(i, true), sig);
  b.addEventListener("pointerenter", () => world?.select(i, false), sig);
});
root.querySelectorAll(".voltar").forEach((b) => b.addEventListener("click", back, sig));
const som = $("som");
const paintSom = () => {
  som.setAttribute("aria-pressed", String(!audio.muted));
  som.querySelector("span").textContent = audio.muted ? "som desligado" : audio.on ? "som ligado" : "som";
};
som.addEventListener("click", () => {
  if (audio.on || audio.muted) audio.toggle();
  audio.start();
  paintSom();
  hooks.onSound(!audio.muted);
}, sig);
addEventListener("pointerdown", () => (audio.start(), paintSom()), { once: true, signal: ac.signal });
root.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (state.mode === "site" || state.mode === "jogo") {
    if (k === "backspace") back();
    return;
  }
  if (state.mode !== "menu") return;
  audio.start();
  paintSom();
  world?.wake();
  if (k === "arrowup" || k === "arrowleft") buttons[0].focus(), e.preventDefault();
  else if (k === "arrowdown" || k === "arrowright") buttons[1].focus(), e.preventDefault();
  else if (k === "1" || k === "2") buttons[+k - 1].focus(), choose(+k - 1);
  else if (k === "enter" && !buttons.includes(document.activeElement) && document.activeElement !== som) choose(world ? world.sel : 0);
  else if (k === "s" || k === "m") som.click();
}, sig);

/* ---------- o 3D ---------- */
function start() {
  performance.mark("entrada:start");
  const canvas = $("c");
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  } catch {
    return void (body.dataset.fase = "sem3d"); // troca: sem 3D, a imagem leve aparece já
  }
  if (!renderer.capabilities.isWebGL2) return void (body.dataset.fase = "sem3d");
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  const software = /swiftshader|llvmpipe|software/i.test(gpu);
  const fixed = q.has("q");
  let dpr = Math.min(devicePixelRatio || 1, coarse ? 2 : 1.5);
  if (software && !fixed) dpr = Math.min(dpr, 0.8);
  if (q.get("q") && +q.get("q")) dpr = +q.get("q");

  let W = innerWidth;
  let H = innerHeight;
  const portrait = () => W / H < 0.9;
  const os = createOS({ scale: W >= 900 && !software ? 1.5 : 1, compact: portrait(), night: hourName === "noite" });
  const osTex = new THREE.CanvasTexture(os.canvas);
  osTex.colorSpace = THREE.SRGBColorSpace;
  osTex.minFilter = THREE.LinearFilter;
  osTex.generateMipmaps = false;
  const phos = createPhosphor(renderer, osTex);
  const glass = createGlass(phos);
  performance.mark("entrada:os");
  const S = buildScene(renderer);
  performance.mark("entrada:cena");
  // troca: cenário do jogo (a portaria da camada `hotel` monta ao lado e entra na cena quando fica pronta)
  // sem placa de vídeo (SwiftShader, llvmpipe) a sala custaria segundos por quadro: o monitor fica no escuro (`?q=` força)
  const room = createPortaria(renderer, { deskY: DESK_Y, glassY: GLASS_Y, samples: software && !fixed ? 0 : 4, signal: ac.signal, skip: software && !fixed });
  S.scene.add(room.quad, room.lamp, room.lamp.target);
  let open = 0; // quanto o recuo do "jogar" já abriu o plano (a exposição da sala e a lâmpada sobre o monitor seguem)
  dropRoom = () => room.dispose();
  S.monitor.head.add(glass.mesh);
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.01, 30);
  const post = createPost(renderer, S.scene, camera, { samples: software && !fixed ? 0 : 4 });

  // hora local: o céu da janela, a cor da luz fria
  glass.u.skyTop.value.set(...hour.top);
  glass.u.skyLow.value.set(...hour.low);
  glass.u.skyLamp.value.set(...hour.lamp);
  // troca: cenário do jogo (a janela e o facho do saguão antigo saíram; a hora local segue no reflexo do vidro)
  S.dustU.cold.value.set(0.55, 0.62, 0.8);
  S.lights.keyLight.color.set(hour.key);
  const REFL = 9 * hour.refl;

  /* enquadramento: o vidro manda; em retrato o monitor cabe na largura e sobra balcão e saguão */
  const base = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, dist: 0.56 };
  function layout() {
    W = innerWidth;
    H = innerHeight;
    const aspect = W / H;
    base.fov = portrait() ? 36 : 30;
    const tan = Math.tan(rad(base.fov / 2));
    const visH = Math.max(GH / 0.7, Math.min(0.44, 0.36 + (aspect - 0.45) * 0.3) / aspect);
    base.dist = visH / (2 * tan);
    const lift = portrait() ? 0.07 * base.dist : 0.012;
    base.look.set(0, GLASS_Y - (portrait() ? 0.085 : 0.027), 0);
    base.pos.set(0, base.look.y + lift, base.dist);
    camera.aspect = aspect;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    post.setSize(W, H, dpr);
    room.setSize(W * dpr, H * dpr); // troca: cenário do jogo
    const pxW = (GW / (visH * aspect)) * W * dpr;
    glass.u.triads.value = clamp(pxW / 3.3, 170, 560);
    glass.u.lines.value = clamp(((GH / visH) * H * dpr) / 3.1, 140, 400);
    S.dustU.px.value = (H * dpr) / (2 * tan);
    os.setCompact(portrait());
  }
  layout();
  addEventListener("resize", layout, sig);

  /* ponteiro: move a cabeça e leva o cursor do sistema por dentro do vidro */
  const ptr = { x: 0, y: 0, nx: 0, ny: 0, on: false, touch: coarse };
  const headPos = { x: 0, y: 0 };
  addEventListener("pointermove", (e) => {
    ptr.x = (e.clientX / W) * 2 - 1;
    ptr.y = -((e.clientY / H) * 2 - 1);
    ptr.on = true;
    ptr.touch = e.pointerType === "touch";
  }, sig);
  addEventListener("pointerdown", (e) => {
    ptr.x = (e.clientX / W) * 2 - 1;
    ptr.y = -((e.clientY / H) * 2 - 1);
    ptr.on = true;
    ptr.touch = e.pointerType === "touch";
    if (os.booting && !buttons.includes(e.target) && e.target !== som) os.skipBoot();
  }, sig);
  document.addEventListener("pointerleave", () => (ptr.on = false), sig);
  const ray = new THREE.Raycaster();
  const v2 = new THREE.Vector2();
  const tmp = new THREE.Vector3();

  function select(i, viaKey) {
    if (state.mode !== "menu") return;
    if (os.select(i, viaKey)) audio.tick();
  }

  let solto = false;
  function placeButtons() {
    if (!solto) return;
    const rects = os.rects();
    rects.forEach((r, i) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) {
        glass.mesh.localToWorld(osToGlass(x, y, OSW, OSH, tmp)).project(camera);
        const sx = (tmp.x * 0.5 + 0.5) * W;
        const sy = (-tmp.y * 0.5 + 0.5) * H;
        x0 = Math.min(x0, sx);
        x1 = Math.max(x1, sx);
        y0 = Math.min(y0, sy);
        y1 = Math.max(y1, sy);
      }
      const s = buttons[i].style;
      s.left = `${x0.toFixed(1)}px`;
      s.top = `${y0.toFixed(1)}px`;
      s.width = `${(x1 - x0).toFixed(1)}px`;
      s.height = `${(y1 - y0).toFixed(1)}px`;
    });
  }

  /* relâmpago raro: clareia a janela, derruba a tensão por um instante */
  let flashAt = -99;
  let nextFlash = 9 + Math.random() * 5;
  const flashEnv = (t) => (t < 0 ? 0 : t < 0.07 ? 1 : t < 0.13 ? 0.22 : t < 0.24 ? 0.8 : 0.8 * Math.exp(-(t - 0.24) * 7));

  /* mariposa: vem pela luz, pousa no vidro, foge do cursor */
  const moth = { mode: "away", t: 0, next: 13 + Math.random() * 6, from: new THREE.Vector3(), to: new THREE.Vector3(), spot: { x: 0, y: 0 }, head: 0, stay: 0, since: 0 };
  function mothStep(now, dt, cursor) {
    const m = S.moth;
    const wob = (k) => tmp.set(Math.sin(now * 13) * 0.022 + Math.sin(now * 5.1) * 0.02, Math.sin(now * 17 + 1) * 0.02, Math.abs(Math.sin(now * 9)) * 0.03).multiplyScalar(k);
    let flap = 0.1;
    if (moth.mode === "away") {
      if (now > moth.next && state.mode === "menu" && !reduced && !os.booting) {
        const c = portrait();
        moth.spot.x = c ? 200 + Math.random() * 620 : 600 + Math.random() * 330;
        moth.spot.y = c ? 80 + Math.random() * 180 : 130 + Math.random() * 480;
        osToGlass(moth.spot.x, moth.spot.y, OSW, OSH, moth.to).z += 0.0016;
        const side = Math.random() < 0.6 ? 1 : -1;
        moth.from.set(side * (0.36 + Math.random() * 0.1), 0.05 + Math.random() * 0.2, 0.2 + Math.random() * 0.2);
        moth.head = (Math.random() - 0.5) * 1.6;
        moth.mode = "in";
        moth.t = 0;
        m.visible = true;
      }
      return;
    }
    if (moth.mode === "in") {
      moth.t += dt / 2.1;
      const e = smooth(moth.t);
      m.position.lerpVectors(moth.from, moth.to, e).add(wob(1 - e));
      m.rotation.set(0, 0, moth.head * e + Math.sin(now * 7) * 0.6 * (1 - e));
      flap = Math.sin(now * 58) * 1.15 * (1 - e * e) + 0.1;
      if (moth.t >= 1) {
        moth.mode = "on";
        moth.since = now;
        moth.stay = 10 + Math.random() * 14;
        os.log("mariposa na tela");
        audio.tap();
      }
    } else if (moth.mode === "on") {
      const tw = Math.max(0, Math.sin(now * 0.9 + moth.head * 5)) ** 12;
      flap = 0.1 + tw * 0.5 * Math.abs(Math.sin(now * 30));
      const walk = Math.max(0, Math.sin(now * 0.37)) ** 6 * 0.004 * dt;
      moth.to.x -= Math.sin(moth.head) * walk;
      moth.to.y += Math.cos(moth.head) * walk;
      m.position.copy(moth.to);
      m.rotation.set(0, 0, moth.head);
      const near = cursor && Math.hypot(cursor.x - moth.spot.x, cursor.y - moth.spot.y) < 70;
      if (near || now - moth.since > moth.stay || state.mode !== "menu" || now - flashAt < 0.1) {
        moth.mode = "out";
        moth.t = 0;
        moth.from.copy(moth.to);
        moth.to.set((moth.to.x > 0 ? 1 : -1) * 0.45, 0.25 + Math.random() * 0.1, 0.3);
        audio.flutter();
      }
    } else {
      moth.t += dt / 1.2;
      const e = clamp(moth.t) ** 2;
      m.position.lerpVectors(moth.from, moth.to, e).add(wob(Math.min(1, moth.t * 3)));
      m.rotation.set(0, 0, moth.head + Math.sin(now * 9) * 0.5);
      flap = Math.sin(now * 58) * 1.15 + 0.1;
      if (moth.t >= 1) {
        moth.mode = "away";
        m.visible = false;
        moth.next = now + 22 + Math.random() * 36;
      }
    }
    S.wings[0].rotation.y = -flap;
    S.wings[1].rotation.y = flap;
  }

  /* laço */
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const a3 = new THREE.Vector3();
  const b3 = new THREE.Vector3();
  let t0 = performance.now() / 1000;
  let last = t0;
  let frames = 0;
  let powerAt = 1e9;
  let slow = 0;
  let counted = 0;
  let wakeAt = 0;
  let lastGust = 0;
  let phosAt = t0;
  const diveFrom = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

  function tick() {
    if (dead) return;
    raf = requestAnimationFrame(tick);
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, now - last);
    last = now;
    const t = now - t0;
    if ((state.mode === "site" || state.mode === "jogo") && now - state.at > 1.2) return; // o site (ou a logo) cobre tudo: não desenha; troca: na logo a placa fica para o jogo que carrega por baixo
    frames++;
    if (frames === 1) performance.mark("entrada:quadro1");
    if (frames === 3) {
      performance.mark("entrada:vivo");
      powerAt = now + 0.25;
      os.begin(reduced);
      body.dataset.fase = "vivo";
      later(() => ((body.dataset.solto = "1"), (solto = true)), reduced ? 350 : 1050);
      state.live = true;
      if (!reduced) later(() => audio.boot(), 250);
    }

    /* tempo e vento */
    const gust = reduced ? 0 : Math.max(0, Math.sin(t * 0.29) * Math.sin(t * 0.113 + 1)) ** 3;
    if (now - lastGust > 0.3) (lastGust = now), audio.gust(gust);
    if (!reduced && t > nextFlash && state.mode === "menu" && hour.id !== 2) {
      flashAt = now;
      nextFlash = t + 22 + Math.random() * 30;
      audio.thunder(0.7 + Math.random() * 1.2);
      later(() => os.log("queda de tensão: 0,2 s"), 500);
    }
    const flash = flashEnv(now - flashAt);

    /* câmera */
    const follow = 1 - Math.exp(-dt * 3.2);
    const tx = reduced || !ptr.on ? 0 : ptr.x;
    const ty = reduced || !ptr.on ? 0 : ptr.y;
    headPos.x += (tx - headPos.x) * follow;
    headPos.y += (ty - headPos.y) * follow;
    const breath = reduced ? 0 : 1;
    const amp = base.dist / 0.56;
    camPos.copy(base.pos);
    camPos.x += (headPos.x * 0.032 + Math.sin(t * 0.21) * 0.004 * breath) * amp;
    camPos.y += (headPos.y * 0.024 + Math.sin(t * 0.33 + 1) * 0.0025 * breath) * amp;
    camPos.z += Math.sin(t * 0.17) * 0.004 * breath * amp;
    camLook.copy(base.look);
    camLook.x += headPos.x * 0.007;
    camLook.y += headPos.y * 0.005;
    let fov = base.fov;
    let zoom = 0;
    let burst = 0;
    let fade = 1;
    let focus = base.dist;
    let aperture = portrait() ? 0.014 : 0.03;
    let ab = 0.012;
    const k0 = (now - state.at) / SLOW;
    if (state.mode === "dive" && !reduced) {
      const k = clamp(k0 / 1.6);
      const e = k * k * k * (0.4 + 0.6 * k);
      const r = os.rects()[0];
      glass.mesh.localToWorld(osToGlass(r.x + r.w * 0.45, r.y + r.h * 0.5, OSW, OSH, a3));
      b3.copy(a3).multiplyScalar(0.75).setY(a3.y);
      b3.z += 0.028;
      camPos.lerpVectors(diveFrom.pos, b3, e);
      a3.z -= 0.2;
      camLook.lerpVectors(diveFrom.look, a3, smooth(k * 1.4));
      fov = base.fov + 26 * e;
      zoom = 0.02 + 0.5 * k * k;
      burst = smooth((k - 0.7) / 0.3);
      ab = 0.012 + 0.2 * k * k;
      aperture *= 1 - k;
      focus = camPos.z;
      if (k >= 1) finish(0), (state.at = now);
    } else if (state.mode === "pull" && !reduced) {
      const k = inOut((k0 - 0.55) / 3.6);
      open = k; // troca: cenário do jogo
      const p = portrait();
      a3.set(p ? 0.1 : 0.3, GLASS_Y + 0.42, Math.max(1.3, base.dist + 0.3));
      b3.set(p ? 0.25 : 0.5, 1.66, 2.03);
      // curva de três pontos: sai de trás, sobe, abre
      const u = 1 - k;
      camPos.set(u * u * diveFrom.pos.x + 2 * u * k * a3.x + k * k * b3.x, u * u * diveFrom.pos.y + 2 * u * k * a3.y + k * k * b3.y, u * u * diveFrom.pos.z + 2 * u * k * a3.z + k * k * b3.z);
      a3.set(p ? -0.55 : -0.02, 1.1, -1.6);
      camLook.lerpVectors(diveFrom.look, a3, k);
      fov = base.fov + (p ? 30 : 13) * k;
      const far = camPos.distanceTo(base.look);
      focus = far + (3.4 - far) * smooth((k - 0.55) / 0.45);
      aperture *= 1 - 0.9 * smooth(k * 2.2);
      fade = 1 - smooth((k0 - 3.5) / 1.1);
      if (k0 > 4.7) finish(1), (state.at = now);
    } else if ((state.mode === "dive" || state.mode === "pull") && reduced) {
      fade = 1 - smooth(k0 / 0.45);
      if (k0 > 0.5) finish(state.mode === "dive" ? 0 : 1), (state.at = now);
    } else if (state.mode === "site") {
      burst = 1;
    } else if (state.mode === "jogo") {
      fade = 0;
    } else {
      fade = smooth((now - wakeAt) / 0.6);
      open = 0; // troca: cenário do jogo
      diveFrom.pos.copy(camPos);
      diveFrom.look.copy(camLook);
    }
    camera.position.copy(camPos);
    camera.fov = fov;
    camera.lookAt(camLook);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    /* cursor do sistema e escolha pelo ponteiro */
    let cur = null;
    if (state.mode === "menu" && ptr.on) {
      ray.setFromCamera(v2.set(ptr.x, ptr.y), camera);
      const hit = ray.intersectObject(glass.mesh, false)[0];
      const p = hit && uvToOs(hit.uv, OSW, OSH);
      if (p && p.inside) {
        cur = p;
        os.setCursor(p.x, p.y, !ptr.touch);
        const i = os.hit(p.x, p.y);
        if (i >= 0 && !ptr.touch) select(i, false);
      } else os.setCursor(0, 0, false);
      canvas.style.cursor = p && p.inside ? "none" : "";
    } else os.setCursor(0, 0, false);

    /* tubo */
    if (os.frame(now)) osTex.needsUpdate = true;
    phos.render(now - phosAt, reduced);
    phosAt = now;
    const u = glass.u;
    u.tPhos.value = phos.texture;
    u.time.value = t;
    u.power.value = reduced ? clamp((now - powerAt) / 0.2) : clamp((now - powerAt) / 0.85);
    u.flick.value = reduced ? 0 : 1;
    u.glitch.value = reduced ? 0 : flash * (now - flashAt < 0.35 ? 1 : 0);
    u.flash.value = flash;
    u.gust.value = gust;
    u.reflK.value = REFL;
    u.burst.value = state.mode === "dive" ? burst * 0.6 : 0;
    const lit = u.power.value * (1 - u.glitch.value * 0.4);
    S.lights.screenLight.intensity = 0.75 * lit;
    S.lights.lipLight.intensity = 0.03 * lit;
    S.lights.keyLight.intensity = 3.4 * hour.keyK * (1 + flash * 22);
    S.dustU.time.value = reduced ? 3 : t;
    S.dustU.lit.value = lit;
    S.dustU.focus.value = focus;
    S.dustU.flash.value = flash;
    mothStep(now, dt, cur);
    placeButtons();

    /* lente */
    post.lens.focus.value = focus;
    post.lens.aperture.value = aperture;
    post.lens.zoom.value = zoom;
    if (state.mode === "dive") {
      const r = os.rects()[0];
      glass.mesh.localToWorld(osToGlass(r.x + r.w * 0.45, r.y + r.h * 0.5, OSW, OSH, tmp)).project(camera);
      post.lens.center.value.set(clamp(tmp.x * 0.5 + 0.5, 0.2, 0.8), clamp(tmp.y * 0.5 + 0.5, 0.2, 0.8));
    }
    post.look.time.value = t;
    post.look.ab.value = ab;
    post.look.burst.value = burst;
    post.look.fade.value = fade;
    post.look.grain.value = reduced ? 0.015 : 0.035;
    room.render(camera, { t, lit, flash, reduced, open }); // troca: cenário do jogo
    post.render();

    /* se a máquina não segura, baixa a resolução uma vez ou duas */
    if (!fixed && frames > 40 && state.mode === "menu") {
      counted++;
      if (dt > 0.024) slow++;
      if (counted >= 90) {
        if (slow > 45 && dpr > 0.7) (dpr = Math.max(0.7, dpr * 0.8)), layout();
        counted = slow = 0;
      }
    }
  }

  world = {
    get sel() {
      return os.sel;
    },
    select,
    wake: () => os.skipBoot(),
    go(i) {
      os.press(i);
      state.mode = i === 0 ? "dive" : "pull";
      state.at = performance.now() / 1000;
      canvas.style.cursor = "";
      if (!reduced) i === 0 ? audio.dive() : later(() => audio.pull(), 500);
    },
    reset() {
      os.reset();
      wakeAt = performance.now() / 1000;
      last = wakeAt;
    },
  };
  if (q.has("debug")) window.__tela = { room, state, os, glass, S, camera, post, moth, flashNow: () => (flashAt = performance.now() / 1000), mothNow: () => (moth.next = 0), gpu, get dpr() { return dpr; } };
  tick();
}

const fonts = ['300 80px "Barlow Condensed"', '400 20px "Barlow Condensed"', '500 20px "Barlow Condensed"', '600 20px "Barlow Condensed"', '400 96px "Instrument Serif"', '400 13px "JetBrains Mono"', '500 13px "JetBrains Mono"', '600 46px "Caveat"'];
if (q.has("leve")) body.dataset.fase = "sem3d";
else Promise.race([Promise.all(fonts.map((f) => document.fonts.load(f, "ÁÇã 0123"))).catch(() => {}), new Promise((r) => setTimeout(r, 1600))]).then(() => {
  if (dead) return;
  performance.mark("entrada:fontes");
  try {
    start();
    performance.mark("entrada:montado");
  } catch (e) {
    console.error(e);
  }
});

return {
  back,
  get mode() {
    return state.mode;
  },
  dispose() {
    if (dead) return;
    dead = true;
    ac.abort();
    cancelAnimationFrame(raf);
    audio.close();
    delete window.__tela;
    dropRoom?.(); // troca: cenário do jogo
    try {
      renderer?.dispose(); // sem forceContextLoss: o canvas é do React e reabre (comando `entrada`) no mesmo contexto
    } catch {}
  },
};
}
