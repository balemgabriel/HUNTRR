import * as THREE from 'three';

export type NpcRole =
  | 'teller'
  | 'guard'
  | 'sheriff'
  | 'lawman'
  | 'bartender'
  | 'merchant'
  | 'stablehand'
  | 'townsperson';

export interface NpcContext {
  dt: number;
  playerPos: THREE.Vector3;
  wantedLevel: number;
  alarmActive: boolean;
  canSeePlayer: (pos: THREE.Vector3) => boolean;
  onShootPlayer: (damage: number, from: THREE.Vector3) => void;
  resolveCollision: (pos: THREE.Vector3, radius?: number) => void;
  getGroundHeight: (x: number, z: number) => number;
}

type NpcState = 'IDLE' | 'WANDER' | 'FLEE' | 'COMBAT' | 'DEAD';

const WORLD_LIMIT = 124;
const SHOOT_INTERVAL = 2.2;
const COMBAT_RANGE = 22;
const COMBAT_MIN_RANGE = 8;
const SHOOT_RANGE = 34;
const DEATH_DURATION = 0.5;

const ROLE_DIALOGUE: Record<NpcRole, string[]> = {
  teller: [
    'O banco está fechado, parceiro.',
    'Não tolerate confusão aqui dentro.',
    'Vou chamar o xerife se você não sair.',
    'Seu dinheiro está seguro... por enquanto.',
  ],
  sheriff: [
    'Mantenha as mãos à vista.',
    'Esta cidade tem lei, estranho.',
    'Entregue-se e talvez eu não atire.',
    'Já vi muitos como você passarem por aqui.',
  ],
  lawman: [
    'Pare aí! Você está procurado.',
    'Não me faça sacar o revólver.',
    'A lei alcança todo mundo neste condado.',
    'Vamos, sem resistência.',
  ],
  guard: [
    'Ninguém entra sem permissão.',
    'Alto lá!',
    'O banco está sob vigilância.',
    'Recue agora mesmo.',
  ],
  bartender: [
    'Um uísque para acalmar os nervos?',
    'Sem briga no meu saloon, ouviu?',
    'A casa fecha ao anoitecer.',
    'Você tem cara de quem traz problema.',
  ],
  merchant: [
    'Olhe só as mercadorias que chegaram!',
    'Pagamento à vista, parceiro.',
    'Precisa de munição ou provimentos?',
    'Não mexe sem perguntar.',
  ],
  stablehand: [
    'Cuidado com os cavalos, eles mordem.',
    'Quer uma montaria ou só água?',
    'O estábulo limpa ao amanhecer.',
    'Essa égua é brava, viu?',
  ],
  townsperson: [
    'Bom dia, estranho.',
    'O vento traz notícias ruins hoje.',
    'Melhor não se meter com a lei.',
    'Essa cidade já viu de tudo.',
  ],
};

const ROLE_HEALTH: Record<NpcRole, number> = {
  teller: 45,
  guard: 70,
  sheriff: 90,
  lawman: 75,
  bartender: 55,
  merchant: 50,
  stablehand: 55,
  townsperson: 50,
};

const LAW_ROLES: ReadonlySet<NpcRole> = new Set<NpcRole>(['sheriff', 'lawman', 'guard']);

let NEXT_NPC_ID = 1;

