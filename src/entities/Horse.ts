import * as THREE from 'three';

export type HorseRole = 'wild' | 'town' | 'stable' | 'law' | 'player';
type HorseOwner = 'none' | 'player' | 'town' | 'law';

interface LegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  hind: boolean;
  phase: number;
  restHip: number;
  restKnee: number;
}

interface CoatPalette {
  body: number;
  lower: number;
  mane: number;
  muzzle: number;
}

const PIVOT_Y = 1.05;
const NECK_ANGLE = 0.50;
const HEAD_DOWN = 0.28;
const FOLLOW_DISTANCE = 3.5;
const BUCK_DURATION = 1.1;
const DEATH_DURATION = 0.85;

const COATS: CoatPalette[] = [
  // Castanho
  { body: 0x8b4a24, lower: 0x713a1a, mane: 0x572c14, muzzle: 0x6a4028 },
  // Baio (pontas pretas)
  { body: 0x7d4b26, lower: 0x241b15, mane: 0x1a1410, muzzle: 0x4a3528 },
  // Preto
  { body: 0x2a2725, lower: 0x1c1a19, mane: 0x131110, muzzle: 0x3d3834 },
  // Pampa (dun / palomino)
  { body: 0xc5a169, lower: 0xa28251, mane: 0xdccca8, muzzle: 0x8e724e },
  // Cinza
  { body: 0x97938c, lower: 0x7e7a74, mane: 0x5e5b56, muzzle: 0x66625d },
];

/** PRNG determinístico (mulberry32), mesmo estilo de animalModels.ts. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jitterColor(hex: number, rng: () => number): THREE.Color {
  return new THREE.Color(hex).offsetHSL(
    (rng() - 0.5) * 0.018,
    (rng() - 0.5) * 0.06,
    (rng() - 0.5) * 0.05,
  );
}

/** Elipsoide facetado (poucos segmentos) para o estilo low-poly retrô. */
function blob(
  mat: THREE.Material,
  sx: number, sy: number, sz: number,
  x = 0, y = 0, z = 0,
  seg: [number, number] = [8, 6],
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, seg[0], seg[1]), mat);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Caixa fina ligando dois pontos (rédeas, correias). */
function strap(
  a: THREE.Vector3, b: THREE.Vector3, thickness: number, mat: THREE.Material,
): THREE.Mesh {
  const delta = new THREE.Vector3().subVectors(b, a);
  const len = delta.length();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, thickness, len), mat);
  mesh.position.copy(a).addScaledVector(delta, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), delta.normalize());
  return mesh;
}

/**
 * Cavalo procedural do Velho Oeste.
 * Convenção: +Z = frente, +Y = cima, cascos em y = 0 (relativo ao group).
 * Todos os objetos descendentes recebem userData.horseId para raycast da Engine.
 */
export class Horse {
  private static nextId = 1;

  readonly id = Horse.nextId++;
  readonly group = new THREE.Group();
  readonly role: HorseRole;
  owner: HorseOwner;
  stolen = false;
  tamed: boolean;
  mounted = false;
  health = 100;
  dead = false;
  buckTimer = 0;

  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly rig = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly ears: THREE.Group[] = [];
  private readonly legs: LegRig[] = [];
  private readonly phaseSeed: number;
  private readonly deathDir: number;
  private readonly rng: () => number;
  private readonly spawnX: number;
  private readonly spawnZ: number;

  private deathTime = 0;
  private wanderTargetX = 0;
  private wanderTargetZ = 0;
  private wanderTimer = 0;
  private wanderPause = 0;

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  constructor(
    role: HorseRole,
    position: THREE.Vector3,
    getGroundHeight: (x: number, z: number) => number,
    opts?: { saddle?: boolean; seed?: number },
  ) {
    this.role = role;
    this.getGroundHeight = getGroundHeight;
    this.spawnX = position.x;
    this.spawnZ = position.z;

    const seed = opts?.seed ?? this.id * 31 + 7;
    this.rng = makeRng(seed);
    this.phaseSeed = this.rng() * Math.PI * 2;
    this.deathDir = this.rng() < 0.5 ? -1 : 1;

    this.owner = role === 'wild' ? 'none'
      : role === 'law' ? 'law'
      : role === 'player' ? 'player'
      : 'town';
    this.tamed = role !== 'wild';

    this.group.position.set(position.x, getGroundHeight(position.x, position.z), position.z);
    this.group.userData['horseId'] = this.id;

    this.buildModel(Boolean(opts?.saddle), seed);

    this.group.traverse((obj) => {
      obj.userData['horseId'] = this.id;
      if (obj instanceof THREE.Mesh) obj.castShadow = true;
    });

    this.group.rotation.y = this.rng() * Math.PI * 2;
  }

