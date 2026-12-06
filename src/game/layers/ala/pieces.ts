import type * as THREE from "three";
import type { Maker } from "../../render/kit";
import { blotches, grain, mulberry, type Draw } from "../../render/paint";
import { BEDSIDE } from "./light";
import { FURNITURE, QUARTOS, SEATS, type Seat } from "./plan";

/**
 * Os cantos da ala (Episódio 2, E2; spec §2 "objeto deixado, não posto"): as poltronas e a cadeira do 12, o casaco do 9
 * dobrado no braço da poltrona com o forro para fora, o cinzeiro do 10 com três bitucas amassadas do mesmo jeito, o
 * livro aberto de bruços na cama do 11 e a mala aberta no chão, as lombadas pintadas da sala de leitura. Tudo
 * estático (entra no lote de peças); o casaco dela na cadeira do 12 é solto: só aparece na noite 3 (a viagem).
 */

export type AlaPieces = { coat12: THREE.Group };

/** Lombadas de uma estante (a frente inteira): cinco prateleiras de livros de cores gastas, alguns deitados. */
function drawSpines(seed: number): Draw {
  return (g, w, h) => {
    const r = mulberry(seed);
    g.fillStyle = "#1c120b";
    g.fillRect(0, 0, w, h);
    const rows = 6;
    const palette = ["#5a2a22", "#2e3a2a", "#6a5a3a", "#3a3040", "#7a6a50", "#2a2a2a", "#4a3a2a", "#6a3a2a"];
    for (let i = 0; i < rows; i++) {
      const y0 = (i * h) / rows + 3;
      const y1 = ((i + 1) * h) / rows - 2;
      let x = 2;
      while (x < w - 2) {
        const bw = 2 + r() * 5;
        const bh = (y1 - y0) * (0.7 + r() * 0.3);
        if (r() < 0.07) {
          x += bw * 2;
          continue;
        }
        g.fillStyle = palette[Math.floor(r() * palette.length)];
        g.fillRect(x, y1 - bh, bw, bh);
        g.fillStyle = "rgba(210,180,120,.35)";
        g.fillRect(x, y1 - bh * 0.8, bw, 1);
        x += bw + 0.4;
      }
      g.fillStyle = "#2a1a10";
      g.fillRect(0, y1, w, 3);
    }
    blotches(g, w, h, r, 6, [10, 6, 4], 1.4, 0.3);
    grain(g, w, h, r, 8);
  };
}

