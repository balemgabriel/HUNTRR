/**
 * animalModels.ts
 * Modelos procedurais "medium poly" para todos os animais do catálogo.
 *
 * Uso:
 *   import { createAnimal, animateAnimal } from './animalModels';
 *   const alce = createAnimal('moose');
 *   scene.add(alce.root);
 *   // no loop: animateAnimal(alce, tempoEmSegundos, velocidade01);
 *
 * Convenções: unidades em metros, +Z = frente do animal, +Y = cima, pés em y = 0.
 */
import * as THREE from 'three';

export type AnimalId =
  | 'hare' | 'rabbit' | 'deer' | 'moose'
  | 'wolf' | 'bear' | 'cougar'
  | 'boar' | 'fox' | 'badger_raccoon'
  | 'partridge' | 'wild_turkey'
  | 'legendary_scar_bear' | 'legendary_ghost_stag' | 'legendary_iron_boar';

type Pattern = 'none' | 'scars' | 'spots' | 'iron';
type Mat = THREE.Material;

interface Palette {
  back: string;      // dorso (topo da textura)
  belly: string;     // barriga (base da textura)
  legs?: string;     // cor das patas (se omitido, usa dorso -> barriga)
  dark?: string;     // focinho, cascos
  bone?: string;     // galhada, presas, bico
  eye?: string;      // olhos (MeshBasicMaterial: brilha mesmo no escuro)
  pattern?: Pattern;
  noise?: number;    // granulado da textura (0..0.3)
  glow?: number;     // emissão leve (ajuda a ler a silhueta no escuro)
}

interface LegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  hind: boolean;
  phase: number;
  restHip: number;
  restKnee: number;
}

