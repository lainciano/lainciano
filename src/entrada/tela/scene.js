// A portaria: o monitor de tubo sobre o balcão, o saguão escuro atrás dele e as coisas vivas
// (poeira na luz da tela, mariposa). Tudo é código: geometria e texturas em canvas.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GW, GH, glassZ, BACK } from "./crt.js";
import { JANELA_GLSL } from "./janela.js";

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

function woodTexture(seed, base, dark) {
  const [c, g] = canvas(1024, 512);
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 520; i++) {
    const y = r() * 512;
    g.strokeStyle = `rgba(${dark},${0.05 + r() * 0.16})`;
    g.lineWidth = 0.6 + r() * 2.4;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x / 150 + i) * 3 + (r() - 0.5) * 2);
    g.stroke();
  }
  // marcas de caneca e o gasto do braço de quem senta ali
  for (let i = 0; i < 4; i++) {
    g.strokeStyle = "rgba(240,225,190,.07)";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(r() * 1024, r() * 512, 34 + r() * 6, 0, 5 + r());
    g.stroke();
  }
  const gd = g.createRadialGradient(512, 430, 20, 512, 430, 420);
  gd.addColorStop(0, "rgba(255,235,200,.1)");
  gd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gd;
  g.fillRect(0, 0, 1024, 512);
  return tex(c);
}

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

function buildKeyboard(deskMatColor) {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: "#b9ae90", roughness: 0.85 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.02, 0.155, 3, 0.006), baseMat);
  base.position.y = 0.01;
  g.add(base);
  const keyGeo = new RoundedBoxGeometry(0.0165, 0.008, 0.0165, 2, 0.0025);
  const keyMat = new THREE.MeshStandardMaterial({ color: "#cfc6ac", roughness: 0.7 });
  const spots = [];
  for (let row = 0; row < 5; row++) for (let col = 0; col < 15; col++) if (!(row === 4 && col > 3 && col < 10)) spots.push([-0.136 + col * 0.0188 + (row % 2) * 0.004, 0.0235, -0.045 + row * 0.019, 1]);
  for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) spots.push([0.158 + col * 0.0188, 0.0235, -0.045 + row * 0.019, 1]);
  spots.push([-0.136 + 6.5 * 0.0188, 0.0235, -0.045 + 4 * 0.019, 6.6]);
  const keys = new THREE.InstancedMesh(keyGeo, keyMat, spots.length);
  const m = new THREE.Matrix4();
  const r = rng(5);
  spots.forEach(([x, y, z, w], i) => {
    m.makeScale(w, 1, 1).setPosition(x - 0.02, y + (r() - 0.5) * 0.0006, z);
    keys.setMatrixAt(i, m);
    keys.setColorAt(i, new THREE.Color().setHSL(0.12, 0.2, 0.62 + (r() - 0.5) * 0.08 - (r() < 0.12 ? 0.1 : 0)));
  });
  g.add(keys);
  g.rotation.x = 0.07;
  void deskMatColor;
  return g;
}

const WINDOW_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }";