/** Deterministic PRNG (mulberry32) so a role + seed always yields the same look. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface NpcRig {
  root: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  rope: THREE.Group;
}

export class Npc {
  readonly id: number;
  readonly group: THREE.Group;
  readonly role: NpcRole;
  readonly name: string;
  readonly position: THREE.Vector3;
  health: number;
  /** Reward paid by the sheriff when captured (lasso) or killed. */
  bountyValue = 0;
  dead = false;
  state: NpcState = 'IDLE';
  hostile = false;
  tiedUp = false;
  dialogue: string[];

  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly rng: () => number;
  private readonly isLaw: boolean;
  private readonly stationary: boolean;
  private readonly home: THREE.Vector3;
  private readonly rig: NpcRig;

  private idleTimer = 1;
  private wanderTimer = 0;
  private wanderTarget: THREE.Vector3 | null = null;
  private fleeTimer = 0;
  private fleeRefreshTimer = 0;
  private shootCooldown = 1;
  private aimTimer = 0;
  private walkPhase = 0;
  private walkAmount = 0;
  private deathTime = 0;
  private deathDir = 1;

  constructor(
    role: NpcRole,
    name: string,
    position: THREE.Vector3,
    getGroundHeight: (x: number, z: number) => number,
    seed?: number,
  ) {
    this.id = NEXT_NPC_ID++;
    this.role = role;
    this.name = name;
    this.getGroundHeight = getGroundHeight;
    this.rng = makeRng((seed ?? this.id * 2654435761) >>> 0);
    this.isLaw = LAW_ROLES.has(role);
    this.stationary = role !== 'townsperson' && !this.isLaw;
    this.health = ROLE_HEALTH[role];
    this.dialogue = [...ROLE_DIALOGUE[role]];

    this.group = new THREE.Group();
    this.position = this.group.position;
    this.position.set(
      position.x,
      getGroundHeight(position.x, position.z),
      position.z,
    );
    this.home = this.position.clone();
    this.group.rotation.y = this.rng() * Math.PI * 2;
    this.group.userData['npcId'] = this.id;

    this.rig = this.buildModel();
    this.group.add(this.rig.root);

    // Tag every descendant for Engine raycast picking.
    this.group.traverse((obj) => {
      obj.userData['npcId'] = this.id;
    });

    this.idleTimer = 0.8 + this.rng() * 2.5;
    this.shootCooldown = 0.8 + this.rng() * 0.6;
  }

  private palette(): {
    shirt: THREE.MeshLambertMaterial;
    vest: THREE.MeshLambertMaterial;
    pants: THREE.MeshLambertMaterial;
    boots: THREE.MeshLambertMaterial;
    hat: THREE.MeshLambertMaterial;
    scarf: THREE.MeshLambertMaterial;
    skin: THREE.MeshLambertMaterial;
    leather: THREE.MeshLambertMaterial;
    metal: THREE.MeshLambertMaterial;
    brass: THREE.MeshLambertMaterial;
  } {
    const base: Record<NpcRole, { shirt: number; vest: number; pants: number; hat: number; scarf: number }> = {
      teller:   { shirt: 0xd8cbb0, vest: 0x3c4250, pants: 0x4a3c30, hat: 0x3a3028, scarf: 0x6d2f2a },
      guard:    { shirt: 0x9c8b6a, vest: 0x4a3526, pants: 0x3b3a38, hat: 0x4b3a2a, scarf: 0x8a3a2d },
      sheriff:  { shirt: 0xb8a68a, vest: 0x5a3b28, pants: 0x3a3b42, hat: 0x362b22, scarf: 0x9c2f28 },
      lawman:   { shirt: 0xa59678, vest: 0x453a32, pants: 0x42403c, hat: 0x433428, scarf: 0x7a3028 },
      bartender:{ shirt: 0xe0d5bc, vest: 0x633d2a, pants: 0x4b3a2e, hat: 0x5a402c, scarf: 0xa34232 },
      merchant: { shirt: 0xcbb995, vest: 0x4c5840, pants: 0x534331, hat: 0x6a5036, scarf: 0x8f5a2d },
      stablehand:{ shirt: 0xa88a62, vest: 0x6b4a2f, pants: 0x5a4735, hat: 0x7a5a3a, scarf: 0x9a6a32 },
      townsperson:{ shirt: 0xbfa786, vest: 0x6a4b36, pants: 0x55463a, hat: 0x6b5238, scarf: 0x8c4a36 },
    };

    const c = base[this.role];
    const tint = (hex: number, spread = 0.045): number => {
      const color = new THREE.Color(hex);
      color.offsetHSL((this.rng() - 0.5) * spread, (this.rng() - 0.5) * spread, (this.rng() - 0.5) * spread * 1.4);
      return color.getHex();
    };
    const skinTones = [0xd9a880, 0xc48d64, 0xe0b892, 0xa8704c, 0xd29c76];
    const skin = skinTones[Math.floor(this.rng() * skinTones.length)];

    const mat = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
    return {
      shirt: mat(tint(c.shirt)),
      vest: mat(tint(c.vest)),
      pants: mat(tint(c.pants)),
      boots: mat(tint(0x3b281b, 0.03)),
      hat: mat(tint(c.hat, 0.035)),
      scarf: mat(tint(c.scarf, 0.05)),
      skin: mat(skin),
      leather: mat(0x4a3220),
      metal: mat(0x6d6f72),
      brass: mat(0xb3934c),
    };
  }

  private buildModel(): NpcRig {
    const p = this.palette();
    const root = new THREE.Group();

    // Torso & shirt
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.66, 0.25), p.shirt);
    torso.position.y = 1.22;
    root.add(torso);

    // Vest: back panel + two open front panels
    const vestBack = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.56, 0.07), p.vest);
    vestBack.position.set(0, 1.25, -0.11);
    root.add(vestBack);
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.56, 0.08), p.vest);
      panel.position.set(side * 0.16, 1.25, 0.12);
      root.add(panel);
    }

    // Belt + buckle
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.09, 0.28), p.leather);
    belt.position.y = 0.91;
    root.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.03), p.brass);
    buckle.position.set(0, 0.91, 0.15);
    root.add(buckle);

    // Neck & neckerchief
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 6), p.skin);
    neck.position.y = 1.58;
    root.add(neck);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.09, 7), p.scarf);
    collar.position.y = 1.58;
    root.add(collar);
    const kerchief = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 4), p.scarf);
    kerchief.position.set(0, 1.46, 0.13);
    kerchief.rotation.x = Math.PI;
    kerchief.rotation.y = Math.PI / 4;
    root.add(kerchief);

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.25), p.skin);
    head.position.y = 1.75;
    root.add(head);
    // Simple eyes/mustache hint for retro look
    const eyesMat = new THREE.MeshLambertMaterial({ color: 0x2a211b, flatShading: true });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.02), eyesMat);
      eye.position.set(side * 0.06, 1.79, 0.13);
      root.add(eye);
    }
    const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.025), p.leather);
    mustache.position.set(0, 1.70, 0.13);
    root.add(mustache);

    // Wide-brim cowboy hat
    const hatGroup = new THREE.Group();
    hatGroup.position.y = 1.88;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.045, 8), p.hat);
    hatGroup.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.23, 0.22, 7), p.hat);
    crown.position.y = 0.12;
    hatGroup.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.232, 0.235, 0.045, 7), p.leather);
    band.position.y = 0.045;
    hatGroup.add(band);
    hatGroup.rotation.x = (this.rng() - 0.5) * 0.12;
    root.add(hatGroup);

    // Legs with hip pivots + boots
    const makeLeg = (side: number): THREE.Group => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.12, 0.88, 0);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.62, 0.19), p.pants);
      leg.position.y = -0.32;
      hip.add(leg);
      const bootShaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.20, 0.20), p.boots);
      bootShaft.position.y = -0.71;
      hip.add(bootShaft);
      const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.29), p.boots);
      bootFoot.position.set(0, -0.82, 0.045);
      hip.add(bootFoot);
      root.add(hip);
      return hip;
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);

    // Arms with shoulder pivots; right hand holds a revolver for law roles
    const makeArm = (side: number, withGun: boolean): THREE.Group => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.29, 1.48, 0);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.52, 0.16), p.shirt);
      sleeve.position.y = -0.26;
      shoulder.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.08, 0.165), p.leather);
      cuff.position.y = -0.52;
      shoulder.add(cuff);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.12), p.skin);
      hand.position.y = -0.60;
      shoulder.add(hand);

      if (withGun) {
        const gun = new THREE.Group();
        gun.position.set(0, -0.63, 0.04);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.07), p.leather);
        grip.position.set(0, -0.06, -0.02);
        grip.rotation.x = 0.3;
        gun.add(grip);
        const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 6), p.metal);
        cylinder.rotation.x = Math.PI / 2;
        cylinder.position.set(0, 0.01, 0.045);
        gun.add(cylinder);
        const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.26), p.metal);
        barrel.position.set(0, 0.02, 0.20);
        gun.add(barrel);
        const sight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 0.03), p.brass);
        sight.position.set(0, 0.06, 0.32);
        gun.add(sight);
        shoulder.add(gun);
      }
      root.add(shoulder);
      return shoulder;
    };
    const armL = makeArm(-1, false);
    const armR = makeArm(1, this.isLaw);

    // Rope binding shown only when tied up
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xb39a6b, flatShading: true });
    const rope = new THREE.Group();
    for (const y of [1.05, 1.32]) {
      const loop = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.055, 8), ropeMat);
      loop.position.y = y;
      rope.add(loop);
    }
    const wristRope = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.09), ropeMat);
    wristRope.position.set(0, 0.92, 0.34);
    rope.add(wristRope);
    rope.visible = false;
    root.add(rope);

    return { root, legL, legR, armL, armR, rope };
  }

  takeDamage(amount: number): void {
    if (this.dead) return;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
      this.state = 'DEAD';
      this.hostile = false;
      this.tiedUp = false;
      this.wanderTarget = null;
      this.deathTime = 0;
      this.deathDir = this.rng() < 0.5 ? -1 : 1;
      this.rig.rope.visible = false;
      this.rig.root.position.set(0, 0, 0);
      this.rig.root.rotation.set(0, 0, 0);
    }
  }

  tieUp(): void {
    if (this.dead) return;
    this.tiedUp = true;
    this.hostile = false;
    this.state = 'IDLE';
    this.wanderTarget = null;
    this.fleeTimer = 0;
    this.shootCooldown = 0;
    this.aimTimer = 0;
    this.walkAmount = 0;
    this.rig.rope.visible = true;
    this.applyTiedPose();
  }

  alertCrime(): void {
    if (this.dead || this.tiedUp) return;
    if (this.isLaw) {
      this.hostile = true;
      this.state = 'COMBAT';
      this.wanderTarget = null;
      this.shootCooldown = Math.min(this.shootCooldown, 0.6);
    } else {
      this.state = 'FLEE';
      this.fleeTimer = 8;
      this.fleeRefreshTimer = 0;
      this.wanderTarget = null;
    }
  }

  update(ctx: NpcContext): void {
    const dt = Math.min(Math.max(ctx.dt, 0), 0.1);

    if (this.dead) {
      this.animateDeath(dt);
      return;
    }
    if (this.tiedUp) {
      this.applyTiedPose();
      return;
    }

    this.position.y = ctx.getGroundHeight(this.position.x, this.position.z);

    if (this.isLaw) {
      this.hostile = ctx.wantedLevel > 0 || ctx.alarmActive;
      if (this.hostile && this.state !== 'COMBAT') {
        this.state = 'COMBAT';
        this.shootCooldown = Math.min(this.shootCooldown, 0.9);
        this.wanderTarget = null;
      } else if (!this.hostile && this.state === 'COMBAT') {
        this.state = 'IDLE';
        this.idleTimer = 0.8 + this.rng() * 1.5;
        this.aimTimer = 0;
      }
    }

    // Teller stays behind the counter until the alarm sounds.
    if (this.role === 'teller') {
      if (ctx.alarmActive && this.state !== 'FLEE') {
        this.startFlee();
      }
    } else if (!this.isLaw && ctx.alarmActive) {
      if (this.state !== 'FLEE') this.startFlee();
      else this.fleeTimer = Math.max(this.fleeTimer, 1.5);
    }

    switch (this.state) {
      case 'COMBAT':
        this.updateCombat(ctx, dt);
        break;
      case 'FLEE':
        this.updateFlee(ctx, dt);
        break;
      case 'WANDER':
        this.updateWander(ctx, dt);
        break;
      default:
        this.updateIdle(ctx, dt);
        break;
    }
  }

  private startFlee(): void {
    this.state = 'FLEE';
    this.fleeTimer = 5 + this.rng() * 3;
    this.fleeRefreshTimer = 0;
    this.wanderTarget = null;
  }

  private updateCombat(ctx: NpcContext, dt: number): void {
    const dx = ctx.playerPos.x - this.position.x;
    const dz = ctx.playerPos.z - this.position.z;
    const dist = Math.hypot(dx, dz);

    // Always face the player while in combat.
    if (dist > 0.01) {
      this.faceDirection(dx / dist, dz / dist, dt, 7);
    }

    let moveAmount = 0;
    if (dist > COMBAT_RANGE) {
      // Close in to firing range.
      this.stepTowards(dx / dist, dz / dist, 3.5 * dt, ctx);
      moveAmount = 0.55;
    } else if (dist < COMBAT_MIN_RANGE) {
      // Back off to keep a minimum stand-off distance.
      this.stepTowards(-dx / dist, -dz / dist, 2.7 * dt, ctx);
      moveAmount = 0.45;
    }

    this.shootCooldown -= dt;
    this.aimTimer = Math.max(0, this.aimTimer - dt);
    if (this.shootCooldown <= 0 && dist < SHOOT_RANGE && ctx.canSeePlayer(this.position)) {
      const damage = Math.round(8 + Math.max(0, ctx.wantedLevel) * 1.5);
      ctx.onShootPlayer(damage, this.position.clone());
      this.shootCooldown = SHOOT_INTERVAL;
      this.aimTimer = 0.45;
    }

    this.animateWalk(dt, moveAmount, this.aimTimer > 0);
  }

  private updateFlee(ctx: NpcContext, dt: number): void {
    this.fleeTimer -= dt;
    this.fleeRefreshTimer -= dt;
    const distToPlayer = Math.hypot(
      ctx.playerPos.x - this.position.x,
      ctx.playerPos.z - this.position.z,
    );

    // Keep running while the alarm is up and the player is still close.
    if (this.fleeTimer <= 0) {
      if (ctx.alarmActive && distToPlayer < 26) {
        this.fleeTimer = 2.0;
      } else {
        this.state = 'IDLE';
        this.idleTimer = 1.5 + this.rng() * 2;
        this.wanderTarget = null;
        this.animateWalk(dt, 0, false);
        return;
      }
    }

    if (!this.wanderTarget || this.fleeRefreshTimer <= 0 ||
        Math.hypot(this.wanderTarget.x - this.position.x, this.wanderTarget.z - this.position.z) < 1.2) {
      this.wanderTarget = this.computeFleeTarget(ctx.playerPos);
      this.fleeRefreshTimer = 1.2 + this.rng() * 0.8;
    }

    const tx = this.wanderTarget.x - this.position.x;
    const tz = this.wanderTarget.z - this.position.z;
    const dist = Math.hypot(tx, tz);
    let moveAmount = 0;
    if (dist > 0.05) {
      const step = Math.min(4.3 * dt, dist);
      this.stepTowards(tx / dist, tz / dist, step, ctx);
      this.faceDirection(tx / dist, tz / dist, dt, 8);
      moveAmount = 1;
    }

    this.animateWalk(dt, moveAmount, false);
  }

  private updateWander(ctx: NpcContext, dt: number): void {
    this.wanderTimer -= dt;
    if (!this.wanderTarget || this.wanderTimer <= 0 ||
        Math.hypot(this.wanderTarget.x - this.position.x, this.wanderTarget.z - this.position.z) < 0.4) {
      this.state = 'IDLE';
      this.idleTimer = 1.2 + this.rng() * 3;
      this.wanderTarget = null;
      this.animateWalk(dt, 0, false);
      return;
    }

    const tx = this.wanderTarget.x - this.position.x;
    const tz = this.wanderTarget.z - this.position.z;
    const dist = Math.hypot(tx, tz);
    const step = Math.min(1.5 * dt, dist);
    this.stepTowards(tx / dist, tz / dist, step, ctx);
    this.faceDirection(tx / dist, tz / dist, dt, 5);
    this.animateWalk(dt, 0.6, false);
  }

  private updateIdle(ctx: NpcContext, dt: number): void {
    this.idleTimer -= dt;
    this.animateWalk(dt, 0, false);
    if (this.idleTimer <= 0 && !this.stationary) {
      const angle = this.rng() * Math.PI * 2;
      const dist = 2.5 + this.rng() * 5.5;
      const anchor = this.isLaw ? this.home : this.position;
      const tx = THREE.MathUtils.clamp(anchor.x + Math.cos(angle) * dist, -WORLD_LIMIT, WORLD_LIMIT);
      const tz = THREE.MathUtils.clamp(anchor.z + Math.sin(angle) * dist, -WORLD_LIMIT, WORLD_LIMIT);
      this.wanderTarget = new THREE.Vector3(tx, ctx.getGroundHeight(tx, tz), tz);
      this.wanderTimer = 3 + this.rng() * 4;
      this.state = 'WANDER';
    }
  }

  private stepTowards(dirX: number, dirZ: number, step: number, ctx: NpcContext): void {
    this.position.x = THREE.MathUtils.clamp(
      this.position.x + dirX * step, -WORLD_LIMIT, WORLD_LIMIT,
    );
    this.position.z = THREE.MathUtils.clamp(
      this.position.z + dirZ * step, -WORLD_LIMIT, WORLD_LIMIT,
    );
    ctx.resolveCollision(this.position, 0.4);
    this.position.y = ctx.getGroundHeight(this.position.x, this.position.z);
  }

  private computeFleeTarget(threatPos: THREE.Vector3): THREE.Vector3 {
    let awayX = this.position.x - threatPos.x;
    let awayZ = this.position.z - threatPos.z;
    if (awayX * awayX + awayZ * awayZ < 0.001) {
      awayX = this.rng() - 0.5;
      awayZ = this.rng() - 0.5;
    }
    const len = Math.hypot(awayX, awayZ);
    awayX /= len;
    awayZ /= len;
    const wobble = (this.rng() - 0.5) * 0.7;
    const dirX = awayX - awayZ * wobble;
    const dirZ = awayZ + awayX * wobble;
    const norm = Math.hypot(dirX, dirZ) || 1;
    const dist = 14 + this.rng() * 12;
    const tx = THREE.MathUtils.clamp(this.position.x + (dirX / norm) * dist, -WORLD_LIMIT, WORLD_LIMIT);
    const tz = THREE.MathUtils.clamp(this.position.z + (dirZ / norm) * dist, -WORLD_LIMIT, WORLD_LIMIT);
    return new THREE.Vector3(tx, this.getGroundHeight(tx, tz), tz);
  }

  private faceDirection(dirX: number, dirZ: number, dt: number, speed: number): void {
    const targetYaw = Math.atan2(dirX, dirZ);
    let diff = targetYaw - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * (1 - Math.exp(-speed * dt));
  }

  private animateWalk(dt: number, amount: number, aiming: boolean): void {
    this.walkAmount += (amount - this.walkAmount) * Math.min(1, dt * 10);
    this.walkPhase += dt * (7 + this.walkAmount * 5);
    const swing = Math.sin(this.walkPhase) * 0.55 * this.walkAmount;

    this.rig.legL.rotation.x = swing;
    this.rig.legR.rotation.x = -swing;
    this.rig.armL.rotation.x = -swing * 0.7;

    if (aiming) {
      // Raise gun arm forward to fire along local +Z.
      this.rig.armR.rotation.x += (-Math.PI / 2 - this.rig.armR.rotation.x) * Math.min(1, dt * 16);
      this.rig.armR.rotation.z = 0;
    } else {
      this.rig.armR.rotation.x += (swing * 0.7 - this.rig.armR.rotation.x) * Math.min(1, dt * 10);
      this.rig.armR.rotation.z = 0;
    }
    this.rig.root.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.04 * this.walkAmount;
  }

  private applyTiedPose(): void {
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.position.set(0, -0.40, 0);
    this.rig.legL.rotation.x = 1.1;
    this.rig.legR.rotation.x = 0.9;
    this.rig.armL.rotation.x = -1.15;
    this.rig.armL.rotation.z = 0.25;
    this.rig.armR.rotation.x = -1.15;
    this.rig.armR.rotation.z = -0.25;
    this.rig.rope.visible = true;
  }

  private animateDeath(dt: number): void {
    if (this.deathTime >= DEATH_DURATION) return;
    this.deathTime = Math.min(DEATH_DURATION, this.deathTime + dt);
    const t = this.deathTime / DEATH_DURATION;
    const ease = 1 - Math.pow(1 - t, 3);
    this.rig.root.rotation.z = this.deathDir * (Math.PI / 2) * ease;
    this.rig.root.position.y = 0.18 * ease;
    this.rig.legL.rotation.x = 0.25 * ease;
    this.rig.legR.rotation.x = -0.2 * ease;
    this.rig.armL.rotation.x = -0.35 * ease;
    this.rig.armR.rotation.x = -0.35 * ease;
    this.position.y = this.getGroundHeight(this.position.x, this.position.z);
  }
}
