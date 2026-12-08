// A portaria: o monitor de tubo sobre o balcão, o saguão escuro atrás dele e as coisas vivas
// (poeira na luz da tela, mariposa). Tudo é código: geometria e texturas em canvas.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GW, GH, glassZ, BACK } from "./crt.js";

export const DESK_Y = 0.76;
export const GLASS_Y = DESK_Y + 0.214;
const ZF = 0.014; // frente da moldura
const FR = { x0: -0.207, x1: 0.207, y0: -0.176, y1: 0.158 };

const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);
const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
};
const tex = (c, srgb = true) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

/* ---------- plástico bege de 2005: amarelado por cima, encardido onde a mão pega ---------- */
function plastic() {
  const S = 1024;
  const [c, g] = canvas(S * 2, S * 2);
  const [cr, gr] = canvas(S * 2, S * 2);
  g.scale(2, 2);
  gr.scale(2, 2);
  const r = rng(11);
  const X = (x) => ((x - FR.x0) / (FR.x1 - FR.x0)) * S;
  const Y = (y) => (1 - (y - FR.y0) / (FR.y1 - FR.y0)) * S;
  g.fillStyle = "#c4b58e";
  g.fillRect(0, 0, S, S);
  gr.fillStyle = "#8a8a8a";
  gr.fillRect(0, 0, S, S);
  // amarelado desigual: mais em cima e do lado da janela
  const yl = g.createLinearGradient(0, 0, S * 0.3, S);
  yl.addColorStop(0, "rgba(170,128,44,.7)");
  yl.addColorStop(0.55, "rgba(172,138,60,.36)");
  yl.addColorStop(1, "rgba(150,128,80,.1)");
  g.fillStyle = yl;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) {
    const x = r() * S;
    const y = r() * S;
    const rad = 40 + r() * 170;
    const gd = g.createRadialGradient(x, y, 0, x, y, rad);
    gd.addColorStop(0, r() < 0.6 ? "rgba(160,120,40,.13)" : "rgba(60,50,34,.12)");
    gd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // granulado do molde
  for (let i = 0; i < 52000; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(255,250,230,.05)" : "rgba(40,30,16,.06)";
    g.fillRect(r() * S, r() * S, 1.4, 1.4);
    if (i % 3 === 0) {
      gr.fillStyle = `rgba(${r() < 0.5 ? 255 : 0},${r() < 0.5 ? 255 : 0},${r() < 0.5 ? 255 : 0},.1)`;
      gr.fillRect(r() * S, r() * S, 2, 2);
    }
  }
  // encardido em volta da tela (dedos, pó colado) e no queixo, perto dos botões
  const hx = X(GW / 2 + 0.012) - X(0);
  const hy = Y(0) - Y(GH / 2 + 0.012);
  const cx = X(0);
  const cy = Y(0);
  for (let k = 0; k < 26; k++) {
    g.strokeStyle = `rgba(48,36,20,${0.03 + k * 0.0022})`;
    g.lineWidth = 60 - k * 2.2;
    g.strokeRect(cx - hx, cy - hy, hx * 2, hy * 2);
  }
  for (let i = 0; i < 70; i++) {
    const x = X(0.02 + r() * 0.15);
    const y = Y(-0.148 + (r() - 0.5) * 0.03);
    const gd = g.createRadialGradient(x, y, 0, x, y, 10 + r() * 26);
    gd.addColorStop(0, "rgba(52,38,20,.14)");
    gd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gd;
    g.fillRect(x - 40, y - 40, 80, 80);
    gr.fillStyle = "rgba(40,40,40,.12)";
    gr.beginPath();
    gr.arc(x, y, 14, 0, 7);
    gr.fill();
  }
  // escorrido de quando passaram pano molhado, um só, do canto de cima
  for (let i = 0; i < 5; i++) {
    const x = X(-0.18 + i * 0.006 + r() * 0.004);
    const gd = g.createLinearGradient(0, Y(0.15), 0, Y(0.15) + 140 + r() * 180);
    gd.addColorStop(0, "rgba(60,46,26,.2)");
    gd.addColorStop(1, "rgba(60,46,26,0)");
    g.fillStyle = gd;
    g.fillRect(x, Y(0.15), 3 + r() * 4, 340);
  }
  // riscos
  g.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const x = r() * S;
    const y = r() * S;
    g.strokeStyle = r() < 0.5 ? "rgba(255,250,235,.16)" : "rgba(40,30,18,.2)";
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 26);
    g.stroke();
  }
  // marca em baixo-relevo e letreiros dos botões
  g.textBaseline = "middle";
  g.font = '600 30px "Barlow Condensed","Arial Narrow",sans-serif';
  if ("letterSpacing" in g) g.letterSpacing = "0.32em";
  g.fillStyle = "rgba(255,250,232,.5)";
  g.fillText("CRIPTA", X(-0.168) + 1, Y(-0.149) + 1.5);
  g.fillStyle = "rgba(74,62,42,.9)";
  g.fillText("CRIPTA", X(-0.168), Y(-0.149));
  g.font = '500 15px "Barlow Condensed","Arial Narrow",sans-serif';
  if ("letterSpacing" in g) g.letterSpacing = "0.2em";
  g.fillStyle = "rgba(74,62,42,.75)";
  g.fillText("TUBO 15 · MOD. A-2005", X(-0.168), Y(-0.1625));
  g.font = '500 12px "Barlow Condensed","Arial Narrow",sans-serif';
  g.textAlign = "center";
  ["MENU", "−", "+", "AUTO"].forEach((s, i) => g.fillText(s, X(0.03 + i * 0.025), Y(-0.1335)));
  // etiqueta de patrimônio, torta, com o canto levantando
  g.save();
  g.translate(X(0.118), Y(0.139));
  g.rotate(-0.035);
  g.fillStyle = "#d9d6c6";
  g.fillRect(0, -17, 150, 34);
  g.fillStyle = "rgba(90,70,30,.18)";
  g.fillRect(0, -17, 150, 34);
  g.fillStyle = "#23201a";
  g.textAlign = "left";
  g.font = '500 10px "JetBrains Mono",monospace';
  if ("letterSpacing" in g) g.letterSpacing = "0.08em";
  g.fillText("HOTEL DAS ÁGUAS", 8, -8);
  g.fillText("PATRIMÔNIO  HA-0031", 8, 3);
  for (let i = 0; i < 44; i++) g.fillRect(8 + i * 3, 9, r() < 0.5 ? 1 : 2, 6);
  g.restore();
  gr.fillStyle = "rgba(210,210,210,.5)";
  gr.fillRect(X(0.118), Y(0.139) - 17, 150, 34);
  const map = tex(c);
  const rough = tex(cr, false);
  return new THREE.MeshStandardMaterial({ map, roughnessMap: rough, bumpMap: rough, bumpScale: 0.25, roughness: 0.92, metalness: 0, envMapIntensity: 0.5 });
}

