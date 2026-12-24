import * as THREE from 'three';
import type { InputManager } from '../core/InputManager';

export type Posture = 'standing' | 'crouching';

export interface PlayerConfig {
  eyeHeight: number;
  crouchEyeHeight: number;
  mountEyeHeight: number;
  walkSpeed: number;
  runSpeed: number;
  crouchSpeed: number;
  mountWalkSpeed: number;
  mountRunSpeed: number;
  mouseSensitivity: number;
  gravity: number;
}

const DEFAULT_CONFIG: PlayerConfig = {
  eyeHeight: 1.7,
  crouchEyeHeight: 1.05,
  mountEyeHeight: 2.35,
  walkSpeed: 4.2,
  runSpeed: 7.2,
  crouchSpeed: 2.1,
  mountWalkSpeed: 9.0,
  mountRunSpeed: 15.0,
  mouseSensitivity: 0.002,
  gravity: 20,
};

export class Player {
  readonly camera: THREE.PerspectiveCamera;
  readonly yaw: THREE.Object3D;
  readonly pitch: THREE.Object3D;

  posture: Posture = 'standing';
  /** Radius used for noise/odor systems (exposed for later sprints). */
  noiseRadius = 0;
  /** 0..1 load multiplier set by carry system (1 = normal). */
  carrySpeedMultiplier = 1;
  /** Whether current load prevents running. */
  carryBlocksRun = false;
  /** Mounted on a horse. */
  mounted = false;
  health = 100;
  readonly maxHealth = 100;

  private readonly config: PlayerConfig;
  private readonly velocity = new THREE.Vector3();
  private verticalVelocity = 0;
  private readonly tempDir = new THREE.Vector3();
  private readonly tempForward = new THREE.Vector3();
  private readonly tempRight = new THREE.Vector3();
  private bobTime = 0;
  private bobAmount = 0;

  constructor(camera: THREE.PerspectiveCamera, config: Partial<PlayerConfig> = {}) {
    this.camera = camera;
    this.config = { ...DEFAULT_CONFIG, ...config };

    // yaw (Y axis) -> pitch (X axis) -> camera
    this.yaw = new THREE.Object3D();
    this.pitch = new THREE.Object3D();
    this.pitch.add(this.camera);
    this.yaw.add(this.pitch);

    // Start position (will be adjusted by engine to terrain height)
    this.yaw.position.set(0, this.config.eyeHeight, 12);
    this.camera.position.set(0, 0, 0);
  }

  get position(): THREE.Vector3 {
    return this.yaw.position;
  }

  get forward(): THREE.Vector3 {
    // Forward direction on XZ plane (where camera looks)
    this.camera.getWorldDirection(this.tempForward);
    this.tempForward.y = 0;
    if (this.tempForward.lengthSq() < 0.0001) this.tempForward.set(0, 0, -1);
    this.tempForward.normalize();
    return this.tempForward;
  }

  update(dt: number, input: InputManager, getGroundHeight: (x: number, z: number) => number): void {
    this.updateLook(input);
    this.updateMovement(dt, input, getGroundHeight);
    this.updatePostureUi();
    this.updateHealthUi();
  }

