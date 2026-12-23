import * as THREE from 'three';
import { createAnimal, animateAnimal, type AnimalRig, type AnimalId } from './animalModels';

export type AnimalSpecies = 'rabbit' | 'hare' | 'deer' | 'moose';
export type AnimalState = 'IDLE' | 'WANDER' | 'ALERT' | 'FLEEING' | 'INVESTIGATING' | 'DEAD';

export interface AnimalSenseContext {
  playerPos: THREE.Vector3;
  playerVelocity: number;
  playerCrouched: boolean;
  windDir: THREE.Vector2; // direction wind blows TO
  windStrength: number;
  canSmellPlayer: (animalPos: THREE.Vector3) => { detected: boolean; distance: number };
  canHearPlayer?: (animalPos: THREE.Vector3) => { detected: boolean; distance: number };
  canSeePlayer?: (animalPos: THREE.Vector3) => boolean;
  canSmellBait?: (animalPos: THREE.Vector3, baitPos: THREE.Vector3) => boolean;
  nearbyBaits?: Array<{ pos: THREE.Vector3; index: number }>;
  nearbyBlood?: Array<{ pos: THREE.Vector3 }>;
  onBaitEaten?: (index: number) => void;
  smellMultiplier?: number;
}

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
  readonly rig: AnimalRig;
  state: AnimalState = 'IDLE';
  health: number;
  harvested = false;
  /** Hide degradation accumulated from hits (used by the skinning minigame). */
  peltPenalty = 0;
  /** How many times this animal was hit before dying/capture. */
  hitCount = 0;

  private wanderTarget: THREE.Vector3 | null = null;
  private idleTimer = 1 + Math.random() * 3;
  private wanderTimer = 0;
  private readonly worldRadius: number;
  private animTime = Math.random() * 10;
  private alertTimer = 0;
  private fleeTimer = 0;
  private investigateTimer = 0;
  private baitTargetIndex = -1;
  private deathTime = 0;
  private deathDir = 1;
  private deathLegFold = 0;
  private readonly smellSensitivity: number;

  constructor(
    species: AnimalSpecies,
    position: THREE.Vector3,
    private readonly getGroundHeight: (x: number, z: number) => number,
    worldRadius: number,
  ) {
    this.def = ANIMAL_DEFS[species];
    this.health = this.def.health;
    this.worldRadius = worldRadius;
    this.smellSensitivity =
      species === 'deer' ? 1.4 :
      species === 'moose' ? 1.2 :
      species === 'hare' ? 0.9 :
      0.85;

    this.group = new THREE.Group();
    this.group.position.copy(position);
    this.group.userData['animalId'] = this.id;

    this.rig = createAnimal(species as AnimalId, { seed: this.id * 17 + 3, flatShading: true });
    this.meshRoot = this.rig.root;
    // Keep gameplay scale consistent with previous tuning
    this.meshRoot.scale.multiplyScalar(this.def.scale);
    this.group.add(this.meshRoot);

    // Tag meshes for picking/debug
    this.meshRoot.traverse((o) => {
      o.userData['animalId'] = this.id;
    });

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
  takeDamage(amount: number, threatPos?: THREE.Vector3): void {
    if (this.isDead) return;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.die();
      return;
    }
    // Wounded animal panics and runs away.
    this.state = 'FLEEING';
    this.fleeTimer = 6 + Math.random() * 4;
    if (threatPos) {
      this.wanderTarget = this.computeFleeTarget(threatPos);
      this.wanderTimer = this.fleeTimer;
    }
  }

  private die(): void {
    this.state = 'DEAD';
    this.deathTime = 0;
    this.deathDir = Math.random() < 0.5 ? -1 : 1;
    this.deathLegFold = 0;
  }

  private updateDeathAnimation(dt: number): void {
    this.deathTime += dt;
    // 0..1 over ~0.85s with a soft ease-out and one subtle bounce at the end.
    const t = Math.min(1, this.deathTime / 0.85);
    const ease = 1 - Math.pow(1 - t, 3);
    const bounce = t >= 0.72 && t <= 1 ? Math.sin((t - 0.72) / 0.28 * Math.PI) * 0.06 : 0;

    // Buckle legs first, then topple onto its side.
    this.deathLegFold = Math.min(1, t * 2.4);
    this.meshRoot.rotation.z = this.deathDir * (Math.PI / 2) * ease;
    this.meshRoot.rotation.x = 0.12 * Math.sin(t * Math.PI) * this.deathDir;
    this.meshRoot.position.y = Math.max(0.08, (1 - ease) * 0.05 + 0.18 * this.def.scale * ease + bounce);
    this.meshRoot.position.x = this.deathDir * 0.12 * this.def.scale * ease;

    // Neck/head give way as it falls.
    this.rig.body.position.y = 0;
    this.rig.body.scale.y = 1;
    this.rig.neck.rotation.x = this.rig.restNeck + 0.35 * ease;
    this.rig.head.rotation.z = this.deathDir * 0.25 * ease;
    for (const leg of this.rig.legs) {
      leg.hip.rotation.x = leg.restHip + this.deathLegFold * (leg.hind ? 0.55 : -0.55);
      leg.knee.rotation.x = leg.restKnee + this.deathLegFold * 0.35;
    }
    if (this.rig.tail) {
      this.rig.tail.rotation.y = 0;
      this.rig.tail.rotation.z = this.deathDir * 0.3 * ease;
    }
    for (const ear of this.rig.ears) ear.rotation.y = 0;
  }

  update(dt: number, sense?: AnimalSenseContext): void {
    if (this.isDead) {
      if (this.deathTime < 0.9) this.updateDeathAnimation(dt);
      // keep corpse planted on terrain
      this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
      return;
    }

    this.animTime += dt;

    // --- Senses (smell) ---
    // Highest priority: wounded/fleeing never stop to investigate bait.
    if (this.state !== 'FLEEING' && sense && (this.state === 'IDLE' || this.state === 'WANDER' || this.state === 'ALERT')) {
      const smell = sense.canSmellPlayer(this.group.position);
      const hearing = sense.canHearPlayer ? sense.canHearPlayer(this.group.position) : { detected: false, distance: Infinity };
      const sight = sense.canSeePlayer ? sense.canSeePlayer(this.group.position) : false;

      if (smell.detected || hearing.detected || sight) {
        const detectDist = Math.min(smell.distance, hearing.distance);
        const distFactor = 1 - Math.min(1, detectDist / 60);
        const sensitivity = this.smellSensitivity * (sense.smellMultiplier ?? 1);
        let detectScore = distFactor * sensitivity;
        if (hearing.detected) detectScore = Math.max(detectScore, 0.45);
        if (sight) detectScore = Math.max(detectScore, 0.7);

        if (detectScore > 0.18) {
          if (this.state !== 'ALERT') {
            this.state = 'ALERT';
            this.alertTimer = 1.2 + Math.random() * 1.6;
            this.wanderTarget = null;
          }
          // If player is close or keeps pushing, flee
          const close = detectDist < 18;
          const movingFast = sense.playerVelocity > 2.2 && !sense.playerCrouched;
          if (close || movingFast || detectScore > 0.65) {
            // escalate quickly when very obvious
            this.alertTimer -= dt * (close ? 2.0 : 1.0);
          }
        }
      }

      // Baits: investigating only if not alerted and carnivore/opportunist species (prototype: all can investigate)
      if (this.state === 'IDLE' || this.state === 'WANDER') {
        const baits = sense.nearbyBaits ?? [];
        let bestIndex = -1;
        let bestDist = Infinity;
        for (const b of baits) {
          const d = this.group.position.distanceTo(b.pos);
          if (d > 32 || d >= bestDist) continue;
          if (sense.canSmellBait && !sense.canSmellBait(this.group.position, b.pos)) continue;
          bestIndex = b.index;
          bestDist = d;
        }
        if (bestIndex >= 0 && bestDist > 1.2) {
          const bait = baits.find((b) => b.index === bestIndex);
          if (bait) {
            this.state = 'INVESTIGATING';
            this.baitTargetIndex = bestIndex;
            this.investigateTimer = 18 + Math.random() * 8;
            this.wanderTarget = bait.pos.clone();
          }
        }
      }

      // Blood from wounded/dead animals: prey spook, predators are attracted.
      if (this.state === 'IDLE' || this.state === 'WANDER') {
        const blood = sense.nearbyBlood ?? [];
        let closest: THREE.Vector3 | null = null;
        let closestDist = Infinity;
        for (const b of blood) {
          const d = this.group.position.distanceTo(b.pos);
          if (d > 16 || d >= closestDist) continue;
          if (sense.canSmellBait && !sense.canSmellBait(this.group.position, b.pos)) continue;
          closest = b.pos;
          closestDist = d;
        }
        if (closest && closestDist > 1.2) {
          const isPrey = this.def.species === 'rabbit' || this.def.species === 'hare' || this.def.species === 'deer' || this.def.species === 'moose';
          if (isPrey) {
            this.state = 'FLEEING';
            this.fleeTimer = 4 + Math.random() * 3;
            this.wanderTarget = this.computeFleeTarget(closest);
            this.wanderTimer = this.fleeTimer;
          } else {
            this.state = 'INVESTIGATING';
            this.baitTargetIndex = -1;
            this.investigateTimer = 14 + Math.random() * 8;
            this.wanderTarget = closest.clone();
          }
        }
      }
    }

    if (this.state === 'ALERT') {
      this.alertTimer -= dt;
      // Face toward player direction while alert
      if (sense) {
        const toPlayer = sense.playerPos.clone().sub(this.group.position);
        toPlayer.y = 0;
        if (toPlayer.lengthSq() > 0.001) {
          const yaw = Math.atan2(toPlayer.x, toPlayer.z);
          this.group.rotation.y = this.lerpAngle(this.group.rotation.y, yaw, 1 - Math.exp(-4 * dt));
        }
      }
      animateAnimal(this.rig, this.animTime, 0);
      this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);

      if (this.alertTimer <= 0) {
        // If player still very close, flee; otherwise resume wandering
        if (sense) {
          const d = this.group.position.distanceTo(sense.playerPos);
          if (d < 28) {
            this.state = 'FLEEING';
            this.fleeTimer = 5 + Math.random() * 4;
            this.wanderTarget = this.computeFleeTarget(sense.playerPos);
            this.wanderTimer = this.fleeTimer;
            return;
          }
        }
        this.state = 'IDLE';
        this.idleTimer = 1.0 + Math.random() * 2.5;
      }
      return;
    }

    if (this.state === 'FLEEING') {
      this.fleeTimer -= dt;
      if (!this.wanderTarget || this.fleeTimer <= 0) {
        this.state = 'IDLE';
        this.idleTimer = 2 + Math.random() * 3;
        this.wanderTarget = null;
        animateAnimal(this.rig, this.animTime, 0);
        this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
        return;
      }
      const toTarget = this.wanderTarget.clone().sub(this.group.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist < 0.4) {
        // keep fleeing away while timer active
        if (sense) this.wanderTarget = this.computeFleeTarget(sense.playerPos);
        else this.wanderTarget = null;
      } else {
        toTarget.normalize();
        const step = this.def.speed * 2.4 * dt; // flee faster
        this.group.position.addScaledVector(toTarget, Math.min(step, dist));
        const targetYaw = Math.atan2(toTarget.x, toTarget.z);
        this.group.rotation.y = this.lerpAngle(this.group.rotation.y, targetYaw, 1 - Math.exp(-8 * dt));
      }
      this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
      animateAnimal(this.rig, this.animTime, 1.0);
      return;
    }

    if (this.state === 'INVESTIGATING') {
      this.investigateTimer -= dt;
      if (!this.wanderTarget || this.investigateTimer <= 0) {
        this.state = 'IDLE';
        this.idleTimer = 1.5 + Math.random() * 3;
        this.baitTargetIndex = -1;
        this.wanderTarget = null;
        animateAnimal(this.rig, this.animTime, 0);
        this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
        return;
      }

      const toTarget = this.wanderTarget.clone().sub(this.group.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist < 0.8) {
        // eat/consume bait and linger briefly
        if (sense?.onBaitEaten && this.baitTargetIndex >= 0) {
          sense.onBaitEaten(this.baitTargetIndex);
        }
        this.baitTargetIndex = -1;
        this.state = 'IDLE';
        this.idleTimer = 4 + Math.random() * 4;
        this.wanderTarget = null;
        animateAnimal(this.rig, this.animTime, 0);
        this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
        return;
      }
      toTarget.normalize();
      const step = this.def.speed * 1.35 * dt;
      this.group.position.addScaledVector(toTarget, Math.min(step, dist));
      const targetYaw = Math.atan2(toTarget.x, toTarget.z);
      this.group.rotation.y = this.lerpAngle(this.group.rotation.y, targetYaw, 1 - Math.exp(-5 * dt));
      this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
      animateAnimal(this.rig, this.animTime, 0.6);
      return;
    }

    if (this.state === 'IDLE') {
      this.idleTimer -= dt;
      animateAnimal(this.rig, this.animTime, 0);
      if (this.idleTimer <= 0) {
        this.pickWanderTarget();
      }
      // stick to ground
      this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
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
        animateAnimal(this.rig, this.animTime, 0);
        this.group.position.y = this.getGroundHeight(this.group.position.x, this.group.position.z);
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
      animateAnimal(this.rig, this.animTime, 0.55);
      return;
    }

    // Fallback
    this.state = 'IDLE';
    this.idleTimer = 1 + Math.random() * 2;
    animateAnimal(this.rig, this.animTime, 0);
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

  private computeFleeTarget(threatPos: THREE.Vector3): THREE.Vector3 {
    const away = this.group.position.clone().sub(threatPos);
    away.y = 0;
    if (away.lengthSq() < 0.0001) away.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    away.normalize();
    // Add some randomness so it doesn't run in a perfectly straight line
    const side = new THREE.Vector3(-away.z, 0, away.x).multiplyScalar((Math.random() - 0.5) * 0.6);
    away.add(side).normalize();
    const dist = 18 + Math.random() * 18;
    const tx = THREE.MathUtils.clamp(this.group.position.x + away.x * dist, -this.worldRadius, this.worldRadius);
    const tz = THREE.MathUtils.clamp(this.group.position.z + away.z * dist, -this.worldRadius, this.worldRadius);
    return new THREE.Vector3(tx, this.getGroundHeight(tx, tz), tz);
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }
}
