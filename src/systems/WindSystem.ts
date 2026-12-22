import * as THREE from 'three';

export class WindSystem {
  /** Direction the wind blows TOWARD (XZ). */
  readonly dir = new THREE.Vector2(1, 0);
  angle = Math.random() * Math.PI * 2;
  targetAngle = this.angle;
  strength = 0.45;
  targetStrength = 0.45;

  private changeTimer = 8 + Math.random() * 8;
  private readonly particles: THREE.InstancedMesh;
  private readonly particleDummy = new THREE.Object3D();
  private readonly particleOffsets: Array<{ pos: THREE.Vector3; life: number; speed: number; sway: number }> = [];
  private readonly particleCount = 90;
  private readonly radius = 18;

  constructor(private readonly scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(0.12, 0.08);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xd8d2b8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.particles = new THREE.InstancedMesh(geo, mat, this.particleCount);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 2;
    this.scene.add(this.particles);

    for (let i = 0; i < this.particleCount; i++) {
      this.particleOffsets.push({
        pos: new THREE.Vector3(
          (Math.random() - 0.5) * this.radius * 2,
          Math.random() * 4 + 0.5,
          (Math.random() - 0.5) * this.radius * 2
        ),
        life: Math.random(),
        speed: 0.4 + Math.random() * 0.8,
        sway: Math.random() * Math.PI * 2,
      });
      this.particleDummy.position.set(0, -999, 0);
      this.particleDummy.updateMatrix();
      this.particles.setMatrixAt(i, this.particleDummy.matrix);
    }
    this.particles.instanceMatrix.needsUpdate = true;
    this.syncDir();
  }

  update(dt: number, playerPos: THREE.Vector3): void {
    this.changeTimer -= dt;
    if (this.changeTimer <= 0) {
      // Limited variation for natural change
      const delta = (Math.random() - 0.5) * Math.PI * 0.9; // +/- ~81deg max
      this.targetAngle = this.normalizeAngle(this.targetAngle + delta);
      this.targetStrength = 0.2 + Math.random() * 0.8;
      this.changeTimer = 15 + Math.random() * 15;
    }

    this.angle = this.lerpAngle(this.angle, this.targetAngle, 1 - Math.exp(-dt * 0.35));
    this.strength = THREE.MathUtils.lerp(this.strength, this.targetStrength, 1 - Math.exp(-dt * 0.25));
    this.syncDir();

    this.updateParticles(dt, playerPos);
  }

  /** Wind blows toward this direction in world XZ. */
  getDirectionXZ(out?: THREE.Vector2): THREE.Vector2 {
    const v = out ?? new THREE.Vector2();
    v.copy(this.dir);
    return v;
  }

  /**
   * Check if an animal at animalPos can smell the player at playerPos.
   * Smell travels WITH the wind (from player toward wind direction).
   */
  canSmellPlayer(
    playerPos: THREE.Vector3,
    animalPos: THREE.Vector3,
    options?: { baseRange?: number; halfAngleDeg?: number; minRange?: number }
  ): { detected: boolean; distance: number; angleDiff: number } {
    const baseRange = options?.baseRange ?? 38;
    const minRange = options?.minRange ?? 1.5;
    const halfAngle = THREE.MathUtils.degToRad(options?.halfAngleDeg ?? (28 - this.strength * 8));

    const toAnimal = new THREE.Vector2(animalPos.x - playerPos.x, animalPos.z - playerPos.z);
    const dist = toAnimal.length();
    const range = baseRange * (0.55 + this.strength * 0.75);
    if (dist > range || dist < 0.001) return { detected: false, distance: dist, angleDiff: Math.PI };

    toAnimal.multiplyScalar(1 / dist);
    const dot = THREE.MathUtils.clamp(this.dir.dot(toAnimal), -1, 1);
    const angleDiff = Math.acos(dot);

    // Very close smell can still be detected in a wider area
    const closeBonus = dist < minRange + 2 ? 0.35 : 0;
    const detected = angleDiff <= (halfAngle + closeBonus);
    return { detected, distance: dist, angleDiff };
  }