  takeDamage(amount: number): void {
    this.health = Math.max(0, this.health - amount);
    this.updateHealthUi();
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount);
    this.updateHealthUi();
  }

  private updateHealthUi(): void {
    const el = document.getElementById('status-health');
    if (!el) return;
    const text = `VIDA ${Math.round(this.health)}`;
    if (el.textContent !== text) el.textContent = text;
  }

  private updateLook(input: InputManager): void {
    const { dx, dy } = input.consumeLookDelta();
    if (dx === 0 && dy === 0) return;

    this.yaw.rotation.y -= dx * this.config.mouseSensitivity;
    this.pitch.rotation.x -= dy * this.config.mouseSensitivity;

    const limit = Math.PI / 2 - 0.05;
    this.pitch.rotation.x = THREE.MathUtils.clamp(this.pitch.rotation.x, -limit, limit);
  }

  private updateMovement(
    dt: number,
    input: InputManager,
    getGroundHeight: (x: number, z: number) => number,
  ): void {
    const { state } = input;

    // Determine posture
    this.posture = !this.mounted && state.crouch ? 'crouching' : 'standing';

    // Speed & noise radius per GDD
    let speed = this.config.walkSpeed;
    this.noiseRadius = 15; // andando
    if (this.mounted) {
      const moving = state.forward || state.backward || state.left || state.right;
      speed = state.run && moving ? this.config.mountRunSpeed : this.config.mountWalkSpeed;
      this.noiseRadius = !moving ? 4 : state.run ? 60 : 28;
    } else if (this.posture === 'crouching') {
      speed = this.config.crouchSpeed;
      this.noiseRadius = 3;
    } else if (state.run && !this.carryBlocksRun && (state.forward || state.backward || state.left || state.right)) {
      speed = this.config.runSpeed;
      this.noiseRadius = 40;
    } else if (!state.forward && !state.backward && !state.left && !state.right) {
      this.noiseRadius = 1.5; // parado
    }
    speed *= this.mounted ? 1 : this.carrySpeedMultiplier;

    // Direction
    const moveX = (state.right ? 1 : 0) - (state.left ? 1 : 0);
    const moveZ = (state.backward ? 1 : 0) - (state.forward ? 1 : 0);

    this.tempForward.set(0, 0, -1).applyQuaternion(this.yaw.quaternion);
    this.tempForward.y = 0;
    this.tempForward.normalize();
    this.tempRight.set(1, 0, 0).applyQuaternion(this.yaw.quaternion);
    this.tempRight.y = 0;
    this.tempRight.normalize();

    this.velocity.set(0, 0, 0);
    if (moveX !== 0 || moveZ !== 0) {
      this.velocity
        .addScaledVector(this.tempForward, -moveZ)
        .addScaledVector(this.tempRight, moveX);
      if (this.velocity.lengthSq() > 0) this.velocity.normalize().multiplyScalar(speed);
    }

    // Apply horizontal movement
    this.yaw.position.x += this.velocity.x * dt;
    this.yaw.position.z += this.velocity.z * dt;

    // Ground follow + gravity
    const ground = getGroundHeight(this.yaw.position.x, this.yaw.position.z);
    const eyeOffset = this.mounted
      ? this.config.mountEyeHeight
      : this.posture === 'crouching' ? this.config.crouchEyeHeight : this.config.eyeHeight;
    const targetEye = ground + eyeOffset;

    // Smooth vertical adjustment (crouch transition) + snap to ground
    const currentY = this.yaw.position.y;
    const smooth = 1 - Math.exp(-10 * dt);
    let nextY = currentY + (targetEye - currentY) * smooth;

    // Basic gravity if somehow above ground
    if (nextY > targetEye + 0.05) {
      this.verticalVelocity -= this.config.gravity * dt;
      nextY += this.verticalVelocity * dt;
      if (nextY < targetEye) {
        nextY = targetEye;
        this.verticalVelocity = 0;
      }
    } else {
      this.verticalVelocity = 0;
      nextY = THREE.MathUtils.lerp(currentY, targetEye, smooth);
      if (Math.abs(nextY - targetEye) < 0.001) nextY = targetEye;
    }

    this.yaw.position.y = nextY;

    // Head bob
    const moving = moveX !== 0 || moveZ !== 0;
    const bobTarget = moving ? 1 : 0;
    this.bobAmount += (bobTarget - this.bobAmount) * (1 - Math.exp(-6 * dt));
    const bobSpeed = this.mounted ? (state.run ? 11 : 7.5) : this.posture === 'crouching' ? 5 : state.run ? 9 : 6.5;
    if (this.bobAmount > 0.001) {
      this.bobTime += dt * bobSpeed;
    }
    const bobY = Math.sin(this.bobTime) * 0.035 * this.bobAmount;
    const bobX = Math.cos(this.bobTime * 0.5) * 0.02 * this.bobAmount;
    this.camera.position.set(bobX, bobY, 0);
  }

  private updatePostureUi(): void {
    const el = document.getElementById('status-posture');
    if (!el) return;
    const label = this.mounted
      ? (this.noiseRadius >= 50 ? 'GALOPE' : 'MONTADO')
      : this.posture === 'crouching' ? 'AGACHADO' : this.noiseRadius >= 40 ? 'CORRENDO' : 'EM PE';
    if (el.textContent !== label) el.textContent = label;
  }
}
