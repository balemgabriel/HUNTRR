import * as THREE from 'three';

export type AnimalSpecies = 'rabbit' | 'hare' | 'deer' | 'moose';
export type AnimalState = 'IDLE' | 'WANDER' | 'DEAD';

export interface AnimalDef {
  species: AnimalSpecies;
  name: string;
  scale: number;
  speed: number;
  health: number;
  bodyColor: number;
  bellyColor: number;
  carcassSize: 'small' | 'medium' | 'large';
  peltItem: 'pelt_rabbit' | 'pelt_deer' | 'pelt_hare' | 'pelt_moose';
  meatAmount: number;
}

export const ANIMAL_DEFS: Record<AnimalSpecies, AnimalDef> = {
  rabbit: {
    species: 'rabbit',
    name: 'Coelho',
    scale: 0.45,
    speed: 1.2,
    health: 25,
    bodyColor: 0x9a7a5a,
    bellyColor: 0xc9b08a,
    carcassSize: 'small',
    peltItem: 'pelt_rabbit',
    meatAmount: 1,
  },
  hare: {
    species: 'hare',
    name: 'Lebre',
    scale: 0.52,
    speed: 1.5,
    health: 28,
    bodyColor: 0xa38663,
    bellyColor: 0xd2bea0,
    carcassSize: 'small',
    peltItem: 'pelt_hare',
    meatAmount: 1,
  },
  deer: {
    species: 'deer',
    name: 'Cervo',
    scale: 1.0,
    speed: 1.6,
    health: 80,
    bodyColor: 0x8a6542,
    bellyColor: 0xbfa07a,
    carcassSize: 'medium',
    peltItem: 'pelt_deer',
    meatAmount: 3,
  },
  moose: {
    species: 'moose',
    name: 'Alce',
    scale: 1.45,
    speed: 1.1,
    health: 140,
    bodyColor: 0x5a4635,
    bellyColor: 0x8a7660,
    carcassSize: 'large',
    peltItem: 'pelt_moose',
    meatAmount: 5,
  },
};

let NEXT_ANIMAL_ID = 1;

export class Animal {
  readonly id = NEXT_ANIMAL_ID++;
  readonly def: AnimalDef;
  readonly group: THREE.Group;
  readonly meshRoot: THREE.Group;
  state: AnimalState = 'IDLE';
  health: number;
  harvested = false;

  private wanderTarget: THREE.Vector3 | null = null;
  private idleTimer = 1 + Math.random() * 3;
  private wanderTimer = 0;
  private readonly worldRadius: number;

  constructor(
    species: AnimalSpecies,
    position: THREE.Vector3,
    private readonly getGroundHeight: (x: number, z: number) => number,
    worldRadius: number,
  ) {
    this.def = ANIMAL_DEFS[species];
    this.health = this.def.health;
    this.worldRadius = worldRadius;

    this.group = new THREE.Group();
    this.group.position.copy(position);
    this.group.userData['animalId'] = this.id;

    this.meshRoot = this.buildMesh(this.def);
    this.group.add(this.meshRoot);

    // Random initial facing
    this.group.rotation.y = Math.random() * Math.PI * 2;
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  get isDead(): boolean {
    return this.state === 'DEAD';
  }

  /** Simple hit for prototype shooting. */
  takeDamage(amount: number): void {
    if (this.isDead) return;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.die();
    }
  }

  private die(): void {
    this.state = 'DEAD';
    // Lay on side
    this.meshRoot.rotation.z = Math.PI / 2;
    this.meshRoot.position.y = 0.18 * this.def.scale;
  }

  update(dt: number): void {
    if (this.isDead) return;

    if (this.state === 'IDLE') {
      this.idleTimer -= dt;
      if (this.idleTimer <= 0) {
        this.pickWanderTarget();
      }
      return;
    }

    if (this.state === 'WANDER' && this.wanderTarget) {
      this.wanderTimer -= dt;
      const toTarget = this.wanderTarget.clone().sub(this.group.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist < 0.2 || this.wanderTimer <= 0) {
        this.state = 'IDLE';
        this.idleTimer = 1.5 + Math.random() * 4;
        this.wanderTarget = null;
        return;
      }
      toTarget.normalize();
      const step = this.def.speed * dt;
      this.group.position.addScaledVector(toTarget, Math.min(step, dist));

      // face movement direction
      const targetYaw = Math.atan2(toTarget.x, toTarget.z);
      this.group.rotation.y = this.lerpAngle(this.group.rotation.y, targetYaw, 1 - Math.exp(-5 * dt));

      // stick to ground
      this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
    }
  }