export interface AnimalRig {
  id: AnimalId;
  root: THREE.Group;
  body: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group | null;
  ears: THREE.Object3D[];
  wings: THREE.Object3D[];
  legs: LegRig[];
  gait: 'trot' | 'bound' | 'walk';
  restNeck: number;
  size: THREE.Vector3; // caixa envolvente (útil para hitbox / câmera)
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (s: string): number[] => {
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const clamp255 = (v: number) => Math.max(0, Math.min(255, v));
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ */
/* Textura bitmap (pequena, posterizada, filtro nearest)               */
/* ------------------------------------------------------------------ */

const texCache = new Map<string, THREE.CanvasTexture>();

function furTexture(back: string, belly: string, pattern: Pattern = 'none', noise = 0.1, seed = 1) {
  const key = [back, belly, pattern, noise, seed].join('|');
  const hit = texCache.get(key);
  if (hit) return hit;

  const W = 32, H = 64;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const A = hex(back), B = hex(belly);
  const r = rng(seed);

  for (let y = 0; y < H; y++) {
    const k = smooth(0.3, 0.72, y / (H - 1)); // dorso escuro -> barriga clara
    for (let x = 0; x < W; x++) {
      const n = (r() - 0.5) * noise * 255;
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = A[c] + (B[c] - A[c]) * k + n;
        img.data[i + c] = Math.round(clamp255(v) / 16) * 16; // posteriza: visual bitmap
      }
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  if (pattern === 'scars') {
    ctx.fillStyle = 'rgba(205,185,165,0.8)';
    for (let n = 0; n < 7; n++) {
      const x = Math.floor(r() * (W - 10)), y = Math.floor(r() * H * 0.6), len = 5 + Math.floor(r() * 5);
      for (let j = 0; j < len; j++) ctx.fillRect(x + j, y + Math.floor(j * 0.6), 1, 1);
    }
  } else if (pattern === 'spots') {
    ctx.fillStyle = 'rgba(235,225,205,0.8)';
    for (let n = 0; n < 12; n++) ctx.fillRect(Math.floor(r() * W), Math.floor(r() * H * 0.55), 2, 2);
  } else if (pattern === 'iron') {
    ctx.fillStyle = 'rgba(130,135,150,0.35)';
    for (let y = 2; y < 44; y += 7) ctx.fillRect(0, y, W, 1);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

interface Mats { fur: Mat; limb: Mat; dark: Mat; bone: Mat; eye: Mat; }

function makeMats(p: Palette, seed: number, flat: boolean): Mats {
  const fur = new THREE.MeshLambertMaterial({
    map: furTexture(p.back, p.belly, p.pattern, p.noise ?? 0.1, seed),
    flatShading: flat,
  });
  const limb = new THREE.MeshLambertMaterial({
    map: furTexture(p.legs ?? p.back, p.legs ?? p.belly, 'none', p.noise ?? 0.1, seed + 1),
    flatShading: flat,
  });
  if (p.glow) {
    for (const m of [fur, limb]) {
      m.emissive.set(p.belly);
      m.emissiveIntensity = p.glow;
    }
  }
  return {
    fur,
    limb,
    dark: new THREE.MeshLambertMaterial({ color: p.dark ?? '#1a1410', flatShading: flat }),
    bone: new THREE.MeshLambertMaterial({ color: p.bone ?? '#cdbf9f', flatShading: flat }),
    eye: new THREE.MeshBasicMaterial({ color: p.eye ?? '#0a0806' }),
  };
}

/* ------------------------------------------------------------------ */
/* Peças básicas                                                       */
/* ------------------------------------------------------------------ */

/** Elipsoide de poucos segmentos. sx/sy/sz = dimensões totais. */
function blob(m: Mat, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, seg: [number, number] = [9, 7]) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(0.5, seg[0], seg[1]), m);
  o.scale.set(sx, sy, sz);
  o.position.set(x, y, z);
  return o;
}

/** Perna em dois segmentos (coxa + canela) com pivôs no quadril e no joelho. */
function makeLeg(len: number, thick: number, m: Mats, paw: boolean, hind: boolean, phase: number): { group: THREE.Group; rig: LegRig } {
  const restHip = hind ? -0.35 : 0;
  const restKnee = hind ? 0.7 : 0;
  // pernas traseiras dobradas ficam mais baixas: compensa para o casco tocar o chão
  const L = hind ? len / ((Math.cos(restHip) + Math.cos(restHip + restKnee)) / 2) : len;
  const up = L / 2, lo = L / 2;

  const hip = new THREE.Group();
  const knee = new THREE.Group();

  const gu = new THREE.CylinderGeometry(thick, thick * 0.7, up, 6);
  gu.translate(0, -up / 2, 0);
  const gl = new THREE.CylinderGeometry(thick * 0.7, thick * 0.5, lo, 6);
  gl.translate(0, -lo / 2, 0);

  hip.add(new THREE.Mesh(gu, m.limb));
  knee.position.y = -up;
  knee.add(new THREE.Mesh(gl, m.limb));

  if (paw) {
    knee.add(blob(m.limb, thick * 2.2, thick * 1.1, thick * 3.2, 0, -lo + thick * 0.25, thick * 0.7, [6, 5]));
  } else {
    const gh = new THREE.CylinderGeometry(thick * 0.5, thick * 0.75, thick * 1.4, 6);
    gh.translate(0, -lo + thick * 0.5, 0);
    knee.add(new THREE.Mesh(gh, m.dark));
  }

  hip.add(knee);
  hip.rotation.x = restHip;
  knee.rotation.x = restKnee;
  return { group: hip, rig: { hip, knee, hind, phase, restHip, restKnee } };
}

/** Galhada espalmada (alce). Retorna o lado direito; espelhe com scale.x = -1. */
function palmateAntler(size: number, mat: Mat) {
  const pts: [number, number][] = [
    [0, -0.06], [0.45, -0.1], [0.85, -0.25], [1.15, -0.1], [1.2, 0.2], [1.05, 0.18],
    [1.05, 0.5], [0.9, 0.3], [0.85, 0.65], [0.7, 0.3], [0.6, 0.5], [0.5, 0.2], [0.3, 0.1], [0, 0.06],
  ];
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) s.lineTo(p[0], p[1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false });
  g.translate(0, 0, -0.035);
  g.rotateX(Math.PI / 2); // a placa fica horizontal, pontas para a frente
  g.scale(size, size, size);
  const mesh = new THREE.Mesh(g, mat);
  mesh.rotation.z = 0.3; // ponta externa levemente erguida
  const grp = new THREE.Group();
  grp.add(mesh);
  return grp;
}

/** Galhada ramificada (cervo). Retorna o lado direito; espelhe com scale.x = -1. */
function branchedAntler(size: number, tines: number, mat: Mat) {
  const grp = new THREE.Group();
  const beam = new THREE.Group();
  beam.rotation.set(-0.35, 0, -0.45);

  const bg = new THREE.CylinderGeometry(size * 0.03, size * 0.06, size, 5);
  bg.translate(0, size / 2, 0);
  beam.add(new THREE.Mesh(bg, mat));

  for (let i = 0; i < tines; i++) {
    const t = 0.25 + 0.6 * (i / Math.max(1, tines - 1));
    const tl = size * 0.38 * (1 - 0.3 * t);
    const tg = new THREE.CylinderGeometry(size * 0.015, size * 0.035, tl, 4);
    tg.translate(0, tl / 2, 0);
    const pivot = new THREE.Group();
    pivot.position.y = size * t;
    pivot.rotation.set(0.9, 0, i % 2 ? 0.3 : -0.3);
    pivot.add(new THREE.Mesh(tg, mat));
    beam.add(pivot);
  }
  grp.add(beam);
  return grp;
}

/* ------------------------------------------------------------------ */
/* Quadrúpedes                                                         */
/* ------------------------------------------------------------------ */

interface QuadSpec {
  kind: 'quad';
  scale: number;
  palette: Palette;
  body: { len: number; h: number; w: number };
  chest: number;      // largura do peitoral (1 = igual ao corpo)
  hump: number;       // corcova nos ombros (0 = nenhuma)
  haunch: number;     // volume das coxas traseiras
  rumpDrop: number;   // >0 garupa mais baixa que os ombros; <0 mais alta
  ruff: number;       // juba/pelos grossos no pescoço
  bristles: number;   // nº de cerdas dorsais
  bristleSize: number;
  legLen: number;
  legThick: number;
  paw: boolean;       // pata (predadores) em vez de casco
  neck: { len: number; thick: number; angle: number };
  headDown: number;   // quanto a cabeça aponta para baixo (rad)
  head: { len: number; thick: number; snout: number };
  ear: { len: number; w: number; tilt: number; spread: number };
  tail: { len: number; thick: number; up: number; puff: boolean };
  antlers?: { type: 'palmate' | 'branched'; size: number; tines?: number };
  tusks?: number;     // escala das presas
  dewlap?: boolean;
  gait: 'trot' | 'bound';
}

function buildQuad(s: QuadSpec, seed: number, flat: boolean): AnimalRig {
  const m = makeMats(s.palette, seed, flat);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);

  const { len, h, w } = s.body;
  const bodyY = s.legLen + h * 0.2; // quadril a y = legLen, casco em y = 0

  // --- Tronco: 3 elipsoides fundidos (peito, barriga, garupa) em vez de uma caixa
  body.add(blob(m.fur, w, h, len * 0.62, 0, bodyY, 0));
  body.add(blob(m.fur, w * 0.98 * s.chest, h * 1.05, len * 0.45, 0, bodyY + h * 0.03, len * 0.27));
  body.add(blob(m.fur, w * 0.95, h * 0.95, len * 0.42, 0, bodyY - h * s.rumpDrop, -len * 0.28));

  if (s.hump > 0) body.add(blob(m.fur, w * 0.8, h * (0.5 + s.hump), len * 0.3, 0, bodyY + h * 0.35, len * 0.2));
  if (s.ruff > 0) body.add(blob(m.fur, w * (1 + s.ruff), h * (1 + s.ruff) * 0.9, len * 0.25, 0, bodyY + h * 0.15, len * 0.36));

  for (const sx of [-1, 1]) {
    body.add(blob(
      m.fur,
      w * 0.38 * (1 + s.haunch), h * 0.8 * (1 + s.haunch * 0.5), len * 0.3 * (1 + s.haunch * 0.5),
      sx * w * 0.3, bodyY - h * 0.1 - h * s.rumpDrop, -len * 0.3,
    ));
  }

  // cerdas dorsais
  for (let i = 0; i < s.bristles; i++) {
    const z = len * 0.3 - (len * 0.65 * i) / Math.max(1, s.bristles - 1);
    const bs = s.bristleSize;
    const g = new THREE.ConeGeometry(0.03 * bs, 0.14 * bs, 4);
    g.translate(0, 0.07 * bs, 0);
    const c = new THREE.Mesh(g, m.dark);
    c.position.set(0, bodyY + h * 0.46 + (s.hump > 0 ? h * s.hump * 0.3 : 0), z);
    body.add(c);
  }

  // --- Pernas (ordem: fl, fr, bl, br)
  const legs: LegRig[] = [];
  const phases = s.gait === 'bound' ? [0, 0, 0.8, 0.8] : [0, Math.PI, Math.PI, 0];
  const legSpots: [number, number, boolean][] = [
    [-1, len * 0.32, false], [1, len * 0.32, false],
    [-1, -len * 0.32, true], [1, -len * 0.32, true],
  ];
  legSpots.forEach(([sx, z, hind], i) => {
    const { group, rig } = makeLeg(s.legLen, s.legThick, m, s.paw, hind, phases[i]);
    group.position.set(sx * w * 0.32, s.legLen, z);
    root.add(group);
    legs.push(rig);
  });

  // --- Pescoço + cabeça
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, bodyY + h * 0.15, len * 0.38);
  neck.rotation.x = s.neck.angle;
  const ng = new THREE.CylinderGeometry(s.neck.thick * 0.85, s.neck.thick, s.neck.len, 7);
  ng.translate(0, s.neck.len / 2, 0);
  neck.add(new THREE.Mesh(ng, m.fur));
  body.add(neck);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.y = s.neck.len;
  head.rotation.x = -s.neck.angle + s.headDown;
  neck.add(head);