function loop(hw, hh, rad, seg = 9) {
  const pts = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]])
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + i / seg) * Math.PI) / 2;
      pts.push([sx * (hw - rad) + Math.cos(a) * rad, sy * (hh - rad) + Math.sin(a) * rad]);
    }
  return pts;
}
const frameUv = (geo) => {
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - FR.x0) / (FR.x1 - FR.x0), (p.getY(i) - FR.y0) / (FR.y1 - FR.y0));
  return geo;
};

// troca: cenário do jogo (a madeira do balcão antigo saiu com ele)

function buildMonitor(plasticMat) {
  const group = new THREE.Group();
  const head = new THREE.Group();
  group.add(head);
  const add = (geo, mat, parent = head) => {
    const m = new THREE.Mesh(geo, mat);
    parent.add(m);
    return m;
  };
  // moldura da frente, com o vão da tela
  const shape = new THREE.Shape();
  const out = loop((FR.x1 - FR.x0) / 2, (FR.y1 - FR.y0) / 2, 0.02);
  const oy = (FR.y1 + FR.y0) / 2;
  out.forEach(([x, y], i) => (i ? shape.lineTo(x, y + oy) : shape.moveTo(x, y + oy)));
  const HB = [GW / 2 + 0.0125, GH / 2 + 0.0125, 0.021];
  const hole = new THREE.Path();
  loop(...HB)
    .reverse()
    .forEach(([x, y], i) => (i ? hole.lineTo(x, y) : hole.moveTo(x, y)));
  shape.holes.push(hole);
  const frame = frameUv(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.0045, bevelThickness: 0.0045, bevelSegments: 4, curveSegments: 1 }));
  frame.translate(0, 0, ZF - 0.0545);
  add(frame, plasticMat);
  // o funil até o vidro: acompanha a calota
  const A = loop(GW / 2 + 0.0005, GH / 2 + 0.0005, 0.013);
  const B = loop(HB[0] + 0.0046, HB[1] + 0.0046, HB[2] + 0.004);
  const pos = [];
  const idx = [];
  const n = A.length;
  for (let i = 0; i < n; i++) {
    pos.push(A[i][0], A[i][1], glassZ(A[i][0], A[i][1]) + 0.0012, B[i][0], B[i][1], ZF - 0.0042);
    const j = (i + 1) % n;
    idx.push(i * 2, i * 2 + 1, j * 2, j * 2, i * 2 + 1, j * 2 + 1);
  }
  const lip = new THREE.BufferGeometry();
  lip.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  lip.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(n * 4).fill(0), 2));
  lip.setIndex(idx);
  lip.computeVertexNormals();
  frameUv(lip);
  const lipMat = plasticMat.clone();
  lipMat.color.set("#9d9684");
  lipMat.side = THREE.DoubleSide;
  add(lip, lipMat);
  // corpo afunilando para trás
  const body = new THREE.BoxGeometry(FR.x1 - FR.x0 - 0.012, FR.y1 - FR.y0 - 0.012, 0.33, 6, 6, 6);
  const bp = body.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const k = 1 - 0.36 * Math.max(0, (0.165 - bp.getZ(i)) / 0.33) ** 1.4;
    bp.setX(i, bp.getX(i) * k);
    bp.setY(i, bp.getY(i) * k + oy);
  }
  body.translate(0, 0, ZF - 0.05 - 0.165);
  body.computeVertexNormals();
  add(body, new THREE.MeshStandardMaterial({ color: "#a59c82", roughness: 0.9 }));
  // botões e a luz de ligado
  const btn = new THREE.MeshStandardMaterial({ color: "#b3a98c", roughness: 0.7 });
  for (let i = 0; i < 4; i++) add(new RoundedBoxGeometry(0.014, 0.0065, 0.004, 2, 0.0018), btn).position.set(0.03 + i * 0.025, -0.1475, ZF + 0.0012);
  const power = add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.004, 28), btn);
  power.rotation.x = Math.PI / 2;
  power.position.set(0.158, -0.1475, ZF + 0.0012);
  const led = add(new THREE.SphereGeometry(0.0026, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3.2, 0.6) }));
  led.position.set(0.134, -0.1475, ZF + 0.001);
  // bilhete colado na moldura
  const [nc, ng] = canvas(256, 256);
  ng.fillStyle = "#d8c65a";
  ng.fillRect(0, 0, 256, 256);
  const sh = ng.createLinearGradient(0, 0, 0, 256);
  sh.addColorStop(0, "rgba(120,96,20,.28)");
  sh.addColorStop(0.2, "rgba(0,0,0,0)");
  sh.addColorStop(1, "rgba(90,70,10,.2)");
  ng.fillStyle = sh;
  ng.fillRect(0, 0, 256, 256);
  ng.fillStyle = "#2a2440";
  ng.font = '600 46px "Caveat","Segoe Script","Comic Sans MS",cursive';
  ng.save();
  ng.rotate(-0.05);
  ["não atender", "o 207", "depois das 3"].forEach((s, i) => ng.fillText(s, 16, 84 + i * 56));
  ng.restore();
  const noteGeo = new THREE.PlaneGeometry(0.044, 0.044, 1, 8);
  const np = noteGeo.attributes.position;
  for (let i = 0; i < np.count; i++) {
    const v = 0.5 - np.getY(i) / 0.044;
    np.setZ(i, v * v * 0.007);
  }
  noteGeo.computeVertexNormals();
  const noteTex = tex(nc);
  const note = add(noteGeo, new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.95, side: THREE.DoubleSide }));
  note.position.set(-0.185, -0.105, ZF + 0.0012);
  note.rotation.z = 0.07;
  // pé giratório
  const dark = new THREE.MeshStandardMaterial({ color: "#8f8770", roughness: 0.85 });
  const neck = add(new THREE.CylinderGeometry(0.058, 0.07, 0.03, 40), dark, group);
  neck.position.set(0, -0.19, -0.1);
  const base = add(new THREE.LatheGeometry([[0, 0.012], [0.11, 0.012], [0.128, 0.008], [0.134, 0], [0, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 56), dark, group);
  base.position.set(0, -0.214, -0.1);
  head.rotation.x = -0.035;
  return { group, head, led, noteTex };
}

// troca: cenário do jogo (o teclado é o do balcão do jogo)

export function buildScene(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#020203");
  scene.fog = new THREE.FogExp2("#05060a", 0.05);
  const r = rng(31);
  /* ---------- ambiente para reflexo: janela fria atrás, lâmpada quente na frente ---------- */
  {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.BoxGeometry(8, 5, 8), new THREE.MeshBasicMaterial({ color: "#040405", side: THREE.BackSide })));
    const pane = (color, k, w, h, pos) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    pane("#7ea2dc", 5, 1, 1.4, [1, 0.6, 3.5]);
    pane("#ffb070", 9, 0.4, 0.4, [1.6, 0.9, -3]);
    pane("#cfd8ff", 3, 0.9, 0.7, [0, 0, 0.9]);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.04).texture;
    scene.environmentIntensity = 0.16;
    pm.dispose();
  }

  /* ---------- monitor ---------- */
  const plasticMat = plastic();
  const monitor = buildMonitor(plasticMat);
  monitor.group.position.set(0, GLASS_Y, 0);
  scene.add(monitor.group);

  // troca: cenário do jogo
  // O balcão, os objetos do tampo e o saguão do artefato saíram: em volta do monitor entra a portaria do jogo
  // (camada `hotel`), montada em `portaria.ts` e trazida para esta cena por um plano de tela cheia (cor + profundidade).
  // Ficam aqui só o monitor e o que é dele: as luzes do canto, a poeira e a mariposa.

  /* ---------- luzes do canto de quem trabalha ---------- */
  scene.add(new THREE.HemisphereLight("#2a3550", "#1a120c", 0.16));
  // a luz quente do saguão que volta da parede, por cima do ombro esquerdo
  const warm = new THREE.PointLight("#ffb070", 0.62, 4.5, 2);
  warm.position.set(-0.95, 1.55, 0.85);
  scene.add(warm);
  // a tela ilumina o que está na frente dela
  const screenLight = new THREE.SpotLight("#cdd8ff", 1.2, 2.6, 1.25, 1, 1.6);
  screenLight.position.set(0, GLASS_Y, 0.02);
  screenLight.target.position.set(0, GLASS_Y - 0.25, 1);
  scene.add(screenLight, screenLight.target);
  const lipLight = new THREE.PointLight("#cdd8ff", 0.022, 0.5, 2);
  lipLight.position.set(0, GLASS_Y, 0.07);
  scene.add(lipLight);
  // a janela de trás: luz fria com a sombra das travessas
  const [cc, cg] = canvas(256, 256);
  cg.fillStyle = "#000";
  cg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
    const gd = cg.createLinearGradient(0, 30 + j * 68, 0, 92 + j * 68);
    gd.addColorStop(0, "#fff");
    gd.addColorStop(1, i === 0 ? "#777" : "#ddd");
    cg.fillStyle = gd;
    cg.fillRect(48 + i * 84, 30 + j * 68, 76, 60);
  }
  const cookie = tex(cc);
  const keyLight = new THREE.SpotLight("#6f93d6", 1, 6, 0.3, 0.6, 1.2);
  keyLight.map = cookie;
  keyLight.position.set(BACK.cx + 0.25, BACK.cy + 0.25, BACK.z - 0.1);
  keyLight.target.position.set(-0.12, GLASS_Y - 0.08, 0);
  scene.add(keyLight, keyLight.target);
  // troca: cenário do jogo (a luz da janela do saguão antigo saiu com ele; o luar da portaria é do jogo)

  /* ---------- poeira no ar, acesa pela tela ---------- */
  const N = 340;
  const dp = new Float32Array(N * 3);
  const ds = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    dp.set([(r() - 0.5) * 0.7, (r() - 0.5) * 0.46, 0.015 + r() ** 1.5 * 0.6], i * 3);
    ds.set([r() * 6.28, 0.4 + r(), 0.5 + r() * 1.5, r()], i * 4);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dp, 3));
  dustGeo.setAttribute("seed", new THREE.BufferAttribute(ds, 4));
  const dustU = { time: { value: 0 }, px: { value: 900 }, lit: { value: 1 }, focus: { value: 0.56 }, cold: { value: new THREE.Vector3(0.4, 0.5, 0.7) }, flash: { value: 0 } };
  const dust = new THREE.Points(
    dustGeo,
    new THREE.ShaderMaterial({
      uniforms: dustU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 seed; uniform float time, px, lit, focus, flash; varying float vA; varying float vSoft;
        void main(){ vec3 p = position; float t = time * seed.y * .22;
          p.x += sin(t + seed.x) * .035 + sin(t * 2.3 + seed.x * 3.) * .008 + time * .004 * (seed.w - .3);
          p.y += cos(t * .8 + seed.x * 2.) * .03 - time * .0035 * seed.z;
          p.z += sin(t * .6 + seed.x * 5.) * .03;
          p.x = mod(p.x + .35, .7) - .35; p.y = mod(p.y + .23, .46) - .23;
          vec4 mv = modelViewMatrix * vec4(p, 1.); float d = -mv.z;
          float coc = abs(d - focus) / max(d, .04);
          float size = (.0009 + .0006 * seed.w) / max(d, .04) * px * (1. + coc * 9.);
          gl_PointSize = clamp(size, 1., 46.);
          float near = 1. / (1. + pow(p.z / .16, 2.));
          float edge = smoothstep(.35, .27, abs(p.x)) * smoothstep(.23, .17, abs(p.y));
          vA = (near * lit * (.5 + .5 * sin(time * seed.z + seed.x * 9.)) + flash * .6 + .02) * edge / (1. + coc * coc * 60.) * smoothstep(.02, .09, d);
          vSoft = coc; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: "uniform vec3 cold; varying float vA; varying float vSoft; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., mix(.2, .82, clamp(vSoft * 4., 0., 1.)), d); gl_FragColor = vec4(cold * a * vA * mix(1.3, .55, clamp(vSoft * 3., 0., 1.)), 1.); }",
    }),
  );
  dust.frustumCulled = false;
  monitor.head.add(dust);

  /* ---------- mariposa ---------- */
  const [mc, mg] = canvas(128, 128);
  {
    const grad = mg.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, "#1c1712");
    grad.addColorStop(0.5, "#2c241a");
    grad.addColorStop(1, "#15110d");
    mg.fillStyle = grad;
    mg.beginPath(); // asa de cima
    mg.moveTo(2, 58);
    mg.bezierCurveTo(30, 20, 84, 4, 124, 14);
    mg.bezierCurveTo(118, 44, 92, 70, 54, 76);
    mg.bezierCurveTo(30, 78, 10, 72, 2, 66);
    mg.fill();
    mg.beginPath(); // asa de baixo
    mg.moveTo(2, 62);
    mg.bezierCurveTo(40, 74, 76, 86, 80, 108);
    mg.bezierCurveTo(60, 126, 22, 116, 4, 82);
    mg.fill();
    mg.globalCompositeOperation = "source-atop";
    mg.strokeStyle = "rgba(120,104,76,.5)";
    mg.lineWidth = 3;
    for (const k of [0.45, 0.7, 0.88]) {
      mg.beginPath();
      mg.moveTo(124 * k, 0);
      mg.quadraticCurveTo(124 * k - 26, 60, 124 * k - 50, 128);
      mg.stroke();
    }
    mg.fillStyle = "rgba(150,130,96,.55)";
    mg.beginPath();
    mg.arc(78, 36, 6, 0, 7);
    mg.fill();
  }
  const wingTex = tex(mc);
  wingTex.wrapS = wingTex.wrapT = THREE.ClampToEdgeWrapping;
  const wingMat = new THREE.MeshBasicMaterial({ map: wingTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, color: "#b4aa98", fog: false });
  const wingGeo = new THREE.PlaneGeometry(0.024, 0.024);
  wingGeo.translate(0.012, -0.001, 0);
  const moth = new THREE.Group();
  const wings = [1, -1].map((s) => {
    const pivot = new THREE.Group();
    pivot.scale.x = s;
    pivot.add(new THREE.Mesh(wingGeo, wingMat));
    moth.add(pivot);
    return pivot;
  });
  const bodyMat = new THREE.MeshBasicMaterial({ color: "#0d0a08", fog: false });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.0017, 0.011, 4, 8), bodyMat);
  body.position.z = 0.0008;
  moth.add(body);
  for (const s of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.00018, 0.00018, 0.009, 4), bodyMat);
    ant.position.set(s * 0.0022, 0.0105, 0.0008);
    ant.rotation.z = -s * 0.45;
    moth.add(ant);
  }
  moth.visible = false;
  monitor.head.add(moth);

  // troca: cenário do jogo (os uniformes e as luzes do saguão antigo saíram do retorno)
  return { scene, monitor, moth, wings, dustU, lights: { screenLight, lipLight, keyLight } };
}