  private pickWanderTarget(): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 3 + Math.random() * 8;
    const tx = THREE.MathUtils.clamp(this.group.position.x + Math.cos(angle) * dist, -this.worldRadius, this.worldRadius);
    const tz = THREE.MathUtils.clamp(this.group.position.z + Math.sin(angle) * dist, -this.worldRadius, this.worldRadius);
    this.wanderTarget = new THREE.Vector3(tx, this.getGroundHeight(tx, tz), tz);
    this.wanderTimer = 4 + Math.random() * 4;
    this.state = 'WANDER';
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  private buildMesh(def: AnimalDef): THREE.Group {
    const root = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: def.bodyColor, flatShading: true });
    const bellyMat = new THREE.MeshLambertMaterial({ color: def.bellyColor, flatShading: true });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x2f2a24, flatShading: true });

    const s = def.scale;

    // Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7 * s, 0.55 * s, 1.2 * s), bodyMat);
    body.position.set(0, 0.75 * s, 0);
    body.name = 'torso';
    root.add(body);

    // Belly underside
    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.55 * s, 0.2 * s, 0.9 * s), bellyMat);
    belly.position.set(0, 0.55 * s, 0);
    root.add(belly);

    // Head
    const headSize = def.species === 'moose' ? 0.34 : def.species === 'deer' ? 0.28 : 0.22;
    const head = new THREE.Mesh(new THREE.BoxGeometry(headSize * s * 1.1, headSize * s, headSize * s * 1.2), bodyMat);
    const headY = def.species === 'rabbit' || def.species === 'hare' ? 0.78 * s : 1.05 * s;
    const headZ = def.species === 'rabbit' || def.species === 'hare' ? 0.58 * s : 0.72 * s;
    head.position.set(0, headY, headZ);
    head.name = 'head';
    root.add(head);

    // Snout
    const snout = new THREE.Mesh(new THREE.BoxGeometry(headSize * s * 0.7, headSize * s * 0.55, headSize * s * 0.7), bellyMat);
    snout.position.set(0, headY - 0.05 * s, headZ + headSize * s * 0.55);
    root.add(snout);

    // Ears
    if (def.species === 'rabbit' || def.species === 'hare') {
      const earGeo = new THREE.BoxGeometry(0.08 * s, 0.32 * s, 0.1 * s);
      const earL = new THREE.Mesh(earGeo, bodyMat);
      earL.position.set(-0.07 * s, headY + 0.22 * s, headZ - 0.02 * s);
      earL.rotation.z = 0.15;
      root.add(earL);
      const earR = earL.clone();
      earR.position.x = 0.07 * s;
      earR.rotation.z = -0.15;
      root.add(earR);
    } else {
      // small ears for deer/moose
      const earGeo = new THREE.BoxGeometry(0.1 * s, 0.12 * s, 0.05 * s);
      const earL = new THREE.Mesh(earGeo, bodyMat);
      earL.position.set(-0.14 * s, headY + 0.16 * s, headZ - 0.02 * s);
      earL.rotation.z = 0.5;
      root.add(earL);
      const earR = earL.clone();
      earR.position.x = 0.14 * s;
      earR.rotation.z = -0.5;
      root.add(earR);
    }

    // Antlers for deer/moose
    if (def.species === 'deer' || def.species === 'moose') {
      const antlerMat = new THREE.MeshLambertMaterial({ color: 0x8b7a63, flatShading: true });
      const antlerScale = def.species === 'moose' ? 1.3 : 1.0;
      for (const side of [-1, 1]) {
        const a1 = new THREE.Mesh(new THREE.BoxGeometry(0.04 * s, 0.35 * s * antlerScale, 0.04 * s), antlerMat);
        a1.position.set(side * 0.1 * s, headY + 0.32 * s * antlerScale, headZ - 0.05 * s);
        a1.rotation.z = side * 0.35;
        root.add(a1);
        const a2 = new THREE.Mesh(new THREE.BoxGeometry(0.04 * s, 0.22 * s * antlerScale, 0.04 * s), antlerMat);
        a2.position.set(side * 0.2 * s, headY + 0.42 * s * antlerScale, headZ + 0.02 * s);
        a2.rotation.z = side * 0.9;
        root.add(a2);
        if (def.species === 'moose') {
          const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.22 * s, 0.02 * s, 0.18 * s), antlerMat);
          paddle.position.set(side * 0.28 * s, headY + 0.5 * s, headZ);
          paddle.rotation.z = side * 0.2;
          root.add(paddle);
        }
      }
    }

    // Legs
    const legGeo = new THREE.BoxGeometry(0.1 * s, 0.55 * s, 0.1 * s);
    const legPositions: [number, number, string][] = [
      [-0.22 * s, 0.38 * s, 'leg_fl'],
      [0.22 * s, 0.38 * s, 'leg_fr'],
      [-0.22 * s, -0.38 * s, 'leg_bl'],
      [0.22 * s, -0.38 * s, 'leg_br'],
    ];
    for (const [lx, lz, name] of legPositions) {
      const leg = new THREE.Mesh(legGeo, darkMat);
      leg.position.set(lx, 0.28 * s, lz);
      leg.name = name;
      root.add(leg);
    }

    // Tail
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12 * s, 0.12 * s, 0.12 * s), bellyMat);
    tail.position.set(0, 0.8 * s, -0.62 * s);
    root.add(tail);

    return root;
  }
}