  const { len: hl, thick: ht, snout } = s.head;
  const hg = new THREE.CylinderGeometry(ht * snout, ht, hl, 7);
  hg.translate(0, hl / 2, 0);
  hg.rotateX(Math.PI / 2); // aponta para +Z
  hg.scale(1, 0.85, 1);
  head.add(new THREE.Mesh(hg, m.fur));

  const tipR = ht * snout;
  head.add(blob(m.dark, tipR * 1.9, tipR * 1.6, tipR * 1.4, 0, 0, hl, [6, 5])); // focinho/nariz

  const rEye = ht + (tipR - ht) * 0.38;
  for (const sx of [-1, 1]) {
    head.add(blob(m.eye, ht * 0.3, ht * 0.3, ht * 0.3, sx * rEye * 0.9, ht * 0.3, hl * 0.38, [5, 4]));
  }

  // --- Orelhas (folha achatada)
  const ears: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const eg = new THREE.ConeGeometry(s.ear.w, s.ear.len, 4);
    eg.translate(0, s.ear.len / 2, 0);
    eg.scale(1, 1, 0.35);
    const pivot = new THREE.Group();
    pivot.position.set(sx * ht * 0.62, ht * 0.8, hl * 0.12);
    pivot.rotation.set(-s.ear.tilt, 0, -sx * s.ear.spread);
    pivot.add(new THREE.Mesh(eg, m.fur));
    head.add(pivot);
    ears.push(pivot);
  }

  // --- Galhada
  if (s.antlers) {
    for (const sx of [1, -1]) {
      const a = s.antlers.type === 'palmate'
        ? palmateAntler(s.antlers.size, m.bone)
        : branchedAntler(s.antlers.size, s.antlers.tines ?? 3, m.bone);
      a.position.set(sx * ht * 0.45, ht * 0.9, hl * 0.1);
      if (sx < 0) a.scale.x = -1;
      head.add(a);
    }
  }

  // --- Presas
  if (s.tusks) {
    const sc = s.tusks;
    for (const sx of [-1, 1]) {
      const tg = new THREE.ConeGeometry(0.035 * sc, 0.22 * sc, 5);
      tg.translate(0, 0.11 * sc, 0);
      const t = new THREE.Mesh(tg, m.bone);
      t.position.set(sx * tipR * 0.9, -tipR * 0.3, hl * 0.88);
      t.rotation.set(0.5, 0, -sx * 0.35);
      head.add(t);
    }
  }

  // --- Papada (alce)
  if (s.dewlap) {
    const dg = new THREE.ConeGeometry(ht * 0.35, ht * 1.6, 5);
    dg.translate(0, -ht * 0.8, 0);
    const d = new THREE.Mesh(dg, m.fur);
    d.position.set(0, -ht * 0.5, hl * 0.2);
    head.add(d);
  }

  // --- Cauda
  const tail = new THREE.Group();
  tail.position.set(0, bodyY + h * 0.2 - h * s.rumpDrop, -len * 0.5);
  if (s.tail.puff) {
    tail.add(blob(m.limb, s.tail.thick * 2, s.tail.thick * 2, s.tail.thick * 2, 0, 0, -s.tail.thick, [6, 5]));
  } else {
    const tg = new THREE.ConeGeometry(s.tail.thick, s.tail.len, 5);
    tg.translate(0, s.tail.len / 2, 0);
    tg.rotateX(-Math.PI / 2); // aponta para -Z
    tail.add(new THREE.Mesh(tg, m.fur));
  }
  tail.rotation.x = s.tail.up;
  body.add(tail);

  root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });

  return {
    id: 'deer', root, body, neck, head, tail, ears, wings: [], legs,
    gait: s.gait, restNeck: s.neck.angle, size: new THREE.Vector3(),
  };
}