export function buildScene(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#020203");
  scene.fog = new THREE.FogExp2("#05060a", 0.05);
  const r = rng(31);
  const add = (geo, mat, pos = [0, 0, 0], parent = scene) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    parent.add(m);
    return m;
  };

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

  /* ---------- balcão: tampo de quem trabalha, a aba alta de quem chega ---------- */
  const wood = woodTexture(3, "#2c1c12", "10,5,2");
  wood.repeat.set(2, 1);
  const deskMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.58, envMapIntensity: 0.7 });
  add(new RoundedBoxGeometry(3.4, 0.05, 1.25, 2, 0.006), deskMat, [0, DESK_Y - 0.025, 0.2]);
  const panelMat = new THREE.MeshStandardMaterial({ map: woodTexture(8, "#1d120b", "4,2,1"), roughness: 0.6 });
  const LEDGE = 0.985;
  add(new RoundedBoxGeometry(3.4, LEDGE, 0.2, 2, 0.01), panelMat, [0, LEDGE / 2, -0.5]);
  add(new RoundedBoxGeometry(3.5, 0.035, 0.3, 2, 0.008), deskMat, [0, LEDGE + 0.0175, -0.52]);
  for (let i = 0; i < 6; i++) add(new RoundedBoxGeometry(0.46, 0.62, 0.02, 2, 0.008), panelMat, [-1.4 + i * 0.56, 0.48, -0.61]);

  const keyboard = buildKeyboard();
  keyboard.position.set(0.01, DESK_Y, 0.33);
  keyboard.rotation.y = 0.04;
  scene.add(keyboard);

  // caneca com canetas, à esquerda do monitor
  const enamel = new THREE.MeshStandardMaterial({ color: "#8d8778", roughness: 0.35 });
  const mug = add(new THREE.LatheGeometry([[0, 0], [0.036, 0], [0.039, 0.004], [0.04, 0.092], [0.0415, 0.095], [0.0375, 0.095], [0.0365, 0.008], [0, 0.008]].map(([x, y]) => new THREE.Vector2(x, y)), 40), enamel, [-0.285, DESK_Y, -0.02]);
  const handle = add(new THREE.TorusGeometry(0.024, 0.0055, 10, 24, Math.PI), enamel, [-0.04, 0.05, 0], mug);
  handle.rotation.z = Math.PI / 2;
  for (const [a, col, h] of [[0.2, "#18233f", 0.15], [-0.25, "#5a1a12", 0.14], [0.05, "#c9a23a", 0.165]]) {
    const pen = add(new THREE.CylinderGeometry(0.0035, 0.0035, h, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }), [a * 0.05, h / 2 + 0.01, a * 0.03], mug);
    pen.rotation.set(a * 0.5, 0, a * 0.9 + 0.12);
  }
  // espeto de comandas, à direita
  const steel = new THREE.MeshStandardMaterial({ color: "#8d8f92", roughness: 0.3, metalness: 0.9 });
  const spike = new THREE.Group();
  spike.position.set(0.292, DESK_Y, 0.0);
  scene.add(spike);
  add(new THREE.CylinderGeometry(0.036, 0.04, 0.008, 32), new THREE.MeshStandardMaterial({ color: "#1b1512", roughness: 0.5 }), [0, 0.004, 0], spike);
  add(new THREE.CylinderGeometry(0.0009, 0.0014, 0.15, 6), steel, [0, 0.083, 0], spike);
  const paper = new THREE.MeshStandardMaterial({ color: "#a39b86", roughness: 0.95, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const p = add(new THREE.PlaneGeometry(0.06 + r() * 0.012, 0.085 + r() * 0.02, 3, 1), paper, [(r() - 0.5) * 0.008, 0.012 + i * 0.0042, (r() - 0.5) * 0.008], spike);
    p.rotation.set(-Math.PI / 2 + (r() - 0.5) * 0.12, 0, r() * 3);
    const pp = p.geometry.attributes.position;
    for (let k = 0; k < pp.count; k++) pp.setZ(k, (pp.getX(k) / 0.035) ** 2 * (0.004 + i * 0.0006));
    p.geometry.computeVertexNormals();
  }
  // campainha na aba
  const brass = new THREE.MeshStandardMaterial({ color: "#a8823a", roughness: 0.28, metalness: 1 });
  const bell = new THREE.Group();
  bell.position.set(0.47, LEDGE + 0.035, -0.5);
  scene.add(bell);
  add(new THREE.CylinderGeometry(0.05, 0.054, 0.01, 40), new THREE.MeshStandardMaterial({ color: "#14100d", roughness: 0.5 }), [0, 0.005, 0], bell);
  add(new THREE.SphereGeometry(0.044, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), brass, [0, 0.012, 0], bell).scale.y = 0.72;
  add(new THREE.CylinderGeometry(0.005, 0.005, 0.016, 12), brass, [0, 0.05, 0], bell);
  add(new THREE.SphereGeometry(0.0085, 16, 12), brass, [0, 0.06, 0], bell);

  /* ---------- saguão ---------- */
  const ROOM = { x: 2.7, zFar: -4.4, zBack: BACK.z, h: 2.75 };
  const wallMat = new THREE.MeshStandardMaterial({ color: "#4a4438", roughness: 0.95 });
  const floorMat = new THREE.MeshStandardMaterial({ color: "#2a2018", roughness: 0.3, metalness: 0.05, envMapIntensity: 0.6 });
  const floor = add(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.zBack - ROOM.zFar), floorMat, [0, 0, (ROOM.zBack + ROOM.zFar) / 2]);
  floor.rotation.x = -Math.PI / 2;
  const ceil = add(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.zBack - ROOM.zFar), wallMat, [0, ROOM.h, (ROOM.zBack + ROOM.zFar) / 2]);
  ceil.rotation.x = Math.PI / 2;
  add(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.h), wallMat, [0, ROOM.h / 2, ROOM.zFar]);
  const back = add(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.h), wallMat, [0, ROOM.h / 2, ROOM.zBack]);
  back.rotation.y = Math.PI;
  for (const s of [-1, 1]) add(new THREE.PlaneGeometry(ROOM.zBack - ROOM.zFar, ROOM.h), wallMat, [s * ROOM.x, ROOM.h / 2, (ROOM.zBack + ROOM.zFar) / 2]).rotation.y = (-s * Math.PI) / 2;
  // lambri escuro e rodapé
  const lambri = new THREE.MeshStandardMaterial({ color: "#2e1d12", roughness: 0.5 });
  add(new THREE.BoxGeometry(ROOM.x * 2, 0.95, 0.03), lambri, [0, 0.475, ROOM.zFar + 0.015]);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.95, ROOM.zBack - ROOM.zFar), lambri, [s * (ROOM.x - 0.015), 0.475, (ROOM.zBack + ROOM.zFar) / 2]);

  // a janela do saguão, na parede do fundo, à esquerda
  const WIN = { cx: -1.95, cy: 1.62, hw: 0.46, hh: 0.72 };
  const winU = { time: { value: 0 }, gust: { value: 0 }, flash: { value: 0 }, top: { value: new THREE.Vector3() }, low: { value: new THREE.Vector3() }, lamp: { value: new THREE.Vector3() }, k: { value: 2.2 } };
  add(
    new THREE.PlaneGeometry(WIN.hw * 2, WIN.hh * 2),
    new THREE.ShaderMaterial({
      uniforms: winU,
      vertexShader: WINDOW_VERT,
      fragmentShader: `uniform float time, gust, flash, k; uniform vec3 top, low, lamp; varying vec2 vUv; ${JANELA_GLSL}
        void main(){ gl_FragColor = vec4(janela(vec2(1. - vUv.x * 2., vUv.y * 2. - 1.), ${(WIN.hh / WIN.hw).toFixed(3)}, time, gust, flash, top, low, lamp, 11.) * k, 1.); }`,
    }),
    [WIN.cx, WIN.cy, ROOM.zFar + 0.02],
  );
  const frameMat = new THREE.MeshStandardMaterial({ color: "#0d0907", roughness: 0.6 });
  for (const [w, h, x, y] of [[WIN.hw * 2 + 0.16, 0.08, 0, WIN.hh + 0.04], [WIN.hw * 2 + 0.24, 0.06, 0, -WIN.hh - 0.03], [0.08, WIN.hh * 2, -WIN.hw - 0.04, 0], [0.08, WIN.hh * 2, WIN.hw + 0.04, 0]]) add(new THREE.BoxGeometry(w, h, 0.07), frameMat, [WIN.cx + x, WIN.cy + y, ROOM.zFar + 0.035]);
  // a luz dela no chão e no ar
  const shaftU = { k: { value: 1 }, flash: { value: 0 }, color: { value: new THREE.Vector3() } };
  const shaft = add(
    new THREE.PlaneGeometry(1.3, 2.6),
    new THREE.ShaderMaterial({
      uniforms: shaftU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: WINDOW_VERT,
      fragmentShader: `uniform float k, flash; uniform vec3 color; varying vec2 vUv;
        void main(){ vec2 p = vUv; float w = mix(.36, .5, p.y); float a = smoothstep(w, w - .08, abs(p.x - .5)) * smoothstep(0., .06, p.y) * smoothstep(1., .25, p.y);
          float bars = smoothstep(0., .035, abs(p.x - .5)) * smoothstep(.03, .07, abs(fract(p.y * 2.6) - .5));
          gl_FragColor = vec4(color * a * bars * k * (1. + flash * 14.), 1.); }`,
    }),
    [WIN.cx + 0.25, 0.006, ROOM.zFar + 1.45],
  );
  shaft.rotation.set(-Math.PI / 2, 0, -0.16);

  // porta da rua e a luz vermelha de plantão
  const DOOR = { x: 0.35, w: 1.0, h: 2.12 };
  const doorMat = new THREE.MeshStandardMaterial({ color: "#2b1a10", roughness: 0.45 });
  add(new THREE.BoxGeometry(DOOR.w, DOOR.h, 0.05), doorMat, [DOOR.x, DOOR.h / 2, ROOM.zFar + 0.03]);
  for (const [w, h, x, y] of [[DOOR.w + 0.2, 0.1, 0, DOOR.h + 0.05], [0.1, DOOR.h, -DOOR.w / 2 - 0.05, DOOR.h / 2], [0.1, DOOR.h, DOOR.w / 2 + 0.05, DOOR.h / 2]]) add(new THREE.BoxGeometry(w, h, 0.08), frameMat, [DOOR.x + x, y, ROOM.zFar + 0.04]);
  for (const s of [-1, 1]) for (const y of [0.55, 1.5]) add(new RoundedBoxGeometry(0.34, y < 1 ? 0.7 : 0.9, 0.02, 2, 0.008), doorMat, [DOOR.x + s * 0.23, y, ROOM.zFar + 0.06]);
  const red = add(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.25, 0.12) }), [DOOR.x, DOOR.h + 0.22, ROOM.zFar + 0.1]);
  const redLight = new THREE.PointLight("#ff2a12", 0.9, 4, 2);
  redLight.position.copy(red.position).z += 0.12;
  scene.add(redLight);

  // pendente baixo, sobre a mesinha, à direita
  const LAMP = new THREE.Vector3(1.62, 1.72, -2.9);
  const lampG = new THREE.Group();
  lampG.position.copy(LAMP);
  scene.add(lampG);
  add(new THREE.CylinderGeometry(0.003, 0.003, ROOM.h - LAMP.y - 0.1, 6), frameMat, [0, (ROOM.h - LAMP.y) / 2 + 0.05, 0], lampG);
  add(new THREE.LatheGeometry([[0.03, 0.13], [0.05, 0.12], [0.2, 0.0], [0.205, -0.01]].map(([x, y]) => new THREE.Vector2(x, y)), 40), new THREE.MeshStandardMaterial({ color: "#1f2a22", roughness: 0.4, side: THREE.DoubleSide, emissive: "#ffb070", emissiveIntensity: 0.06 }), [0, 0, 0], lampG);
  const bulb = add(new THREE.SphereGeometry(0.034, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.2, 2.2) }), [0, -0.022, 0], lampG);
  const lampLight = new THREE.PointLight("#ffb46a", 5.5, 9, 2);
  lampLight.position.copy(LAMP).y -= 0.02;
  scene.add(lampLight);
  const coneU = { k: { value: 1 } };
  const cone = add(
    new THREE.CylinderGeometry(0.2, 1.05, 1.7, 40, 1, true),
    new THREE.ShaderMaterial({
      uniforms: coneU,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "uniform float k; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float a = e * pow(vUv.y, 2.2) * .05 * k; gl_FragColor = vec4(vec3(1., .62, .3) * a, 1.); }",
    }),
    [0, -0.86, 0],
    lampG,
  );
  void cone;
  // mesinha redonda e o cinzeiro, sob o pendente; poltrona; cabideiro com casaco
  const dk = new THREE.MeshStandardMaterial({ color: "#1a120d", roughness: 0.45 });
  add(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 40), dk, [LAMP.x, 0.56, LAMP.z]);
  add(new THREE.CylinderGeometry(0.03, 0.05, 0.55, 12), dk, [LAMP.x, 0.275, LAMP.z]);
  add(new THREE.CylinderGeometry(0.2, 0.22, 0.02, 24), dk, [LAMP.x, 0.01, LAMP.z]);
  add(new THREE.CylinderGeometry(0.06, 0.05, 0.02, 20), new THREE.MeshStandardMaterial({ color: "#4a5052", roughness: 0.2, metalness: 0.6 }), [LAMP.x + 0.1, 0.585, LAMP.z + 0.05]);
  const sofa = new THREE.MeshStandardMaterial({ color: "#5a1d15", roughness: 0.75 });
  const chair = new THREE.Group();
  chair.position.set(LAMP.x + 0.72, 0, LAMP.z - 0.3);
  chair.rotation.y = -0.9;
  scene.add(chair);
  add(new RoundedBoxGeometry(0.7, 0.28, 0.7, 4, 0.08), sofa, [0, 0.3, 0], chair);
  add(new RoundedBoxGeometry(0.7, 0.62, 0.18, 4, 0.08), sofa, [0, 0.62, -0.3], chair);
  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.16, 0.4, 0.7, 4, 0.07), sofa, [s * 0.36, 0.42, 0], chair);
  const couch = new THREE.Group();
  couch.position.set(WIN.cx + 0.1, 0, ROOM.zFar + 0.55);
  scene.add(couch);
  add(new RoundedBoxGeometry(1.7, 0.28, 0.72, 4, 0.08), sofa, [0, 0.3, 0], couch);
  add(new RoundedBoxGeometry(1.7, 0.5, 0.2, 4, 0.08), sofa, [0, 0.6, -0.28], couch);
  for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.18, 0.42, 0.72, 4, 0.07), sofa, [s * 0.86, 0.43, 0], couch);
  const rack = new THREE.Group();
  rack.position.set(-0.75, 0, ROOM.zFar + 0.5);
  scene.add(rack);
  add(new THREE.CylinderGeometry(0.018, 0.022, 1.8, 10), dk, [0, 0.9, 0], rack);
  add(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 20), dk, [0, 0.015, 0], rack);
  for (let i = 0; i < 4; i++) {
    const h = add(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), dk, [Math.cos(i * 1.57) * 0.07, 1.74, Math.sin(i * 1.57) * 0.07], rack);
    h.rotation.set(Math.sin(i * 1.57) * 0.9, 0, -Math.cos(i * 1.57) * 0.9);
  }
  const coat = add(new THREE.CapsuleGeometry(0.17, 0.75, 6, 16), new THREE.MeshStandardMaterial({ color: "#16171a", roughness: 0.9 }), [0.1, 1.18, 0.08], rack);
  coat.scale.set(1, 1, 0.5);
  add(new THREE.CylinderGeometry(0.17, 0.19, 0.012, 24), new THREE.MeshStandardMaterial({ color: "#1c1611", roughness: 0.9 }), [-0.02, 1.83, 0], rack);
  add(new THREE.CylinderGeometry(0.085, 0.1, 0.1, 24), new THREE.MeshStandardMaterial({ color: "#1c1611", roughness: 0.9 }), [-0.02, 1.88, 0], rack);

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
  const winLight = new THREE.PointLight("#6f93d6", 1.2, 7, 2);
  winLight.position.set(WIN.cx + 0.1, WIN.cy, ROOM.zFar + 0.5);
  scene.add(winLight);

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

  return { scene, monitor, moth, wings, dustU, winU, shaftU, coneU, lights: { screenLight, lipLight, keyLight, winLight, lampLight, redLight }, bulb, LAMP, WIN, ROOM };
}