export function buildAlaPieces(m: Maker, parent: THREE.Object3D): AlaPieces {
  const { T, kit } = m;
  const velvet = kit.phong({ color: 0x4a2a24, shininess: 4, specular: 0x000000 });
  const legWood = kit.phong({ color: 0x24160c, shininess: 12 });
  const wool = kit.phong({ color: 0x23262a, shininess: 2, specular: 0x000000 });
  const lining = kit.phong({ color: 0x7a2a2a, shininess: 20, specular: 0x202020 });
  const glassAsh = kit.phong({ color: 0x5a6660, shininess: 70, specular: 0x404040 });
  const butt = kit.phong({ color: 0xd8c8a0, shininess: 2 });
  const paper = kit.phong({ color: 0xd8cfb8, shininess: 2 });
  const cover = kit.phong({ color: 0x3a4a5a, shininess: 6 });
  const leather = kit.phong({ color: 0x5a3a22, shininess: 16, specular: 0x201810 });
  const spines = kit.phong({ map: m.tex("lombadas", drawSpines(9300), 256), shininess: 4 });

  const seat = (s: Seat) => {
    const g = new T.Group();
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.ry;
    parent.add(g);
    if (s.kind === "poltrona") {
      m.box(0.72, 0.16, 0.68, velvet, g, 0, 0.36, 0.02, { chamfer: 0.05 });
      m.box(0.72, 0.56, 0.16, velvet, g, 0, 0.66, -0.3, { chamfer: 0.05, rx: -0.12 });
      for (const sx of [-1, 1]) m.box(0.12, 0.26, 0.66, velvet, g, sx * 0.36, 0.52, 0, { chamfer: 0.04 });
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.box(0.04, 0.28, 0.04, legWood, g, sx * 0.3, 0.14, sz * 0.28, { chamfer: 0.008 });
    } else {
      m.box(0.44, 0.04, 0.42, legWood, g, 0, 0.45, 0, { chamfer: 0.01 });
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.box(0.035, 0.45, 0.035, legWood, g, sx * 0.19, 0.225, sz * 0.18);
      for (const sx of [-1, 1]) m.box(0.035, 0.5, 0.035, legWood, g, sx * 0.19, 0.72, -0.18);
      m.box(0.42, 0.12, 0.03, legWood, g, 0, 0.88, -0.18, { chamfer: 0.008 });
    }
    return g;
  };
  const chairs = SEATS.map(seat);

  // o casaco do 9: dobrado no braço direito da poltrona, o forro vermelho para fora, a manga escorrendo
  {
    const g = chairs[0];
    const coat = new T.Group();
    coat.position.set(0.36, 0.66, 0.04);
    g.add(coat);
    m.box(0.16, 0.035, 0.6, lining, coat, 0, 0, 0, { chamfer: 0.012 });
    m.box(0.035, 0.42, 0.56, wool, coat, 0.1, -0.2, 0, { chamfer: 0.012, rz: 0.12 });
    m.box(0.035, 0.38, 0.5, lining, coat, -0.1, -0.06, 0.02, { chamfer: 0.012, rz: -0.5 });
    m.box(0.09, 0.32, 0.09, wool, coat, 0.14, -0.5, 0.2, { chamfer: 0.03, rz: 0.2, rx: 0.3 });
  }
  // o cinzeiro do 10: vidro grosso no criado-mudo, três bitucas amassadas do mesmo jeito (pontas diferentes)
  {
    const [x, y, z] = BEDSIDE[1];
    const ash = m.mesh(new T.CylinderGeometry(0.06, 0.055, 0.03, 16), glassAsh, parent, x + 0.12, y - 0.045, z - 0.08);
    ash.castShadow = false;
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.4;
      m.mesh(new T.CylinderGeometry(0.004, 0.004, 0.022, 6), butt, parent, x + 0.12 + Math.cos(a) * 0.03, y - 0.024, z - 0.08 + Math.sin(a) * 0.03, { rz: Math.PI / 2 - 0.3, ry: a, cast: false });
    }
  }
  // o livro do 11: aberto de bruços na coberta (uma tenda baixa), e a mala aberta no chão ao pé da cama
  {
    const bed = FURNITURE[2];
    const cx = (bed.minX + bed.maxX) / 2 + 0.15;
    const cz = (bed.minZ + bed.maxZ) / 2 - 0.4;
    const book = new T.Group();
    book.position.set(cx, 0.56, cz);
    book.rotation.y = 0.7;
    parent.add(book);
    for (const sx of [-1, 1]) {
      m.box(0.13, 0.006, 0.19, cover, book, sx * 0.064, 0.02, 0, { rz: sx * -0.28 });
      m.box(0.12, 0.012, 0.18, paper, book, sx * 0.06, 0.012, 0, { rz: sx * -0.28 });
    }
    const suit = new T.Group();
    suit.position.set(QUARTOS["11"].minX + 1.95, 0, QUARTOS["11"].maxZ - 0.5);
    suit.rotation.y = 0.25;
    parent.add(suit);
    m.box(0.62, 0.16, 0.4, leather, suit, 0, 0.08, 0, { chamfer: 0.02 });
    m.box(0.58, 0.04, 0.36, wool, suit, 0, 0.15, 0, { chamfer: 0.01 });
    m.box(0.62, 0.4, 0.04, leather, suit, 0, 0.36, -0.2, { chamfer: 0.015, rx: -0.25 });
  }
  // as lombadas: a frente das duas estantes da sala de leitura
  {
    const [north, west] = FURNITURE.slice(4, 6);
    const nW = north.maxX - north.minX;
    m.mesh(new T.PlaneGeometry(nW - 0.06, 2.5), spines, parent, (north.minX + north.maxX) / 2, 1.3, north.maxZ + 0.004, { cast: false });
    const wD = west.maxZ - west.minZ;
    m.mesh(new T.PlaneGeometry(wD - 0.06, 2.5), spines, parent, west.maxX + 0.004, 1.3, (west.minZ + west.maxZ) / 2, { cast: false, ry: Math.PI / 2 });
  }
  // o casaco dela na cadeira do 12 (noite 3): solto, escondido no agora
  const coat12 = new T.Group();
  coat12.name = "casaco-12";
  coat12.userData.dynamic = true;
  coat12.visible = false;
  chairs[3].add(coat12);
  m.box(0.4, 0.5, 0.04, wool, coat12, 0, 0.66, -0.2, { chamfer: 0.012, rx: 0.08 });
  m.box(0.42, 0.04, 0.3, wool, coat12, 0, 0.49, -0.02, { chamfer: 0.012 });
  m.box(0.08, 0.36, 0.08, wool, coat12, 0.22, 0.3, 0.05, { chamfer: 0.03, rz: -0.15 });
  return { coat12 };
}