/* ------------------------------------------------------------------ */
/* Aves                                                                */
/* ------------------------------------------------------------------ */

interface BirdSpec {
  kind: 'bird';
  scale: number;
  palette: Palette;
  body: { len: number; h: number; w: number };
  legLen: number;
  legThick: number;
  neck: { len: number; thick: number; angle: number };
  headR: number;
  beak: number;
  tail: { len: number; fan: number; spread: number; up: number };
  wattle?: boolean;
  crest?: boolean;
}

function buildBird(s: BirdSpec, seed: number, flat: boolean): AnimalRig {
  const m = makeMats(s.palette, seed, flat);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);

  const { len, h, w } = s.body;
  const bodyY = s.legLen + h * 0.3;

  body.add(blob(m.fur, w, h, len * 0.72, 0, bodyY, 0));
  body.add(blob(m.fur, w * 0.95, h * 1.05, len * 0.42, 0, bodyY + h * 0.02, len * 0.22));

  // pernas
  const legs: LegRig[] = [];
  [-1, 1].forEach((sx, i) => {
    const { group, rig } = makeLeg(s.legLen, s.legThick, m, true, true, i * Math.PI);
    group.position.set(sx * w * 0.25, s.legLen, 0);
    root.add(group);
    legs.push(rig);
  });

  // pescoço + cabeça
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, bodyY + h * 0.25, len * 0.3);
  neck.rotation.x = s.neck.angle;
  const ng = new THREE.CylinderGeometry(s.neck.thick * 0.8, s.neck.thick, s.neck.len, 6);
  ng.translate(0, s.neck.len / 2, 0);
  neck.add(new THREE.Mesh(ng, m.fur));
  body.add(neck);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.y = s.neck.len;
  head.rotation.x = -s.neck.angle + 0.15;
  neck.add(head);
  head.add(blob(m.fur, s.headR * 2, s.headR * 1.8, s.headR * 2.2, 0, 0, s.headR * 0.4, [7, 6]));

  const bg = new THREE.ConeGeometry(s.headR * 0.45, s.beak, 4);
  bg.translate(0, s.beak / 2, 0);
  bg.rotateX(Math.PI / 2);
  const beak = new THREE.Mesh(bg, m.bone);
  beak.position.z = s.headR * 1.3;
  head.add(beak);

  for (const sx of [-1, 1]) {
    head.add(blob(m.eye, s.headR * 0.35, s.headR * 0.35, s.headR * 0.35, sx * s.headR * 0.85, s.headR * 0.2, s.headR * 0.5, [5, 4]));
  }
  if (s.wattle) {
    const red = new THREE.MeshLambertMaterial({ color: '#a8262b', flatShading: flat });
    head.add(blob(red, s.headR * 0.7, s.headR * 1.5, s.headR * 0.7, 0, -s.headR * 1.1, s.headR * 1.1, [5, 4]));
  }
  if (s.crest) {
    const cg = new THREE.ConeGeometry(s.headR * 0.4, s.headR * 1.6, 4);
    cg.translate(0, s.headR * 0.8, 0);
    const c = new THREE.Mesh(cg, m.fur);
    c.position.set(0, s.headR * 0.8, -s.headR * 0.2);
    c.rotation.x = -0.5;
    head.add(c);
  }

  // cauda em leque
  const tail = new THREE.Group();
  tail.position.set(0, bodyY + h * 0.2, -len * 0.35);
  for (let i = 0; i < s.tail.fan; i++) {
    const a = s.tail.fan === 1 ? 0 : ((i / (s.tail.fan - 1)) - 0.5) * s.tail.spread;
    const wrap = new THREE.Group();
    wrap.rotation.y = a;
    const fg = new THREE.BoxGeometry(s.tail.len * 0.22, 0.012, s.tail.len);
    fg.translate(0, 0, -s.tail.len / 2);
    const f = new THREE.Mesh(fg, m.fur);
    f.rotation.x = s.tail.up;
    wrap.add(f);
    tail.add(wrap);
  }
  body.add(tail);

  // asas (flancos achatados)
  const wings: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * w * 0.46, bodyY + h * 0.1, len * 0.1);
    pivot.add(blob(m.limb, w * 0.14, h * 0.75, len * 0.55, 0, 0, -len * 0.2, [6, 5]));
    body.add(pivot);
    wings.push(pivot);
  }

  root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });

  return {
    id: 'partridge', root, body, neck, head, tail, ears: [], wings, legs,
    gait: 'walk', restNeck: s.neck.angle, size: new THREE.Vector3(),
  };
}