  /**
   * Can an animal smell an odor source (blood/entrails/bait) carried by wind?
   * We test if wind carries odor from source toward the animal.
   */
  canSmellSource(
    sourcePos: THREE.Vector3,
    animalPos: THREE.Vector3,
    range: number
  ): boolean {
    const toAnimal = new THREE.Vector2(animalPos.x - sourcePos.x, animalPos.z - sourcePos.z);
    const dist = toAnimal.length();
    if (dist > range || dist < 0.001) return false;
    toAnimal.multiplyScalar(1 / dist);
    const dot = THREE.MathUtils.clamp(this.dir.dot(toAnimal), -1, 1);
    const angleDiff = Math.acos(dot);
    // Odor plume is a bit wider and also has mild omnidirectional near-field
    const halfAngle = THREE.MathUtils.degToRad(45);
    if (dist < 3) return true;
    return angleDiff <= halfAngle;
  }

  getCompassLabel(): string {
    // Direction wind blows TO. Show cardinal.
    const a = this.normalizeAngle(this.angle);
    const deg = (a * 180) / Math.PI;
    // 0 = +X (East in our XZ), PI/2 = +Z (South-ish depending), but keep simple by cardinal from angle.
    const dirs = ['L', 'NE', 'N', 'NO', 'O', 'SO', 'S', 'SE'];
    // Map angle where 0 points +X, +Z is down in screen terms; use conventional compass approx.
    // We'll define: +Z as North? In this game world we don't have strict cardinal; show arrow is more useful.
    const idx = Math.round(((deg % 360) / 45)) % 8;
    return dirs[idx];
  }

  private updateParticles(dt: number, playerPos: THREE.Vector3): void {
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particleOffsets[i];
      p.life += dt * 0.15;
      p.sway += dt * (0.6 + this.strength * 0.8);

      // Move with wind
      const speed = (0.6 + p.speed) * (0.35 + this.strength);
      p.pos.x += this.dir.x * speed * dt;
      p.pos.z += this.dir.y * speed * dt;
      p.pos.y += Math.sin(p.sway) * dt * 0.15;

      // Keep around player
      const dx = p.pos.x - playerPos.x;
      const dz = p.pos.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > this.radius || p.pos.y < 0.2 || p.pos.y > 6) {
        this.respawnParticle(i, playerPos);
        continue;
      }

      this.particleDummy.position.copy(p.pos);
      this.particleDummy.rotation.set(-Math.PI / 2 + Math.sin(p.sway) * 0.4, 0, this.angle + Math.sin(p.sway * 0.7) * 0.5);
      const s = 0.8 + (Math.sin(p.sway) * 0.2 + 0.2);
      this.particleDummy.scale.setScalar(s);
      this.particleDummy.updateMatrix();
      this.particles.setMatrixAt(i, this.particleDummy.matrix);
    }
    this.particles.instanceMatrix.needsUpdate = true;
  }

  private respawnParticle(i: number, playerPos: THREE.Vector3): void {
    const p = this.particleOffsets[i];
    // Respawn upwind so particles drift across the player
    const upwindX = -this.dir.x;
    const upwindZ = -this.dir.y;
    const side = (Math.random() - 0.5) * this.radius * 1.6;
    const forward = Math.random() * this.radius;
    // perpendicular
    const px = -this.dir.y;
    const pz = this.dir.x;
    p.pos.set(
      playerPos.x + upwindX * forward + px * side,
      0.5 + Math.random() * 4.0,
      playerPos.z + upwindZ * forward + pz * side
    );
    p.life = 0;
    p.speed = 0.4 + Math.random() * 0.8;
    p.sway = Math.random() * Math.PI * 2;

    this.particleDummy.position.copy(p.pos);
    this.particleDummy.updateMatrix();
    this.particles.setMatrixAt(i, this.particleDummy.matrix);
  }

  private syncDir(): void {
    this.dir.set(Math.cos(this.angle), Math.sin(this.angle));
    if (this.dir.lengthSq() < 0.0001) this.dir.set(1, 0);
  }

  private normalizeAngle(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }
}