  /* ---------------------------------------------------------------- */
  /* Modelo                                                            */
  /* ---------------------------------------------------------------- */

  private buildModel(saddle: boolean, seed: number): void {
    const coat = COATS[seed % COATS.length];
    const bodyMat = new THREE.MeshLambertMaterial({ color: jitterColor(coat.body, this.rng), flatShading: true });
    const lowerMat = new THREE.MeshLambertMaterial({ color: jitterColor(coat.lower, this.rng), flatShading: true });
    const maneMat = new THREE.MeshLambertMaterial({ color: jitterColor(coat.mane, this.rng), flatShading: true });
    const muzzleMat = new THREE.MeshLambertMaterial({ color: jitterColor(coat.muzzle, this.rng), flatShading: true });
    const hoofMat = new THREE.MeshLambertMaterial({ color: 0x1d1916, flatShading: true });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0e0b09 });

    // Pivô da animação (buck / queda) na altura do centro do tronco.
    this.rig.position.y = PIVOT_Y;
    this.group.add(this.rig);

    const parts = new THREE.Group();
    parts.position.y = -PIVOT_Y;
    this.rig.add(parts);

    // --- Tronco: barriga + peito + garupa + ancas fundidos ---
    parts.add(blob(bodyMat, 0.62, 0.62, 1.72, 0, 1.25, 0));
    parts.add(blob(bodyMat, 0.66, 0.68, 0.74, 0, 1.30, 0.72)); // peito
    parts.add(blob(bodyMat, 0.62, 0.64, 0.76, 0, 1.26, -0.70)); // garupa
    for (const sx of [-1, 1]) {
      parts.add(blob(bodyMat, 0.34, 0.56, 0.60, sx * 0.27, 1.22, -0.66)); // ancas
      parts.add(blob(bodyMat, 0.30, 0.52, 0.46, sx * 0.25, 1.24, 0.62)); // ombros
    }

    // --- 4 patas articuladas: quadril -> joelho -> casco ---
    const upperLen = 0.50;
    const lowerLen = 0.40;
    const hipY = 1.02;
    const legSpots: [number, number, boolean, number][] = [
      [-0.26, 0.64, false, 0],
      [0.26, 0.64, false, Math.PI],
      [-0.26, -0.64, true, Math.PI],
      [0.26, -0.64, true, 0],
    ];
    for (const [x, z, hind, phase] of legSpots) {
      const restHip = hind ? -0.22 : 0;
      const restKnee = hind ? 0.40 : 0;

      const hip = new THREE.Group();
      hip.position.set(x, hipY, z);
      hip.rotation.x = restHip;

      const upperGeo = new THREE.CylinderGeometry(0.095, 0.075, upperLen, 6);
      upperGeo.translate(0, -upperLen / 2, 0);
      hip.add(new THREE.Mesh(upperGeo, bodyMat));

      const knee = new THREE.Group();
      knee.position.y = -upperLen;
      knee.rotation.x = restKnee;

      const lowerGeo = new THREE.CylinderGeometry(0.068, 0.055, lowerLen, 6);
      lowerGeo.translate(0, -lowerLen / 2, 0);
      knee.add(new THREE.Mesh(lowerGeo, lowerMat));

      const hoofGeo = new THREE.BoxGeometry(0.14, 0.11, 0.16);
      hoofGeo.translate(0, -lowerLen - 0.055, 0.01);
      knee.add(new THREE.Mesh(hoofGeo, hoofMat));

      hip.add(knee);
      parts.add(hip);
      this.legs.push({ hip, knee, hind, phase, restHip, restKnee });
    }

    // --- Pescoço angulado ---
    this.neck.position.set(0, 1.46, 0.84);
    this.neck.rotation.x = NECK_ANGLE;
    const neckLen = 0.72;
    const neckGeo = new THREE.CylinderGeometry(0.15, 0.22, neckLen, 7);
    neckGeo.translate(0, neckLen / 2, 0);
    this.neck.add(new THREE.Mesh(neckGeo, bodyMat));
    parts.add(this.neck);

    // Crina: tufos facetados ao longo da parte de trás do pescoço
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const h = 0.12 + this.rng() * 0.06;
      const g = new THREE.BoxGeometry(0.08, h, 0.13);
      const tuft = new THREE.Mesh(g, maneMat);
      tuft.position.set(0, 0.08 + t * (neckLen - 0.12), -0.18 - t * 0.02);
      tuft.rotation.x = -0.45 - this.rng() * 0.2;
      tuft.rotation.z = (this.rng() - 0.5) * 0.15;
      this.neck.add(tuft);
    }

    // --- Cabeça, focinho, olhos, orelhas ---
    this.head.position.y = neckLen;
    this.head.rotation.x = -NECK_ANGLE + HEAD_DOWN;
    this.neck.add(this.head);

    this.head.add(blob(bodyMat, 0.24, 0.25, 0.44, 0, 0.02, 0.20));
    this.head.add(blob(muzzleMat, 0.19, 0.18, 0.24, 0, -0.04, 0.46, [7, 5]));
    for (const sx of [-1, 1]) {
      this.head.add(blob(eyeMat, 0.045, 0.045, 0.045, sx * 0.118, 0.07, 0.24, [5, 4]));
      const nostril = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.02), hoofMat);
      nostril.position.set(sx * 0.055, -0.02, 0.56);
      this.head.add(nostril);

      const ear = new THREE.Group();
      ear.position.set(sx * 0.09, 0.14, 0.05);
      ear.rotation.z = -sx * 0.22;
      const earGeo = new THREE.ConeGeometry(0.045, 0.17, 4);
      earGeo.translate(0, 0.085, 0);
      earGeo.scale(1, 1, 0.5);
      ear.add(new THREE.Mesh(earGeo, bodyMat));
      this.head.add(ear);
      this.ears.push(ear);
    }
    // Topete
    const forelock = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.16), maneMat);
    forelock.position.set(0, 0.16, 0.10);
    forelock.rotation.x = 0.5;
    this.head.add(forelock);

    // --- Cauda ---
    this.tail.position.set(0, 1.32, -0.98);
    this.tail.rotation.x = 0.35;
    const tailGeo = new THREE.CylinderGeometry(0.055, 0.11, 0.72, 5);
    tailGeo.translate(0, -0.36, 0);
    this.tail.add(new THREE.Mesh(tailGeo, maneMat));
    const tip = blob(maneMat, 0.16, 0.24, 0.14, 0, -0.72, -0.02, [6, 5]);
    this.tail.add(tip);
    parts.add(this.tail);

    // --- Sela e rédeas ---
    if (saddle) {
      this.buildSaddle(parts, muzzleMat);
    }
  }

  private buildSaddle(parts: THREE.Group, bitMat: THREE.Material): void {
    const leatherMat = new THREE.MeshLambertMaterial({ color: 0x4a2c18, flatShading: true });
    const blanketMat = new THREE.MeshLambertMaterial({ color: 0x8a3a28, flatShading: true });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x8a8272, flatShading: true });

    const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.05, 0.86), blanketMat);
    blanket.position.set(0, 1.58, 0.02);
    parts.add(blanket);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.10, 0.60), leatherMat);
    seat.position.set(0, 1.65, 0.02);
    parts.add(seat);
    const cantle = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.09), leatherMat);
    cantle.position.set(0, 1.72, -0.28);
    cantle.rotation.x = -0.25;
    parts.add(cantle);
    const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.14, 0.09), leatherMat);
    pommel.position.set(0, 1.72, 0.32);
    pommel.rotation.x = 0.25;
    parts.add(pommel);

    // Cincha e estribos
    const cinch = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.08), leatherMat);
    cinch.position.set(0, 1.25, 0.14);
    parts.add(cinch);
    for (const sx of [-1, 1]) {
      const stirrupStrap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.52, 0.05), leatherMat);
      stirrupStrap.position.set(sx * 0.33, 1.36, 0.06);
      parts.add(stirrupStrap);
      const stirrup = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.16), metalMat);
      stirrup.position.set(sx * 0.33, 1.08, 0.06);
      parts.add(stirrup);
    }

    // Freio e rédeas (posição de repouso da cabeça aproximada)
    const bitY = 1.93;
    const bitZ = 1.68;
    const pommelZ = 0.35;
    for (const sx of [-1, 1]) {
      const bit = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), metalMat);
      bit.position.set(sx * 0.11, bitY, bitZ);
      parts.add(bit);
      parts.add(strap(
        new THREE.Vector3(sx * 0.11, bitY, bitZ),
        new THREE.Vector3(sx * 0.19, 1.72, pommelZ),
        0.022,
        leatherMat,
      ));
      parts.add(strap(
        new THREE.Vector3(sx * 0.11, bitY, bitZ),
        new THREE.Vector3(sx * 0.09, 2.13, 1.24),
        0.020,
        bitMat,
      ));
    }
  }

  /* ---------------------------------------------------------------- */
  /* API de montaria e dano                                            */
  /* ---------------------------------------------------------------- */

  mount(): void {
    if (this.dead) return;
    const wasUntamed = !this.tamed;
    this.mounted = true;
    this.tamed = true;
    this.buckTimer = wasUntamed ? BUCK_DURATION : 0;
  }

  dismount(): void {
    this.mounted = false;
    this.buckTimer = 0;
  }

  takeDamage(amount: number): void {
    if (this.dead || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health === 0) {
      this.dead = true;
      this.mounted = false;
      this.buckTimer = 0;
      this.deathTime = 0;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Atualização                                                       */
  /* ---------------------------------------------------------------- */

  update(dt: number, time: number, playerPos: THREE.Vector3, followPlayer: boolean): void {
    if (this.dead) {
      this.updateDeath(Math.min(dt, 0.05));
      this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
      return;
    }

    const step = Math.min(Math.max(dt, 0), 0.05);
    this.resetPose();

    if (this.buckTimer > 0) {
      this.buckTimer = Math.max(0, this.buckTimer - step);
      this.animateBuck(time);
    } else if (this.mounted) {
      // A Engine controla a posição do cavalo montado; apenas anima o galope.
      this.animateGait(time, 1, true);
    } else if (this.owner === 'player' && followPlayer) {
      const speed01 = this.followPlayerStep(step, playerPos);
      this.animateGait(time, speed01, false);
    } else if (this.role === 'wild' && !this.tamed) {
      const speed01 = this.wanderStep(step);
      if (speed01 > 0.01) this.animateGait(time, speed01 * 0.6, false);
      else this.animateIdle(time);
    } else {
      this.animateIdle(time);
    }

    this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
  }

  private resetPose(): void {
    this.rig.position.set(0, PIVOT_Y, 0);
    this.rig.rotation.set(0, 0, 0);
    this.rig.scale.set(1, 1, 1);
    this.neck.rotation.x = NECK_ANGLE;
    this.head.rotation.x = -NECK_ANGLE + HEAD_DOWN;
    this.head.rotation.y = 0;
    this.tail.rotation.x = 0.35;
    this.tail.rotation.y = 0;
    this.tail.rotation.z = 0;
  }

  private updateDeath(dt: number): void {
    this.deathTime += dt;
    const t = Math.min(1, this.deathTime / DEATH_DURATION);
    const ease = 1 - Math.pow(1 - t, 3);
    this.resetPose();

    // Dobra as patas e tomba de lado suavemente até ficar deitado.
    for (const leg of this.legs) {
      leg.hip.rotation.x = leg.restHip + ease * (leg.hind ? 0.55 : -0.55);
      leg.knee.rotation.x = leg.restKnee + ease * 0.35;
    }
    this.rig.rotation.z = this.deathDir * (Math.PI / 2) * ease;
    this.rig.position.set(this.deathDir * 0.16 * ease, PIVOT_Y - 0.70 * ease, 0);
    this.neck.rotation.x = NECK_ANGLE + 0.30 * ease;
    this.head.rotation.x = -NECK_ANGLE + HEAD_DOWN + 0.20 * ease;
    this.tail.rotation.z = this.deathDir * 0.28 * ease;
  }

  private animateBuck(time: number): void {
    const strength = Math.min(1, this.buckTimer / BUCK_DURATION);
    const phase = time * 11;
    const kick = Math.sin(phase);
    const up = Math.max(0, kick);

    this.rig.rotation.x = -0.26 * kick * strength;
    this.rig.position.y = PIVOT_Y + up * 0.14 * strength;
    this.neck.rotation.x = NECK_ANGLE - 0.18 * kick * strength;
    this.head.rotation.x = -NECK_ANGLE + HEAD_DOWN - 0.12 * kick * strength;
    this.tail.rotation.x = 0.35 + 0.35 * up * strength;
    this.tail.rotation.y = Math.sin(phase * 0.7) * 0.35 * strength;

    for (const leg of this.legs) {
      if (leg.hind) {
        leg.hip.rotation.x = leg.restHip - 0.65 * up * strength;
        leg.knee.rotation.x = leg.restKnee + 0.45 * up * strength;
      } else {
        leg.hip.rotation.x = leg.restHip + 0.25 * up * strength;
        leg.knee.rotation.x = leg.restKnee;
      }
    }
  }

  private animateGait(time: number, speed01: number, gallop: boolean): void {
    const s = THREE.MathUtils.clamp(speed01, 0, 1);
    const freq = 3.5 + s * 7.5;
    const t = time * freq + this.phaseSeed;
    const amp = (gallop ? 0.62 : 0.52) * s;
    const phases = gallop ? [0, 0.45, Math.PI, Math.PI + 0.45] : [0, Math.PI, Math.PI, 0];

    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      const a = t + phases[i];
      leg.hip.rotation.x = leg.restHip + Math.sin(a) * amp * (leg.hind ? 0.9 : 1);
      leg.knee.rotation.x = leg.restKnee + Math.max(0, -Math.cos(a)) * amp * 0.85;
    }

    this.rig.position.y = PIVOT_Y + Math.abs(Math.sin(t)) * (gallop ? 0.075 : 0.04) * s;
    this.rig.rotation.x = Math.sin(t) * 0.03 * s;
    this.rig.scale.y = 1 + Math.sin(time * 1.8 + this.phaseSeed) * 0.012;
    this.neck.rotation.x = NECK_ANGLE + Math.sin(t) * 0.07 * s + Math.sin(time * 0.6 + this.phaseSeed) * 0.03;
    this.head.rotation.x = -NECK_ANGLE + HEAD_DOWN - Math.sin(t) * 0.05 * s;
    this.tail.rotation.x = 0.35 + 0.18 * s;
    this.tail.rotation.y = Math.sin(time * 2.2 + this.phaseSeed) * 0.25 + Math.sin(t) * 0.12 * s;
    this.ears.forEach((ear, i) => {
      ear.rotation.y = Math.sin(time * 0.9 + i * 1.7 + this.phaseSeed) * 0.06;
    });
  }

  private animateIdle(time: number): void {
    const t = time + this.phaseSeed;
    this.rig.scale.y = 1 + Math.sin(t * 1.7) * 0.014;
    this.rig.rotation.z = Math.sin(t * 0.45) * 0.012;
    this.neck.rotation.x = NECK_ANGLE + Math.sin(t * 0.6) * 0.05;
    this.head.rotation.x = -NECK_ANGLE + HEAD_DOWN + Math.sin(t * 0.75) * 0.09;
    this.head.rotation.y = Math.sin(t * 0.35) * 0.12;
    this.tail.rotation.x = 0.35 + Math.sin(t * 0.9) * 0.06;
    this.tail.rotation.y = Math.sin(t * 1.4) * 0.28;
    this.tail.rotation.z = Math.sin(t * 0.8) * 0.08;
    this.ears.forEach((ear, i) => {
      ear.rotation.y = Math.sin(t * 0.9 + i * 1.7) * 0.08;
    });
  }

  private rotateTowards(dx: number, dz: number, dt: number): void {
    const target = Math.atan2(dx, dz);
    const current = this.group.rotation.y;
    const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
    this.group.rotation.y = current + diff * (1 - Math.exp(-5 * dt));
  }

  private followPlayerStep(dt: number, playerPos: THREE.Vector3): number {
    const dx = playerPos.x - this.group.position.x;
    const dz = playerPos.z - this.group.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= FOLLOW_DISTANCE + 0.25 || dist < 0.001) return 0;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const speed = Math.min(4.2, 2.0 + (dist - FOLLOW_DISTANCE) * 0.6);
    const move = Math.min(speed * dt, dist - FOLLOW_DISTANCE);
    this.group.position.x += dirX * move;
    this.group.position.z += dirZ * move;
    this.rotateTowards(dirX, dirZ, dt);
    return THREE.MathUtils.clamp(move / Math.max(speed * dt, 0.0001), 0, 1);
  }

  private wanderStep(dt: number): number {
    const x = this.group.position.x;
    const z = this.group.position.z;

    if (this.wanderPause > 0) {
      this.wanderPause -= dt;
      return 0;
    }

    this.wanderTimer -= dt;
    const tx = this.wanderTargetX - x;
    const tz = this.wanderTargetZ - z;
    const dist = Math.hypot(tx, tz);

    if (this.wanderTimer <= 0 || dist < 0.4) {
      // Novo destino dentro de um raio pequeno ao redor do spawn
      const angle = this.rng() * Math.PI * 2;
      const radius = 1.5 + this.rng() * 3.0;
      this.wanderTargetX = this.spawnX + Math.cos(angle) * radius;
      this.wanderTargetZ = this.spawnZ + Math.sin(angle) * radius;
      this.wanderTimer = 3 + this.rng() * 4;
      if (this.rng() < 0.3) {
        this.wanderPause = 1.2 + this.rng() * 2;
        return 0;
      }
      return 0;
    }

    const speed = 1.15;
    const dirX = tx / dist;
    const dirZ = tz / dist;
    const move = Math.min(speed * dt, dist);
    this.group.position.x += dirX * move;
    this.group.position.z += dirZ * move;
    this.rotateTowards(dirX, dirZ, dt);
    return 0.65;
  }
}