/* ------------------------------------------------------------------ */
/* Espécies                                                            */
/* ------------------------------------------------------------------ */
/* Proporções baseadas em medidas reais (metros). "cernelha" = altura nos
 * ombros. Altura da cernelha ≈ legLen + 0.7 * body.h (+ corcova).
 * rumpDrop > 0 = garupa mais baixa que os ombros; < 0 = garupa mais alta. */

const Q: QuadSpec = {
  kind: 'quad', scale: 1,
  palette: { back: '#7a5a3a', belly: '#c8b08a' },
  body: { len: 1.2, h: 0.5, w: 0.35 },
  chest: 1, hump: 0, haunch: 0.3, ruff: 0, bristles: 0, bristleSize: 1, rumpDrop: 0,
  legLen: 0.6, legThick: 0.05, paw: false,
  neck: { len: 0.4, thick: 0.12, angle: 0.7 }, headDown: 0.5,
  head: { len: 0.35, thick: 0.09, snout: 0.5 },
  ear: { len: 0.12, w: 0.05, tilt: 0.3, spread: 0.5 },
  tail: { len: 0.2, thick: 0.05, up: 0.3, puff: false },
  gait: 'trot',
};
const q = (o: Partial<QuadSpec>): QuadSpec => ({ ...Q, ...o });

// Cervo: cernelha ~1,0 m, corpo esguio, pescoço fino, patas finas
const DEER = q({
  palette: { back: '#7a4e2c', belly: '#d2b48c', legs: '#9a7a52', dark: '#1c1410' },
  body: { len: 1.25, h: 0.48, w: 0.3 }, haunch: 0.25, rumpDrop: -0.06,
  legLen: 0.66, legThick: 0.042,
  neck: { len: 0.5, thick: 0.09, angle: 0.6 }, headDown: 0.5,
  head: { len: 0.33, thick: 0.075, snout: 0.5 },
  ear: { len: 0.15, w: 0.05, tilt: 0.25, spread: 0.7 },
  tail: { len: 0.15, thick: 0.04, up: 0.4, puff: false },
  antlers: { type: 'branched', size: 0.4, tines: 3 },
});

// Alce: cernelha ~1,95 m (com corcova), patas muito longas, cabeça longa e caída
const MOOSE = q({
  palette: { back: '#32241b', belly: '#5a4636', legs: '#85766a', dark: '#120d0a' },
  body: { len: 2.2, h: 0.85, w: 0.6 }, hump: 0.3, haunch: 0.15, rumpDrop: 0.05,
  legLen: 1.15, legThick: 0.07,
  neck: { len: 0.6, thick: 0.2, angle: 0.9 }, headDown: 0.9,
  head: { len: 0.75, thick: 0.15, snout: 0.8 },
  ear: { len: 0.24, w: 0.08, tilt: 0.2, spread: 0.9 },
  tail: { len: 0.1, thick: 0.04, up: 0.2, puff: false },
  antlers: { type: 'palmate', size: 0.7 }, dewlap: true,
});

// Javali: cernelha ~0,85 m, corpo compacto, patas curtas, ombros altos e garupa baixa
const BOAR = q({
  palette: { back: '#3a3028', belly: '#5a4a3c', dark: '#120e0b', bone: '#e2d8bc' },
  body: { len: 1.15, h: 0.5, w: 0.34 }, hump: 0.25, haunch: 0.2, rumpDrop: 0.1, bristles: 6,
  legLen: 0.42, legThick: 0.05,
  neck: { len: 0.14, thick: 0.22, angle: 0.5 }, headDown: 0.45,
  head: { len: 0.46, thick: 0.13, snout: 0.42 },
  ear: { len: 0.12, w: 0.055, tilt: 0.1, spread: 0.6 },
  tail: { len: 0.2, thick: 0.02, up: 0.5, puff: false },
  tusks: 0.6,
});

// Urso: cernelha ~1,1 m (corcova), corpo longo e largo, patas curtas e grossas
const BEAR = q({
  palette: { back: '#3d2a1c', belly: '#4f3a28', dark: '#120d09' },
  body: { len: 1.5, h: 0.62, w: 0.55 }, hump: 0.3, chest: 1.05, haunch: 0.2, rumpDrop: 0.05,
  legLen: 0.5, legThick: 0.11, paw: true,
  neck: { len: 0.22, thick: 0.24, angle: 0.7 }, headDown: 0.4,
  head: { len: 0.3, thick: 0.14, snout: 0.55 },
  ear: { len: 0.06, w: 0.07, tilt: 0, spread: 0.5 },
  tail: { len: 0.1, thick: 0.05, up: 0.1, puff: true },
});

const SPECIES: Record<AnimalId, QuadSpec | BirdSpec> = {
  deer: DEER,
  moose: MOOSE,
  boar: BOAR,
  bear: BEAR,

  // Lebre: cernelha ~0,28 m, garupa alta, orelhas de ~11 cm
  hare: q({
    palette: { back: '#8a6a45', belly: '#d8c9a8', legs: '#a38660', dark: '#2a1c12' },
    body: { len: 0.38, h: 0.17, w: 0.12 }, haunch: 1.0, rumpDrop: -0.3,
    legLen: 0.17, legThick: 0.028,
    neck: { len: 0.08, thick: 0.05, angle: 0.9 }, headDown: 0.35,
    head: { len: 0.13, thick: 0.045, snout: 0.5 },
    ear: { len: 0.11, w: 0.03, tilt: 0.35, spread: 0.2 },
    tail: { len: 0.07, thick: 0.035, up: 0.3, puff: true },
    gait: 'bound',
  }),

  // Coelho: cernelha ~0,21 m, mais redondo, orelhas curtas (~7,5 cm)
  rabbit: q({
    palette: { back: '#6e6458', belly: '#cfc4b0', legs: '#867a6a', dark: '#241a12' },
    body: { len: 0.3, h: 0.14, w: 0.11 }, haunch: 0.8, rumpDrop: -0.2,
    legLen: 0.11, legThick: 0.024,
    neck: { len: 0.06, thick: 0.045, angle: 0.8 }, headDown: 0.35,
    head: { len: 0.1, thick: 0.04, snout: 0.55 },
    ear: { len: 0.075, w: 0.028, tilt: 0.2, spread: 0.3 },
    tail: { len: 0.05, thick: 0.03, up: 0.3, puff: true },
    gait: 'bound',
  }),

  // Lobo: cernelha ~0,75 m, tórax profundo e estreito, patas longas, focinho longo
  wolf: q({
    palette: { back: '#6f6c66', belly: '#cfc8bb', legs: '#8e8a80', dark: '#141210', eye: '#e8c24a' },
    body: { len: 0.9, h: 0.32, w: 0.2 }, chest: 1.1, ruff: 0.3, haunch: 0.15,
    legLen: 0.53, legThick: 0.035, paw: true,
    neck: { len: 0.25, thick: 0.09, angle: 1.0 }, headDown: 0.55,
    head: { len: 0.28, thick: 0.075, snout: 0.5 },
    ear: { len: 0.1, w: 0.045, tilt: 0, spread: 0.1 },
    tail: { len: 0.38, thick: 0.05, up: -0.35, puff: false },
  }),

  // Puma: cernelha ~0,68 m, corpo longo e baixo, cabeça pequena e redonda, cauda longa
  cougar: q({
    palette: { back: '#a8825a', belly: '#e0cfae', legs: '#b99468', dark: '#1a120c', eye: '#d6c25a' },
    body: { len: 0.95, h: 0.3, w: 0.22 }, haunch: 0.35, rumpDrop: -0.05,
    legLen: 0.45, legThick: 0.045, paw: true,
    neck: { len: 0.2, thick: 0.1, angle: 0.95 }, headDown: 0.6,
    head: { len: 0.22, thick: 0.09, snout: 0.7 },
    ear: { len: 0.055, w: 0.04, tilt: 0, spread: 0.4 },
    tail: { len: 0.8, thick: 0.04, up: -0.12, puff: false },
  }),

  // Raposa: cernelha ~0,40 m, esguia, cauda volumosa
  fox: q({
    palette: { back: '#c4592a', belly: '#efe6d6', legs: '#2a2018', dark: '#120c08' },
    body: { len: 0.55, h: 0.2, w: 0.14 }, haunch: 0.15,
    legLen: 0.26, legThick: 0.022, paw: true,
    neck: { len: 0.12, thick: 0.065, angle: 1.0 }, headDown: 0.5,
    head: { len: 0.17, thick: 0.055, snout: 0.35 },
    ear: { len: 0.08, w: 0.035, tilt: 0, spread: 0.15 },
    tail: { len: 0.4, thick: 0.07, up: -0.1, puff: false },
  }),

  // Guaxinim/texugo: cernelha ~0,29 m, baixo, atarracado, barriga quase no chão
  badger_raccoon: q({
    palette: { back: '#6b6b68', belly: '#8d8a84', legs: '#2f2c2a', dark: '#100e0d' },
    body: { len: 0.5, h: 0.25, w: 0.24 }, haunch: 0.3, ruff: 0.1,
    legLen: 0.12, legThick: 0.035, paw: true,
    neck: { len: 0.07, thick: 0.1, angle: 0.8 }, headDown: 0.45,
    head: { len: 0.14, thick: 0.065, snout: 0.45 },
    ear: { len: 0.045, w: 0.035, tilt: 0, spread: 0.4 },
    tail: { len: 0.25, thick: 0.055, up: -0.2, puff: false },
  }),

  // Perdiz: ~30 cm de comprimento total, redonda, cabeça pequena
  partridge: {
    kind: 'bird', scale: 1,
    palette: { back: '#7a6a4a', belly: '#c9bb98', legs: '#b8793a', dark: '#1a120c', bone: '#8a6a3a' },
    body: { len: 0.22, h: 0.14, w: 0.12 }, legLen: 0.06, legThick: 0.009,
    neck: { len: 0.04, thick: 0.03, angle: 0.5 }, headR: 0.022, beak: 0.02,
    tail: { len: 0.08, fan: 5, spread: 0.5, up: 0.2 },
  },

  // Peru selvagem: ~0,9 m de altura, pescoço fino, cabeça pequena, leque grande
  wild_turkey: {
    kind: 'bird', scale: 1,
    palette: { back: '#3a2c1f', belly: '#5a4430', legs: '#9a5a4a', dark: '#120d09', bone: '#c9b99a' },
    body: { len: 0.62, h: 0.34, w: 0.3 }, legLen: 0.3, legThick: 0.02,
    neck: { len: 0.3, thick: 0.035, angle: 0.3 }, headR: 0.03, beak: 0.03,
    tail: { len: 0.35, fan: 13, spread: 1.9, up: 0.4 }, wattle: true,
  },

  /* --- Lendários: mesma base, escala maior, brilho e detalhes próprios --- */
  legendary_scar_bear: {
    ...BEAR, scale: 1.35,
    palette: { back: '#241911', belly: '#33261a', dark: '#0c0806', pattern: 'scars', eye: '#ff5a2a', noise: 0.14 },
    ruff: 0.2,
  },
  legendary_ghost_stag: {
    ...DEER, scale: 1.25,
    palette: { back: '#e4e2dc', belly: '#f4f1ea', legs: '#d4d0c8', dark: '#b88a8a', bone: '#f2efe4', eye: '#c25a6a', glow: 0.22, noise: 0.05 },
    antlers: { type: 'branched', size: 0.7, tines: 5 },
  },
  legendary_iron_boar: {
    ...BOAR, scale: 1.45,
    palette: { back: '#1d1b1c', belly: '#34333a', dark: '#09090a', bone: '#cfc9b4', pattern: 'iron', eye: '#ff7a2a' },
    bristles: 9, bristleSize: 2, tusks: 1.6,
  },
};

/* ------------------------------------------------------------------ */
/* API pública                                                         */
/* ------------------------------------------------------------------ */

export function createAnimal(id: AnimalId, opts: { seed?: number; flatShading?: boolean } = {}): AnimalRig {
  const spec = SPECIES[id];
  const seed = opts.seed ?? 7;
  const flat = opts.flatShading ?? true; // false = shading suave (mais orgânico)
  const rig = spec.kind === 'quad' ? buildQuad(spec, seed, flat) : buildBird(spec, seed, flat);
  rig.id = id;
  rig.root.scale.setScalar(spec.scale);
  rig.root.updateMatrixWorld(true);
  new THREE.Box3().setFromObject(rig.root).getSize(rig.size);
  return rig;
}

/** speed: 0 = parado (respiração/idle), 1 = corrida. */
export function animateAnimal(rig: AnimalRig, time: number, speed = 0) {
  const f = 3 + speed * 7;
  const amp = 0.55 * Math.min(1, speed);

  for (const l of rig.legs) {
    const a = time * f + l.phase;
    l.hip.rotation.x = l.restHip + Math.sin(a) * amp * (l.hind ? 0.9 : 1);
    l.knee.rotation.x = l.restKnee + Math.max(0, -Math.cos(a)) * amp * 0.9;
  }

  const bob = rig.gait === 'bound' ? 0.06 : 0.025;
  rig.body.position.y = Math.abs(Math.sin(time * f)) * bob * speed;
  rig.body.scale.y = 1 + Math.sin(time * 1.8) * 0.012; // respiração

  rig.neck.rotation.x = rig.restNeck + Math.sin(time * 0.6) * 0.03 + Math.sin(time * f) * 0.05 * speed;
  if (rig.tail) rig.tail.rotation.y = Math.sin(time * 1.5) * 0.2;
  rig.ears.forEach((e, i) => { e.rotation.y = Math.sin(time * 0.9 + i * 2) * 0.06; });
}

export const ANIMAL_IDS = Object.keys(SPECIES) as AnimalId[];
