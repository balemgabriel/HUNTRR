import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { InputManager } from './InputManager';
import { Noise2D } from './Noise';
import { Player } from '../entities/Player';
import { Camp } from '../entities/Camp';
import { Campfire } from '../entities/Campfire';
import { Animal, type AnimalSpecies } from '../entities/Animal';
import { Inventory } from '../systems/Inventory';
import { AMMO_DEFS, WeaponSystem, type AmmoDef } from '../systems/WeaponSystem';
import { createRetroPostProcessShader } from '../shaders/RetroPostProcess';
import { WindSystem } from '../systems/WindSystem';

interface Projectile {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  gravity: number;
  life: number;
  damage: number;
  drawPower: number; // 0..1 (bow draw tension), 1 for non-bow projectiles
  peltPenalty: number;
}

interface CollectiblePlant {
  id: number;
  mesh: THREE.Group;
  itemId: 'herb_fibra' | 'herb_raiz' | 'herb_cogumelo';
  name: string;
  collected: boolean;
  position: THREE.Vector3;
}

export class Engine {
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly input: InputManager;
  readonly player: Player;
  readonly inventory = new Inventory();
  readonly weapons: WeaponSystem;

  private readonly composer: EffectComposer;
  private readonly retroPass: ShaderPass;
  private readonly clock = new THREE.Clock();
  private readonly container: HTMLElement;
  private rafId: number | null = null;

  // Terrain
  private readonly noise = new Noise2D(20261215);
  private readonly terrainSize = 260;
  private readonly terrainSegments = 180;
  private readonly terrainMaxHeight = 9;
  private terrain!: THREE.Mesh;

  // Pixel scale: 1 = native, 2 = half-res (more retro).
  private readonly pixelScale = 2;

  // World
  private camp!: Camp;
  private campfire!: Campfire;
  private readonly wind: WindSystem;
  private readonly animals: Animal[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly odorSources: Array<{ pos: THREE.Vector3; radius: number; timeLeft: number; type: 'blood' | 'bait' }> = [];
  private readonly baitPickups: Array<{ mesh: THREE.Group; pos: THREE.Vector3; timeLeft: number }> = [];
  private readonly beltAnimals: Animal[] = [];
  private shoulderedAnimal: Animal | null = null;
  private readonly carryVisuals: THREE.Group[] = [];
  private readonly cart: {
    group: THREE.Group;
    attached: boolean;
    items: Array<{
      species: AnimalSpecies;
      label: string;
      carcassId: 'carcass_rabbit' | 'carcass_hare' | 'carcass_deer' | 'carcass_moose';
      meat: number;
      pelt: 'pelt_rabbit' | 'pelt_hare' | 'pelt_deer' | 'pelt_moose';
      trophy?: string;
      peltPenalty: number;
    }>;
    capacity: number;
  } = { group: new THREE.Group(), attached: false, items: [], capacity: 5 };
  private readonly plants: CollectiblePlant[] = [];
  private readonly firewoodPickups: Array<{ mesh: THREE.Group; position: THREE.Vector3; collected: boolean }> = [];
  private nextPlantId = 1;

  // Time
  private timeOfDay = 9.5; // 09:30 (dia)
  private readonly dayLengthMinutes = 24; // real minutes for a full day (slow passage). Sleep jumps.

  // UI
  private promptText: string | null = null;
  private promptEl: HTMLElement | null = null;

  // Bow draw
  private bowDrawing = false;
  private bowTension = 0; // 0..1
  private bowHoldTime = 0;
  private bowTremor = 0;
  private bowArrowHideTimer = 0;
  private bowView!: THREE.Group;
  private bowString!: THREE.Line;
  private bowArrowView!: THREE.Mesh;
  private bowDrawHand!: THREE.Group;

  // Rifle first-person view / feedback
  private rifleView!: THREE.Group;
  private rifleMagazineView!: THREE.Mesh;
  private rifleFlashView!: THREE.Mesh;
  private rifleRecoil = 0;
  private rifleFlashTimer = 0;
  private shotNoiseTimer = 0;
  private shotNoiseRadius = 0;

  // Processing minigame
  private minigame: null | {
    carcassId: 'carcass_rabbit' | 'carcass_hare' | 'carcass_deer' | 'carcass_moose';
    label: string;
    meat: number;
    pelt: 'pelt_rabbit' | 'pelt_hare' | 'pelt_deer' | 'pelt_moose';
    trophy: string | null;
    quality: number; // 1..3 (stars)
    stageIndex: number; // 0 incision, 1 pull, 2 collect
    message: string;
    pointerX: number;
    pointerY: number;
    pointerDown: boolean;
    incisionProgress: number; // 0..1
    incisionPoints: Array<{ x: number; y: number }>;
    pullProgress: number[];
    activePull: number;
    parts: Array<{ id: string; label: string; x: number; y: number; w: number; h: number; collected: boolean }>;
    dragPart: null | { id: string; label: string; x: number; y: number; w: number; h: number; collected: boolean };
    penaltyCooldown: number;
  } = null;

  // Lighting refs for day/night tint
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;

  constructor(container: HTMLElement) {
    this.container = container;
    this.promptEl = document.getElementById('interaction-prompt');

    // Scene
    this.scene = new THREE.Scene();
    const skyColor = 0x9fb3c8;
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.FogExp2(skyColor, 0.012);

    // Camera
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 260);
    this.camera.rotation.order = 'YXZ';

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.style.outline = 'none';
    this.container.appendChild(this.renderer.domElement);

    // Input
    this.input = new InputManager(this.renderer.domElement);

    // Player
    this.player = new Player(this.camera);
    this.weapons = new WeaponSystem(this.inventory);
    this.scene.add(this.player.yaw);
    this.createBowView();
    this.createRifleView();

    // Lights
    this.setupLights();

    // World
    this.createTerrain();
    this.createTrees(520);
    this.createBushes(220);
    this.createRocks(90);
    this.createCollectiblePlants(90);
    this.createFirewoodPickups(35);
    this.createLandmarks();
    this.createCamp();
    this.createCart();
    this.wind = new WindSystem(this.scene);
    this.spawnAnimals();

    // Place player near camp
    const startX = -2;
    const startZ = 10;
    this.player.position.set(startX, this.getTerrainHeight(startX, startZ) + 1.7, startZ);

    // Post-processing
    const renderPass = new RenderPass(this.scene, this.camera);
    this.retroPass = new ShaderPass(createRetroPostProcessShader());
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(renderPass);
    this.composer.addPass(this.retroPass);

    // Initial field kit: enough variety to experiment with ammo right away.
    this.inventory.add('arrow_wood', 18);
    this.inventory.add('arrow_broad', 6);
    this.inventory.add('arrow_light', 10);
    this.inventory.add('round_standard', 30);
    this.inventory.add('round_soft', 10);
    this.inventory.add('round_fmj', 12);

    // Start ready to hunt: one arrow nocked and a full magazine.
    this.inventory.remove('arrow_wood', 1);
    this.weapons.loadedAmmo.bow = 'arrow_wood';
    this.inventory.remove('round_standard', 5);
    this.weapons.loadedAmmo.rifle = 'round_standard';
    this.weapons.magazine = 5;

    // Initial UI
    this.inventory.render();
    this.weapons.render();
    this.updateTimeUi();
    this.applyTimeOfDayLighting();
    this.showPickupLog('Acampamento montado. Escolha sua arma na mesa. (1 arco / 2 rifle)');

    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', (e) => this.onMinigameKey(e));
    window.addEventListener('mousedown', (e) => this.onMinigameMouse(e));
    window.addEventListener('mousemove', (e) => this.onMinigameMouseMove(e));
    window.addEventListener('mouseup', (e) => this.onMinigameMouseUp(e));
  }

  start(): void {
    if (this.rafId !== null) return;
    this.clock.start();
    const loop = () => {
      this.rafId = requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.update(dt);
      this.render();
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private update(dt: number): void {
    if (this.minigame) {
      this.updateMinigame(dt);
      // keep world ambiance a bit
      this.updateTime(dt);
      this.campfire.update(dt);
      this.wind.update(dt, this.player.position);
      this.updateWindUi();
      this.updateOdorSources(dt);
      this.updateBowView(dt);
      // drain input so clicks/presses don't leak into gameplay
      this.input.consumeFirePress();
      this.input.consumeFireRelease();
      this.input.consumeInteractPress();
      return;
    }

    this.player.update(dt, this.input, (x, z) => this.getTerrainHeight(x, z));
    this.applyShotNoise(dt);
    this.confinePlayerToWorld();
    this.updateTime(dt);
    this.wind.update(dt, this.player.position);
    this.updateWindUi();
    this.updateOdorSources(dt);
    this.updateAnimals(dt);
    this.updateProjectiles(dt);
    this.updateCart(dt);

    const reloadMessage = this.weapons.updateReload(dt);
    if (reloadMessage) this.showPickupLog(reloadMessage);

    this.handleWeaponInput();
    this.updateBowDraw(dt);
    this.updateBowView(dt);
    this.updateRifleView(dt);
    this.weapons.render(this.getAimStatus());
    this.handleInteraction();
    this.updateInteractionPrompt();
    this.updateMinimap();
    this.campfire.update(dt);
  }

  private render(): void {
    this.composer.render();
  }

  private resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const internalW = Math.max(320, Math.floor(w / this.pixelScale));
    const internalH = Math.max(240, Math.floor(h / this.pixelScale));

    this.renderer.setSize(internalW, internalH, false);
    this.composer.setSize(internalW, internalH);
    this.retroPass.uniforms['resolution'].value.set(internalW, internalH);
  };

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0xddeeff, 0x445533, 0.85);
    this.hemiLight.position.set(0, 50, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.15);
    this.sunLight.position.set(40, 60, 20);
    this.sunLight.castShadow = false;
    this.scene.add(this.sunLight);

    const fill = new THREE.DirectionalLight(0x9bb0c8, 0.25);
    fill.position.set(-30, 20, -20);
    this.scene.add(fill);
  }

  // ---------- Time ----------

  private updateTime(dt: number): void {
    // Slow ambient time progression
    const hoursPerSecond = 24 / (this.dayLengthMinutes * 60);
    this.timeOfDay = (this.timeOfDay + dt * hoursPerSecond) % 24;
    this.updateTimeUi();
    this.applyTimeOfDayLighting();
  }

  private advanceTime(hours: number): void {
    this.timeOfDay = (this.timeOfDay + hours) % 24;
    this.updateTimeUi();
    this.applyTimeOfDayLighting();
  }

  private formatTime(): string {
    const h = Math.floor(this.timeOfDay) % 24;
    const m = Math.floor((this.timeOfDay - Math.floor(this.timeOfDay)) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private updateTimeUi(): void {
    const el = document.getElementById('status-time');
    if (el) el.textContent = this.formatTime();
  }

  private updateMinimap(): void {
    const canvas = document.getElementById('minimap') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;
    const range = 48; // world units visible across half the map
    const scale = (W / 2) / range;

    const toMap = (x: number, z: number): [number, number] => [
      cx + (x - this.player.position.x) * scale,
      cy + (z - this.player.position.z) * scale,
    ];

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#141d14';
    ctx.fillRect(0, 0, W, H);

    // Subtle grid
    ctx.strokeStyle = 'rgba(160, 190, 140, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= W; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(W, i); ctx.stroke();
    }

    // North indicator
    ctx.fillStyle = 'rgba(230, 220, 190, 0.75)';
    ctx.font = 'bold 10px Courier New';
    ctx.fillText('N', cx - 3, 11);

    const dot = (x: number, z: number, r: number, color: string, ring = false) => {
      const [mx, my] = toMap(x, z);
      if (mx < -8 || mx > W + 8 || my < -8 || my > H + 8) return;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
      if (ring) {
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    };

    // Camp / campfire / workbenches
    dot(-4.5, 4.2, 4, '#e8b35c', true); // campfire
    dot(-6.8, -0.4, 3, '#c9a86a');      // weapon table
    dot(-2.6, 2.8, 3, '#c9a86a');       // skinning table
    dot(-8.8, 2.2, 2.5, '#9a8aa0');     // tent

    // Cart
    dot(this.cart.group.position.x, this.cart.group.position.z, 4, '#b98b52', true);

    // Bait piles
    for (const bait of this.baitPickups) {
      dot(bait.pos.x, bait.pos.z, 2.5, '#d98c7c');
    }

    // Animals (alive vs dead)
    for (const animal of this.animals) {
      const p = animal.group.position;
      dot(p.x, p.z, animal.isDead ? 2.5 : 3, animal.isDead ? '#9a8a7a' : animal.state === 'FLEEING' ? '#e06b5a' : '#9fd27a', true);
    }

    // Player arrow (facing direction)
    const yaw = this.player.yaw.rotation.y;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(yaw);
    ctx.fillStyle = '#f4efe2';
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Border
    ctx.strokeStyle = 'rgba(201, 168, 106, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
  }

  private updateWindUi(): void {
    const el = document.getElementById('status-wind');
    if (!el) return;

    // Wind direction is where wind BLOWS TO. Show arrow relative to player facing.
    const wind = this.wind.getDirectionXZ();
    const windAngle = Math.atan2(wind.x, wind.y); // world angle
    const rel = windAngle - this.player.yaw.rotation.y;
    const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    const idx = (Math.round(rel / (Math.PI / 4)) + 8) % 8;
    const arrow = arrows[idx];

    const pct = Math.round(this.wind.strength * 100);
    let label = 'Fraco';
    if (pct >= 70) label = 'Forte';
    else if (pct >= 40) label = 'Médio';

    // Helpful hint: arrow shows where scent will travel
    el.textContent = `Vento ${arrow} ${label} (${pct}%)`;
    el.title = 'A seta mostra para onde o vento sopra (seu cheiro vai nessa direção).';
  }

  private applyTimeOfDayLighting(): void {
    // Simple day/night curve
    const t = this.timeOfDay;
    // daylight factor: 1 at noon, ~0 at night
    const daylight = Math.max(0, Math.sin(((t - 6) / 12) * Math.PI));
    const dusk = Math.max(0, 1 - Math.abs(t - 18) / 3) * 0.35;

    const skyDay = new THREE.Color(0x9fb3c8);
    const skyNight = new THREE.Color(0x0b1020);
    const skyDusk = new THREE.Color(0x8a5a4a);
    const sky = skyNight.clone().lerp(skyDay, daylight * 0.9);
    sky.lerp(skyDusk, dusk);

    this.scene.background = sky;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(sky);
      this.scene.fog.density = 0.012 + (1 - daylight) * 0.01;
    }

    this.sunLight.intensity = 0.15 + daylight * 1.05;
    this.sunLight.color.setHSL(0.1, 0.4, 0.6 + daylight * 0.35);
    this.hemiLight.intensity = 0.2 + daylight * 0.7;
  }

  // ---------- Camp / interactions ----------

  private createCart(): void {
    const g = this.cart.group;
    g.name = 'cart';

    const wood = new THREE.MeshLambertMaterial({ color: 0x6f4a2d, flatShading: true });
    const darkWood = new THREE.MeshLambertMaterial({ color: 0x4a2f1b, flatShading: true });
    const metal = new THREE.MeshLambertMaterial({ color: 0x6b6b6b, flatShading: true });

    // Bed
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 2.4), wood);
    bed.position.y = 0.75;
    bed.castShadow = false;
    bed.receiveShadow = true;
    g.add(bed);

    // Side walls
    const sideGeo = new THREE.BoxGeometry(0.12, 0.55, 2.4);
    const left = new THREE.Mesh(sideGeo, darkWood); left.position.set(-0.74, 1.02, 0); g.add(left);
    const right = new THREE.Mesh(sideGeo, darkWood); right.position.set(0.74, 1.02, 0); g.add(right);
    const front = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.55, 0.12), darkWood); front.position.set(0, 1.02, -1.14); g.add(front);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.45, 0.12), darkWood); back.position.set(0, 0.97, 1.14); g.add(back);

    // Handle
    const handleL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.2), darkWood);
    handleL.position.set(-0.28, 0.85, -1.8);
    g.add(handleL);
    const handleR = handleL.clone(); handleR.position.set(0.28, 0.85, -1.8); g.add(handleR);
    const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.08), darkWood);
    handleBar.position.set(0, 0.85, -2.36); g.add(handleBar);

    // Axles / wheels
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 10);
    const wheelPositions: Array<[number, number, number]> = [
      [-0.9, 0.42, -0.75], [0.9, 0.42, -0.75], [-0.9, 0.42, 0.75], [0.9, 0.42, 0.75],
    ];
    for (const [wx, wy, wz] of wheelPositions) {
      const wheel = new THREE.Mesh(wheelGeo, metal);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, wy, wz);
      g.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8), darkWood);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, wy, wz);
      g.add(hub);
    }

    // Cargo pile visual (hidden when empty)
    const cargo = new THREE.Group();
    cargo.name = 'cartCargo';
    cargo.position.set(0, 0.95, 0);
    g.add(cargo);

    const startX = -6.5;
    const startZ = 10.5;
    g.position.set(startX, this.getTerrainHeight(startX, startZ), startZ);
    g.rotation.y = Math.PI * 0.15;
    this.scene.add(g);
    this.updateCartCargoVisual();
  }

  private updateCartCargoVisual(): void {
    const cargo = this.cart.group.getObjectByName('cartCargo') as THREE.Group | null;
    if (!cargo) return;
    while (cargo.children.length > 0) cargo.remove(cargo.children[0]);

    this.cart.items.forEach((item, i) => {
      const isLarge = item.species === 'moose' || item.species === 'deer';
      const scale = isLarge ? (item.species === 'moose' ? 0.5 : 0.42) : 0.28;
      const mat = new THREE.MeshLambertMaterial({ color: item.species === 'moose' ? 0x5b4634 : item.species === 'deer' ? 0x8a6546 : 0x8d7760, flatShading: true });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9 * scale * 1.8, 0.45 * scale * 1.8, 1.2 * scale * 1.8), mat);
      body.position.set((i % 2 === 0 ? -0.25 : 0.25), Math.floor(i / 2) * 0.22, -0.45 + (i % 3) * 0.35);
      body.rotation.y = (i % 2 === 0 ? 0.2 : -0.2);
      cargo.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.35 * scale * 1.8, 0.3 * scale * 1.8, 0.4 * scale * 1.8), mat);
      head.position.set(body.position.x + 0.05, body.position.y + 0.08, body.position.z + 0.38);
      cargo.add(head);
    });
  }

  private isNearCart(radius = 2.4): boolean {
    return this.player.position.distanceTo(this.cart.group.position) < radius;
  }

  private getCartHandleWorldPos(): THREE.Vector3 {
    const local = new THREE.Vector3(0, 0.85, -2.1);
    return this.cart.group.localToWorld(local.clone());
  }

  private updateCart(dt: number): void {
    // Keep cart grounded
    const p = this.cart.group.position;
    p.y = this.getTerrainHeight(p.x, p.z);

    if (!this.cart.attached) return;

    // Pull point behind player
    const back = this.player.forward.clone().multiplyScalar(-2.1);
    const target = this.player.position.clone().add(back);
    target.y = this.getTerrainHeight(target.x, target.z);

    const toTarget = target.sub(p);
    toTarget.y = 0;
    const dist = toTarget.length();
    if (dist > 0.02) {
      const follow = Math.min(dist, dist * Math.min(1, dt * 5.5));
      this.cart.group.position.addScaledVector(toTarget.normalize(), follow);
      this.cart.group.position.y = this.getTerrainHeight(this.cart.group.position.x, this.cart.group.position.z);
    }

    // Face cart toward player
    const look = this.player.position.clone().sub(this.cart.group.position);
    look.y = 0;
    if (look.lengthSq() > 0.001) {
      const desired = Math.atan2(look.x, look.z);
      this.cart.group.rotation.y = this.lerpAngle(this.cart.group.rotation.y, desired, 1 - Math.exp(-5 * dt));
    }

    // If player gets too far, detach
    if (this.player.position.distanceTo(this.cart.group.position) > 4.2) {
      this.cart.attached = false;
      this.updateCarryStats();
      this.showPickupLog('Você soltou a carruagem (muito longe).');
    }
  }

  private toggleCartPull(): void {
    if (this.cart.attached) {
      this.cart.attached = false;
      this.updateCarryStats();
      this.showPickupLog('Carruagem solta.');
      return;
    }
    if (!this.isNearCart(2.8)) {
      this.showPickupLog('Aproxime-se da carruagem para puxar.');
      return;
    }
    if (this.shoulderedAnimal) {
      this.showPickupLog('Você está carregando um animal nos ombros. Coloque na carruagem (E) ou solte (G) antes de puxar.');
      return;
    }
    this.cart.attached = true;
    this.updateCarryStats();
    this.showPickupLog(`Puxando carruagem (${this.cart.items.length}/${this.cart.capacity} carcaças). [H] soltar.`);
  }

  private tryLoadOrUnloadCart(): boolean {
    if (!this.isNearCart(2.8)) return false;

    // Load shouldered medium/large animal
    if (this.shoulderedAnimal) {
      const species = this.shoulderedAnimal.def.species;
      if (species !== 'deer' && species !== 'moose') {
        this.showPickupLog('A carruagem só aceita carcaças médias/grandes (cervo, alce).');
        return true;
      }
      if (this.cart.items.length >= this.cart.capacity) {
        this.showPickupLog('Carruagem cheia (5/5).');
        return true;
      }
      const a = this.shoulderedAnimal;
      const mapping = {
        deer: { carcassId: 'carcass_deer' as const, meat: 3, pelt: 'pelt_deer' as const, label: 'Carcaça de cervo', trophy: 'Galhada de cervo' },
        moose: { carcassId: 'carcass_moose' as const, meat: 5, pelt: 'pelt_moose' as const, label: 'Carcaça de alce', trophy: 'Chifres de alce' },
      };
      const info = mapping[species];
      this.cart.items.push({ species, label: info.label, carcassId: info.carcassId, meat: info.meat, pelt: info.pelt, trophy: info.trophy, peltPenalty: a.peltPenalty });
      this.shoulderedAnimal = null;
      const visual = this.carryVisuals.pop();
      if (visual) this.player.pitch.remove(visual);
      this.updateCartCargoVisual();
      this.updateCarryStats();
      this.showPickupLog(`${info.label} colocada na carruagem (${this.cart.items.length}/${this.cart.capacity}).`);
      return true;
    }

    // Unload to shoulders if free
    if (this.cart.items.length > 0 && this.beltAnimals.length === 0 && !this.shoulderedAnimal) {
      const item = this.cart.items.pop()!;
      // Offscene proxy so it can be carried and processed like any other carcass.
      const proxy = new Animal(item.species, this.cart.group.position.clone(), (x,z)=>this.getTerrainHeight(x,z), this.terrainSize/2 - 4);
      proxy.takeDamage(9999);
      proxy.harvested = true;
      proxy.peltPenalty = item.peltPenalty;
      this.shoulderedAnimal = proxy;
      this.createCarryVisual(proxy, 0);
      this.updateCartCargoVisual();
      this.updateCarryStats();
      this.showPickupLog(`${item.label} retirada da carruagem.`);
      return true;
    }

    return false;
  }

  private createCamp(): void {
    this.camp = new Camp((x, z) => this.getTerrainHeight(x, z));
    this.scene.add(this.camp.group);

    // Interactive campfire at center of camp
    const fireX = -4.5;
    const fireZ = 4.2;
    const firePos = new THREE.Vector3(fireX, this.getTerrainHeight(fireX, fireZ), fireZ);
    this.campfire = new Campfire(firePos);
    this.scene.add(this.campfire.group);
    this.scene.add(this.campfire.light);
  }

  private handleInteraction(): void {
    if (!this.input.consumeInteractPress()) return;
    if (!this.input.state.pointerLocked) return;

    // Cart interactions (load/unload)
    if (this.isNearCart(2.8)) {
      if (this.shoulderedAnimal || (this.cart.items.length > 0 && this.beltAnimals.length === 0 && !this.shoulderedAnimal)) {
        const handled = this.tryLoadOrUnloadCart();
        if (handled) return;
      }
    }

    // Priority: pick up dead animal (belt for small, shoulder for large)
    const dead = this.getNearbyDeadAnimal();
    if (dead) {
      this.pickUpDeadAnimal(dead);
      return;
    }

    // Collectible plant
    const plant = this.getNearbyPlant();
    if (plant) {
      this.collectPlant(plant);
      return;
    }

    // Firewood pickup in world
    const wood = this.getNearbyFirewood();
    if (wood) {
      wood.collected = true;
      this.scene.remove(wood.mesh);
      this.inventory.add('firewood', 1);
      this.showPickupLog('Coletou: Lenha.');
      return;
    }

    // Campfire
    if (this.isNearCampfire()) {
      if (this.campfire.state === 'UNLIT') {
        this.lightCampfire();
      } else {
        this.restAtCampfire();
      }
      return;
    }

    // Camp interactables
    const interactable = this.getNearbyCampInteractable();
    if (!interactable) return;

    if (interactable.id === 'sleep') {
      this.sleepAtCamp();
    } else if (interactable.id === 'skin') {
      this.processCarcassAtTable();
    } else if (interactable.id === 'weapons') {
      this.showPickupLog('Mesa de armas: [1] Arco [2] Rifle | [Q] munição | [R] recarregar | [C] limpar/reabastecer');
    } else if (interactable.id === 'firewood') {
      this.takeWoodFromPile();
    }
  }

  private handleWeaponInput(): void {
    if (this.input.consumeSlot1Press()) {
      this.cancelBowDraw();
      this.weapons.equip('bow');
      this.showPickupLog('Equipou: Arco de caça (segure para puxar, solte para disparar).');
    }
    if (this.input.consumeSlot2Press()) {
      this.cancelBowDraw();
      this.weapons.equip('rifle');
      this.showPickupLog('Equipou: Rifle .30 (mais potente, danifica a pele).');
    }
    if (this.input.consumeAmmoPress()) {
      this.cancelBowDraw();
      const message = this.weapons.selectNextAmmo();
      if (message) this.showPickupLog(message);
    }

    if (this.input.consumeReloadPress()) {
      this.beginReload();
    }

    if (this.input.consumeCleanPress()) {
      const nearWeaponTable = this.isNearCampInteractable('weapons');
      if (nearWeaponTable) {
        this.weapons.cleanCurrent(100);
        const restock = this.weapons.restockSelected();
        this.showPickupLog(`Arma limpa e lubrificada. ${restock}.`);
      } else {
        this.showPickupLog('Vá até a mesa de armas no acampamento para limpar/reabastecer.');
      }
    }

    if (this.input.consumeCampfirePress()) {
      if (this.isNearCampfire()) {
        if (this.campfire.state === 'LIT') {
          this.campfire.extinguish();
          this.showPickupLog('Você apagou a fogueira.');
        } else {
          this.lightCampfire();
        }
      } else {
        this.showPickupLog('Aproxime-se da fogueira do acampamento para acender/apagar.');
      }
    }

    if (this.input.consumeBaitPress()) {
      this.dropBait();
    }

    if (this.input.consumeDropPress()) {
      this.dropCarriedAnimal();
    }

    if (this.input.consumeCartPress()) {
      this.toggleCartPull();
    }

    if (this.bowDrawing && !this.input.state.pointerLocked) {
      this.cancelBowDraw();
    }

    const firePressed = this.input.consumeFirePress();
    const fireReleased = this.input.consumeFireRelease();

    if (this.weapons.def.id === 'rifle') {
      if (firePressed) this.tryShootRifle();
      // ignore release for rifle
    } else {
      // Bow: hold to draw, release to shoot
      if (firePressed && !this.bowDrawing) {
        this.startBowDraw();
      }
      if (fireReleased && this.bowDrawing) {
        this.releaseBow();
      }
    }
  }

  private getNearbyCampInteractable() {
    const p = this.player.position;
    let best: { id: 'sleep' | 'skin' | 'weapons' | 'firewood'; label: string; dist: number } | null = null;
    for (const it of this.camp.interactables) {
      const dx = p.x - it.position.x;
      const dz = p.z - it.position.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist <= it.radius && (!best || dist < best.dist)) {
        best = { id: it.id, label: it.label, dist };
      }
    }
    return best;
  }

  private isNearCampInteractable(id: 'sleep' | 'skin' | 'weapons'): boolean {
    const p = this.player.position;
    return this.camp.interactables.some((it) => {
      if (it.id !== id) return false;
      const dx = p.x - it.position.x;
      const dz = p.z - it.position.z;
      return Math.sqrt(dx * dx + dz * dz) <= it.radius;
    });
  }

  private updateInteractionPrompt(): void {
    if (!this.promptEl) return;
    let text: string | null = null;

    if (this.isNearCart(2.8)) {
      if (this.shoulderedAnimal) {
        text = `[E] Colocar ${this.shoulderedAnimal.def.name.toLowerCase()} na carruagem (${this.cart.items.length}/${this.cart.capacity})   [H] Puxar/soltar`;
      } else if (this.cart.items.length > 0 && this.beltAnimals.length === 0) {
        text = `[E] Retirar carcaça da carruagem (${this.cart.items.length}/${this.cart.capacity})   [H] Puxar/soltar`;
      } else {
        text = `[H] Puxar carruagem (${this.cart.items.length}/${this.cart.capacity})`;
      }
    } else {
      const dead = this.getNearbyDeadAnimal();
      if (dead) {
        text = `[E] Coletar ${dead.def.name.toLowerCase()}`;
      } else {
      const plant = this.getNearbyPlant();
      if (plant) {
        text = `[E] Coletar ${plant.name.toLowerCase()}`;
      } else {
        const wood = this.getNearbyFirewood();
        if (wood) {
          text = '[E] Coletar lenha';
        } else if (this.isNearCampfire()) {
          text = this.campfire.state === 'LIT'
            ? '[E] Descansar na fogueira   [F] Apagar fogueira'
            : '[E] Acender fogueira   [F] Acender';
        } else {
          const camp = this.getNearbyCampInteractable();
          if (camp) text = camp.label;
        }
      }
      }
    }

    if (text !== this.promptText) {
      this.promptText = text;
      this.promptEl.textContent = text ?? '';
      this.promptEl.classList.toggle('visible', !!text);
    }
  }

  private isNearCampfire(): boolean {
    const p = this.player.position;
    const dx = p.x - this.campfire.position.x;
    const dz = p.z - this.campfire.position.z;
    return Math.hypot(dx, dz) <= this.campfire.interactRadius;
  }

  private getNearbyFirewood(): { mesh: THREE.Group; position: THREE.Vector3; collected: boolean } | null {
    const p = this.player.position;
    for (const w of this.firewoodPickups) {
      if (w.collected) continue;
      if (p.distanceTo(w.position) < 1.8) return w;
    }
    return null;
  }

  private lightCampfire(): void {
    if (this.campfire.state === 'LIT') return;
    if (this.inventory.has('firewood', 1)) {
      this.inventory.remove('firewood', 1);
      this.campfire.lightUp();
      this.showPickupLog('Você acendeu a fogueira (usou 1 lenha).');
    } else {
      // MVP: allow lighting without firewood but give clear feedback
      this.campfire.lightUp();
      this.showPickupLog('Você acendeu a fogueira (sem lenha no inventário, modo acampamento).');
    }
  }

  private restAtCampfire(): void {
    // Cook one raw meat if available
    let cookedMsg = '';
    if (this.inventory.has('meat_raw', 1)) {
      this.inventory.remove('meat_raw', 1);
      this.inventory.add('meat_cooked', 1);
      cookedMsg = ' Preparou 1 carne assada.';
    }

    // Pass time a bit (rest)
    const before = this.timeOfDay;
    if (this.timeOfDay > 7 && this.timeOfDay < 18) {
      this.advanceTime(2);
      this.showPickupLog(`Você descansou na fogueira por um tempo.${cookedMsg} Agora são ${this.formatTime()}.`);
    } else {
      // Rest until morning
      let hoursToAdvance = 6 - this.timeOfDay;
      if (hoursToAdvance <= 0.5) hoursToAdvance += 24;
      this.advanceTime(hoursToAdvance);
      this.showPickupLog(`Você descansou na fogueira até amanhecer.${cookedMsg} Agora são ${this.formatTime()}.`);
    }
    void before;
  }

  private takeWoodFromPile(): void {
    if (this.camp.firewoodAvailable <= 0) {
      this.showPickupLog('A pilha de lenha do acampamento acabou. Colete lenha na mata.');
      return;
    }
    this.camp.firewoodAvailable -= 1;
    this.inventory.add('firewood', 1);
    this.showPickupLog(`Pegou 1 lenha da pilha. (${this.camp.firewoodAvailable} restantes)`);
  }

  private sleepAtCamp(): void {
    // Pass time to next morning or +8 hours
    const targetMorning = 6;
    let hoursToAdvance = targetMorning - this.timeOfDay;
    if (hoursToAdvance <= 0.5) hoursToAdvance += 24;
    // If it's day, just rest a bit
    if (this.timeOfDay > 7 && this.timeOfDay < 20) {
      hoursToAdvance = 2;
    }
    this.advanceTime(hoursToAdvance);
    this.showPickupLog(`Você descansou no acampamento. Agora são ${this.formatTime()}.`);
  }


  private processCarcassAtTable(): void {
    if (this.minigame) return;

    const carried = this.takeCarriedCarcassForProcessing();
    if (carried) {
      const mapping = {
        rabbit: { id: 'carcass_rabbit', meat: 1, pelt: 'pelt_rabbit', label: 'Carcaça de coelho' },
        hare: { id: 'carcass_hare', meat: 1, pelt: 'pelt_hare', label: 'Carcaça de lebre' },
        deer: { id: 'carcass_deer', meat: 3, pelt: 'pelt_deer', label: 'Carcaça de cervo', trophy: 'Galhada de cervo' },
        moose: { id: 'carcass_moose', meat: 5, pelt: 'pelt_moose', label: 'Carcaça de alce', trophy: 'Chifres de alce' },
      } as const;
      const info = mapping[carried.def.species];
      this.startProcessingMinigame(info, carried);
      return;
    }

    const carcassOrder: Array<{
      id: 'carcass_moose' | 'carcass_deer' | 'carcass_hare' | 'carcass_rabbit';
      meat: number;
      pelt: 'pelt_moose' | 'pelt_deer' | 'pelt_hare' | 'pelt_rabbit';
      label: string;
      trophy?: string;
    }> = [
      { id: 'carcass_moose', meat: 5, pelt: 'pelt_moose', label: 'Carca?a de alce', trophy: 'Chifres de alce' },
      { id: 'carcass_deer', meat: 3, pelt: 'pelt_deer', label: 'Carca?a de cervo', trophy: 'Galhada de cervo' },
      { id: 'carcass_hare', meat: 1, pelt: 'pelt_hare', label: 'Carca?a de lebre' },
      { id: 'carcass_rabbit', meat: 1, pelt: 'pelt_rabbit', label: 'Carca?a de coelho' },
    ];
    for (const c of carcassOrder) {
      if (this.inventory.has(c.id, 1)) {
        this.startProcessingMinigame(c);
        return;
      }
    }
    this.showPickupLog('Sem carca?a para processar. Cace e colete um animal primeiro.');
  }

  private startProcessingMinigame(c: {
    id: 'carcass_moose' | 'carcass_deer' | 'carcass_hare' | 'carcass_rabbit';
    meat: number;
    pelt: 'pelt_moose' | 'pelt_deer' | 'pelt_hare' | 'pelt_rabbit';
    label: string;
    trophy?: string;
  }, animal?: Animal | null): void {
    this.inventory.remove(c.id, 1);
    this.input.setCaptureBlocked(true);
    this.weapons.cancelReload();
    this.cancelBowDraw();
    const shotPenalty = animal ? Math.min(2, animal.peltPenalty) : 0;
    this.minigame = {
      carcassId: c.id,
      label: c.label,
      meat: c.meat,
      pelt: c.pelt,
      trophy: c.trophy ?? null,
      quality: Math.max(1, 3 - shotPenalty),
      stageIndex: 0,
      message: 'Segure o clique e siga a linha de incisão.',
      pointerX: 0.3,
      pointerY: 0.58,
      pointerDown: false,
      incisionProgress: 0,
      incisionPoints: this.makeIncisionPath(),
      pullProgress: [0, 0, 0],
      activePull: -1,
      parts: [
        { id: 'entrails', label: 'Entranhas', x: 0.52, y: 0.55, w: 0.12, h: 0.10, collected: false },
        { id: 'meat', label: 'Carne', x: 0.38, y: 0.46, w: 0.10, h: 0.08, collected: false },
        { id: 'meat2', label: 'Carne', x: 0.62, y: 0.46, w: 0.10, h: 0.08, collected: false },
      ],
      dragPart: null,
      penaltyCooldown: 0,
    };
    // add trophy part for larger animals
    if (c.trophy) {
      this.minigame.parts.push({ id: 'trophy', label: c.trophy, x: 0.50, y: 0.28, w: 0.10, h: 0.08, collected: false });
    }
    // add extra meat for larger animals
    if (c.meat >= 3) {
      this.minigame.parts.push({ id: 'meat3', label: 'Carne', x: 0.50, y: 0.64, w: 0.10, h: 0.08, collected: false });
    }
    this.showMinigame(true);
    this.renderMinigame();
    this.showPickupLog(`Iniciou processamento: ${c.label.toLowerCase()}.`);
  }

  private makeIncisionPath(): Array<{x:number;y:number}> {
    // Normalized points over the carcass silhouette
    return [
      { x: 0.30, y: 0.58 },
      { x: 0.36, y: 0.55 },
      { x: 0.42, y: 0.53 },
      { x: 0.50, y: 0.52 },
      { x: 0.58, y: 0.53 },
      { x: 0.64, y: 0.55 },
      { x: 0.70, y: 0.58 },
    ];
  }

  private stageName(stageIndex: number): string {
    if (stageIndex === 0) return 'Etapa 1/3: Incisão inicial (abrir o couro)';
    if (stageIndex === 1) return 'Etapa 2/3: Separar e puxar o couro';
    return 'Etapa 3/3: Evisceração e coleta de partes';
  }

  private showMinigame(show: boolean): void {
    const el = document.getElementById('minigame');
    if (!el) return;
    el.classList.toggle('hidden', !show);
  }

  private getMinigameCanvas(): HTMLCanvasElement | null {
    return document.getElementById('mg-canvas') as HTMLCanvasElement | null;
  }

  private getCanvasPos(e: MouseEvent, allowOutside = false): { x: number; y: number } | null {
    const canvas = this.getMinigameCanvas();
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    if (!inside && !allowOutside) return null;
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  }

  private renderMinigame(): void {
    const mg: any = this.minigame;
    if (!mg) return;
    const stage = document.getElementById('mg-stage');
    const animal = document.getElementById('mg-animal');
    const quality = document.getElementById('mg-quality');
    const msg = document.getElementById('mg-msg');
    if (stage) stage.textContent = this.stageName(mg.stageIndex);
    if (animal) animal.textContent = mg.label;
    if (quality) quality.textContent = `Qualidade da pele: ${'*'.repeat(mg.quality)}${'-'.repeat(3 - mg.quality)} (${mg.quality}/3)`;
    if (msg) msg.textContent = mg.message;

    const canvas = this.getMinigameCanvas();
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // background
    ctx.fillStyle = '#2b241c';
    ctx.fillRect(0, 0, W, H);

    // table/ground
    ctx.fillStyle = '#3a2f24';
    ctx.fillRect(0, H * 0.72, W, H * 0.28);

    // carcass silhouette (simple)
    this.drawCarcass(ctx, W, H, mg);

    if (mg.stageIndex === 0) this.drawIncisionStage(ctx, W, H, mg);
    else if (mg.stageIndex === 1) this.drawPullStage(ctx, W, H, mg);
    else this.drawPartsStage(ctx, W, H, mg);

    // knife cursor
    const kx = mg.pointerX * W;
    const ky = mg.pointerY * H;
    ctx.save();
    ctx.translate(kx, ky);
    ctx.rotate(-0.7);
    ctx.fillStyle = '#d8d2c8';
    ctx.fillRect(-2, -18, 4, 22);
    ctx.fillStyle = '#7a5a3a';
    ctx.fillRect(-3, 4, 6, 14);
    ctx.restore();
  }

  private drawCarcass(ctx: CanvasRenderingContext2D, W: number, H: number, mg: any): void {
    const cx = W * 0.5;
    const cy = H * 0.57;
    const id = String(mg.carcassId ?? '');
    const isLarge = id.includes('moose') || id.includes('deer');
    const isMoose = id.includes('moose');
    const bodyW = W * (isMoose ? 0.3 : isLarge ? 0.28 : 0.24);
    const bodyH = H * (isMoose ? 0.17 : isLarge ? 0.15 : 0.13);

    // Soft shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy + bodyH * 0.95, bodyW * 1.05, bodyH * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hind legs (behind body)
    const legColor = '#5a3f2f';
    const hoofColor = '#2f2722';
    const drawLeg = (lx: number, ly: number, len: number, ang: number, thick: number) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang);
      ctx.fillStyle = legColor;
      this.roundRect(ctx, -thick / 2, 0, thick, len, thick * 0.25);
      ctx.fill();
      ctx.fillStyle = hoofColor;
      this.roundRect(ctx, -thick / 2 - 1, len - 6, thick + 2, 8, 2);
      ctx.fill();
      ctx.restore();
    };
    const legLen = bodyH * (isLarge ? 1.15 : 0.95);
    const legThick = bodyW * 0.1;
    drawLeg(cx - bodyW * 0.52, cy + bodyH * 0.35, legLen, 0.18, legThick);
    drawLeg(cx - bodyW * 0.28, cy + bodyH * 0.42, legLen * 0.95, 0.06, legThick);
    drawLeg(cx + bodyW * 0.18, cy + bodyH * 0.42, legLen * 0.95, -0.04, legThick);
    drawLeg(cx + bodyW * 0.42, cy + bodyH * 0.35, legLen, -0.16, legThick);

    // Tail
    ctx.fillStyle = '#6a4a38';
    ctx.beginPath();
    ctx.ellipse(cx - bodyW * 1.02, cy - bodyH * 0.05, bodyW * 0.09, bodyH * 0.18, -0.4, 0, Math.PI * 2);
    ctx.fill();

    // Main body
    const furBase = isMoose ? '#6b4a35' : isLarge ? '#8a6348' : '#8b6a50';
    const furLight = isMoose ? '#8a664d' : isLarge ? '#b08767' : '#b49174';
    ctx.fillStyle = furBase;
    ctx.beginPath();
    ctx.ellipse(cx, cy, bodyW, bodyH, 0, 0, Math.PI * 2);
    ctx.fill();

    // Chest/shoulder bump
    ctx.fillStyle = furBase;
    ctx.beginPath();
    ctx.ellipse(cx + bodyW * 0.45, cy - bodyH * 0.05, bodyW * 0.42, bodyH * 0.82, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Belly
    ctx.fillStyle = furLight;
    ctx.beginPath();
    ctx.ellipse(cx - bodyW * 0.05, cy + bodyH * 0.18, bodyW * 0.72, bodyH * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fur strokes
    ctx.strokeStyle = 'rgba(40,25,15,0.18)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 18; i++) {
      const sx = cx - bodyW * 0.8 + (i / 17) * bodyW * 1.6;
      const sy = cy - bodyH * 0.55 + (i % 3) * 6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 10, sy + 8);
      ctx.stroke();
    }

    // Neck
    ctx.fillStyle = furBase;
    ctx.save();
    ctx.translate(cx + bodyW * 0.82, cy - bodyH * 0.3);
    ctx.rotate(-0.35);
    this.roundRect(ctx, -bodyW * 0.16, -bodyH * 0.35, bodyW * 0.38, bodyH * 0.95, 12);
    ctx.fill();
    ctx.restore();

    // Head
    const hx = cx + bodyW * 1.08;
    const hy = cy - bodyH * 0.72;
    ctx.fillStyle = furBase;
    ctx.beginPath();
    ctx.ellipse(hx, hy, bodyW * 0.34, bodyH * 0.42, -0.15, 0, Math.PI * 2);
    ctx.fill();
    // Snout
    ctx.fillStyle = '#7a5e4b';
    ctx.beginPath();
    ctx.ellipse(hx + bodyW * 0.24, hy + bodyH * 0.05, bodyW * 0.18, bodyH * 0.22, -0.1, 0, Math.PI * 2);
    ctx.fill();
    // Nose
    ctx.fillStyle = '#3e2f2a';
    ctx.beginPath();
    ctx.ellipse(hx + bodyW * 0.36, hy + bodyH * 0.03, bodyW * 0.05, bodyH * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    // Eye (closed/dead)
    ctx.strokeStyle = '#2f241d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx - bodyW * 0.02, hy - bodyH * 0.08);
    ctx.lineTo(hx + bodyW * 0.1, hy - bodyH * 0.02);
    ctx.moveTo(hx - bodyW * 0.02, hy - bodyH * 0.02);
    ctx.lineTo(hx + bodyW * 0.1, hy - bodyH * 0.08);
    ctx.stroke();

    // Ears / antlers
    if (isMoose || isLarge) {
      // antlers for deer/moose
      ctx.strokeStyle = '#8f7a5e';
      ctx.lineWidth = isMoose ? 5 : 4;
      ctx.lineCap = 'round';
      const ax = hx - bodyW * 0.05;
      const ay = hy - bodyH * 0.35;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - 18, ay - 26);
      ctx.lineTo(ax - 30, ay - 38);
      ctx.moveTo(ax - 18, ay - 26);
      ctx.lineTo(ax - 4, ay - 42);
      ctx.moveTo(ax + 8, ay + 2);
      ctx.lineTo(ax + 20, ay - 24);
      ctx.lineTo(ax + 34, ay - 34);
      ctx.moveTo(ax + 20, ay - 24);
      ctx.lineTo(ax + 10, ay - 40);
      ctx.stroke();
      // ears
      ctx.fillStyle = '#7d5a45';
      ctx.beginPath(); ctx.ellipse(hx - bodyW * 0.12, hy - bodyH * 0.28, bodyW * 0.08, bodyH * 0.16, -0.6, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(hx + bodyW * 0.08, hy - bodyH * 0.30, bodyW * 0.08, bodyH * 0.16, 0.6, 0, Math.PI*2); ctx.fill();
    } else {
      // long ears for hare/rabbit
      ctx.fillStyle = '#8f6f5a';
      ctx.beginPath(); ctx.ellipse(hx - bodyW * 0.1, hy - bodyH * 0.62, bodyW * 0.1, bodyH * 0.55, -0.35, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(hx + bodyW * 0.12, hy - bodyH * 0.66, bodyW * 0.1, bodyH * 0.55, 0.15, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#c7a89a';
      ctx.beginPath(); ctx.ellipse(hx - bodyW * 0.1, hy - bodyH * 0.62, bodyW * 0.05, bodyH * 0.42, -0.35, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(hx + bodyW * 0.12, hy - bodyH * 0.66, bodyW * 0.05, bodyH * 0.42, 0.15, 0, Math.PI*2); ctx.fill();
    }

    // Exposed cavity when opened
    if (mg.stageIndex > 0) {
      ctx.fillStyle = '#7a2f2f';
      ctx.beginPath();
      ctx.ellipse(cx - bodyW * 0.02, cy + bodyH * 0.05, bodyW * 0.45, bodyH * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a44a45';
      ctx.beginPath();
      ctx.ellipse(cx + bodyW * 0.08, cy + bodyH * 0.02, bodyW * 0.18, bodyH * 0.16, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Incision line
    if (mg.incisionProgress > 0) {
      const p = mg.incisionProgress;
      ctx.strokeStyle = '#e7c9bf';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const pts = mg.incisionPoints;
      const max = Math.max(1, Math.floor((pts.length - 1) * p));
      ctx.moveTo(pts[0].x * W, pts[0].y * H);
      for (let i = 1; i <= max; i++) ctx.lineTo(pts[i].x * W, pts[i].y * H);
      ctx.stroke();
    }

    // Small label
    ctx.fillStyle = 'rgba(255,235,210,0.55)';
    ctx.font = '12px Courier New';
    ctx.fillText(isMoose ? 'alce' : isLarge ? 'cervo' : (id.includes('hare') ? 'lebre' : 'coelho'), cx - 18, H * 0.86);
  }

  private roundRect(ctx: CanvasRenderingContext2D, x:number,y:number,w:number,h:number,r:number) {
    ctx.beginPath();
    ctx.moveTo(x+r, y);
    ctx.arcTo(x+w, y, x+w, y+h, r);
    ctx.arcTo(x+w, y+h, x, y+h, r);
    ctx.arcTo(x, y+h, x, y, r);
    ctx.arcTo(x, y, x+w, y, r);
    ctx.closePath();
  }

  private drawIncisionStage(ctx: CanvasRenderingContext2D, W: number, H: number, mg: any): void {
    const pts = mg.incisionPoints;
    // dashed guide
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = '#f0e2b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * W, pts[0].y * H);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * W, pts[i].y * H);
    ctx.stroke();
    ctx.restore();

    // progress
    const p = mg.incisionProgress;
    const max = (pts.length - 1) * p;
    ctx.strokeStyle = '#ffcf7a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * W, pts[0].y * H);
    for (let i = 1; i < pts.length; i++) {
      if (i - 1 <= max) {
        const t = Math.min(1, Math.max(0, max - (i - 1)));
        const ax = pts[i-1].x + (pts[i].x - pts[i-1].x) * t;
        const ay = pts[i-1].y + (pts[i].y - pts[i-1].y) * t;
        ctx.lineTo(ax * W, ay * H);
      }
    }
    ctx.stroke();

    // start/end markers
    ctx.fillStyle = '#bfe08a';
    ctx.beginPath(); ctx.arc(pts[0].x*W, pts[0].y*H, 6, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#e0b08a';
    ctx.beginPath(); ctx.arc(pts[pts.length-1].x*W, pts[pts.length-1].y*H, 6, 0, Math.PI*2); ctx.fill();

    ctx.fillStyle = '#e8dcc2';
    ctx.font = '16px Courier New';
    ctx.fillText('Segure o clique e arraste a faca pela linha tracejada', W*0.17, H*0.16);
  }

  private getPullZones() {
    return [
      { x: 0.38, y: 0.44, tx: 0.22, ty: 0.34, label: 'Puxar couro' },
      { x: 0.62, y: 0.44, tx: 0.78, ty: 0.34, label: 'Puxar couro' },
      { x: 0.50, y: 0.62, tx: 0.50, ty: 0.82, label: 'Puxar couro' },
    ];
  }

  private drawPullStage(ctx: CanvasRenderingContext2D, W: number, H: number, mg: any): void {
    // Three pull zones
    const zones = this.getPullZones();
    ctx.fillStyle = '#e8dcc2';
    ctx.font = '16px Courier New';
    ctx.fillText('Clique e arraste as abas do couro para fora', W*0.24, H*0.16);

    zones.forEach((z, i) => {
      const done = mg.pullProgress[i] >= 1;
      // target
      ctx.strokeStyle = done ? '#9fd27a' : '#d8c88a';
      ctx.lineWidth = 2;
      ctx.strokeRect(z.tx*W-28, z.ty*H-18, 56, 36);
      // source handle
      const px = z.x + (z.tx - z.x) * mg.pullProgress[i];
      const py = z.y + (z.ty - z.y) * mg.pullProgress[i];
      ctx.fillStyle = done ? '#9fd27a' : '#d2a86a';
      ctx.beginPath(); ctx.arc(px*W, py*H, 14, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#f0e6d0';
      ctx.beginPath(); ctx.moveTo(z.x*W, z.y*H); ctx.lineTo(px*W, py*H); ctx.stroke();
    });
  }

  private drawPartsStage(ctx: CanvasRenderingContext2D, W: number, H: number, mg: any): void {
    // collection box
    ctx.strokeStyle = '#cdbb8a';
    ctx.lineWidth = 2;
    ctx.strokeRect(W*0.78, H*0.28, W*0.16, H*0.44);
    ctx.fillStyle = '#e8dcc2';
    ctx.font = '14px Courier New';
    ctx.fillText('Coletar', W*0.81, H*0.25);

    ctx.font = '16px Courier New';
    ctx.fillText('Arraste as partes para a caixa de coleta', W*0.24, H*0.16);

    for (const part of mg.parts) {
      if (part.collected) continue;
      const px = part.x * W;
      const py = part.y * H;
      const pw = part.w * W;
      const ph = part.h * H;
      ctx.save();
      if (part.id === 'entrails') {
        ctx.fillStyle = '#7f3f45';
        ctx.beginPath();
        ctx.ellipse(px, py, pw * 0.45, ph * 0.36, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#a86a6f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px - 6, py, 8, 0.2, Math.PI * 1.2);
        ctx.arc(px + 8, py + 2, 7, -0.6, Math.PI * 0.8);
        ctx.stroke();
      } else if (part.id === 'trophy') {
        ctx.strokeStyle = '#d6c08a';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px - 10, py + 10); ctx.lineTo(px - 20, py - 8); ctx.lineTo(px - 10, py - 16);
        ctx.moveTo(px + 10, py + 10); ctx.lineTo(px + 20, py - 8); ctx.lineTo(px + 10, py - 16);
        ctx.stroke();
        ctx.fillStyle = '#8a6a48';
        ctx.fillRect(px - 8, py + 4, 16, 10);
      } else {
        ctx.fillStyle = '#a3564a';
        this.roundRect(ctx, px - pw / 2, py - ph / 2, pw, ph, 8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,220,210,0.25)';
        ctx.fillRect(px - pw * 0.25, py - ph * 0.25, pw * 0.18, ph * 0.5);
      }
      ctx.fillStyle = '#f2ead8';
      ctx.font = '12px Courier New';
      ctx.fillText(part.label, px - pw / 2, py + ph / 2 + 14);
      ctx.restore();
    }
  }

  private updateMinigame(dt: number): void {
    const mg: any = this.minigame;
    if (!mg) return;
    mg.penaltyCooldown = Math.max(0, mg.penaltyCooldown - dt);

    if (mg.stageIndex === 0 && mg.pointerDown) {
      // advance incision when pointer near current path segment
      const pts = mg.incisionPoints;
      const totalSegs = pts.length - 1;
      const targetIndex = Math.min(totalSegs - 1, Math.floor(mg.incisionProgress * totalSegs));
      const a = pts[targetIndex];
      const b = pts[targetIndex + 1];
      const px = mg.pointerX; const py = mg.pointerY;
      const dist = this.distanceToSegment(px, py, a.x, a.y, b.x, b.y);
      // also require moving forward
      const toEndX = b.x - px; const toEndY = b.y - py;
      if (dist < 0.05) {
        mg.incisionProgress = Math.min(1, mg.incisionProgress + dt * 0.28);
        mg.message = 'Bom corte... mantenha o tra?ado.';
        if (mg.incisionProgress >= 1) {
          mg.stageIndex = 1;
          mg.pointerDown = false;
          mg.message = 'Incis?o completa. Agora puxe o couro pelas abas.';
        }
      } else if (dist > 0.09 && mg.penaltyCooldown <= 0) {
        mg.quality = Math.max(1, mg.quality - 1);
        mg.penaltyCooldown = 0.8;
        mg.message = 'Voc? saiu da linha e rasgou a pele (-1?).';
      }
      void toEndX; void toEndY;
    }

    this.renderMinigame();
  }

  private distanceToSegment(px:number,py:number,ax:number,ay:number,bx:number,by:number): number {
    const abx = bx-ax, aby = by-ay;
    const apx = px-ax, apy = py-ay;
    const ab2 = abx*abx + aby*aby || 1;
    let t = (apx*abx + apy*aby) / ab2;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + abx*t, cy = ay + aby*t;
    return Math.hypot(px-cx, py-cy);
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  private onMinigameKey(e: KeyboardEvent): void {
    if (!this.minigame) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      this.cancelMinigame();
      return;
    }
  }

  private onMinigameMouse(e: MouseEvent): void {
    const mg: any = this.minigame;
    if (!mg) return;
    if (e.button !== 0) return;
    const pos = this.getCanvasPos(e);
    if (!pos) return;
    mg.pointerX = pos.x; mg.pointerY = pos.y;
    mg.pointerDown = true;

    if (mg.stageIndex === 1) {
      const zones = this.getPullZones();
      let best = -1;
      let bestD = 999;
      zones.forEach((z, i) => {
        if (mg.pullProgress[i] >= 1) return;
        const d = Math.hypot(pos.x - z.x, pos.y - z.y);
        if (d < 0.1 && d < bestD) {
          best = i;
          bestD = d;
        }
      });
      mg.activePull = best;
    }

    if (mg.stageIndex === 2) {
      // pick part
      for (const part of mg.parts) {
        if (part.collected) continue;
        if (Math.abs(pos.x - part.x) < part.w / 2 && Math.abs(pos.y - part.y) < part.h / 2) {
          mg.dragPart = part;
          break;
        }
      }
    }
  }

  private onMinigameMouseMove(e: MouseEvent): void {
    const mg: any = this.minigame;
    if (!mg) return;
    const pos = this.getCanvasPos(e, mg.pointerDown);
    if (!pos) return;
    mg.pointerX = pos.x; mg.pointerY = pos.y;

    if (mg.stageIndex === 1 && mg.pointerDown) {
      const zones = this.getPullZones();
      if (mg.activePull < 0) {
        // pick nearest source handle
        let best = -1;
        let bestD = 999;
        zones.forEach((z, i) => {
          if (mg.pullProgress[i] >= 1) return;
          const currentX = z.x + (z.tx - z.x) * mg.pullProgress[i];
          const currentY = z.y + (z.ty - z.y) * mg.pullProgress[i];
          const d = Math.hypot(pos.x - currentX, pos.y - currentY);
          if (d < 0.12 && d < bestD) {
            best = i;
            bestD = d;
          }
        });
        mg.activePull = best;
      }
      if (mg.activePull >= 0) {
        const z = zones[mg.activePull];
        // progress based on movement toward target
        const total = Math.hypot(z.tx - z.x, z.ty - z.y) || 1;
        const proj = ((pos.x - z.x) * (z.tx - z.x) + (pos.y - z.y) * (z.ty - z.y)) / (total * total);
        mg.pullProgress[mg.activePull] = Math.max(mg.pullProgress[mg.activePull], Math.min(1, proj));
        if (mg.pullProgress[mg.activePull] >= 1) {
          mg.pullProgress[mg.activePull] = 1;
          mg.activePull = -1;
          mg.message = 'Aba do couro separada.';
          if (mg.pullProgress.every((p: number) => p >= 1)) {
            mg.stageIndex = 2;
            mg.pointerDown = false;
            mg.message = 'Couro removido. Arraste as partes para a caixa.';
          }
        }
      }
    }

    if (mg.stageIndex === 2 && mg.pointerDown && mg.dragPart) {
      mg.dragPart.x = pos.x;
      mg.dragPart.y = pos.y;
    }
  }

  private onMinigameMouseUp(e: MouseEvent): void {
    const mg: any = this.minigame;
    if (!mg) return;
    if (e.button !== 0) return;
    mg.pointerDown = false;
    mg.activePull = -1;

    if (mg.stageIndex === 2 && mg.dragPart) {
      const part = mg.dragPart;
      // collection box area
      if (part.x > 0.78 && part.x < 0.94 && part.y > 0.28 && part.y < 0.72) {
        part.collected = true;
        mg.message = `Coletado: ${part.label}.`;
        if (mg.parts.every((p:any)=>p.collected)) {
          this.finishMinigame();
          return;
        }
      }
      mg.dragPart = null;
    }
  }

  private finishMinigame(): void {
    const mg: any = this.minigame;
    if (!mg) return;
    this.minigame = null;
    this.showMinigame(false);
    this.input.setCaptureBlocked(false);

    // Rewards
    this.inventory.add('meat_raw', mg.meat);
    this.inventory.add(mg.pelt, 1);
    this.inventory.add('entrails', 1);
    if (mg.trophy) {
      this.showPickupLog(`Troféu obtido: ${mg.trophy}.`);
    }

    this.showPickupLog(`Processamento concluído: ${mg.label.toLowerCase()} | Pele ${'*'.repeat(mg.quality)}${'-'.repeat(3 - mg.quality)} | +${mg.meat} carne + 1 entranhas.`);
  }

  private cancelMinigame(): void {
    const mg: any = this.minigame;
    if (!mg) return;
    // return carcass so player doesn't lose it
    this.inventory.add(mg.carcassId, 1);
    this.minigame = null;
    this.showMinigame(false);
    this.input.setCaptureBlocked(false);
    this.showPickupLog('Processamento cancelado. A carcaça foi guardada.');
  }
  // ---------- Bow first-person view ----------

  private createBowView(): void {
    this.bowView = new THREE.Group();
    this.bowView.name = 'bowView';
    // Pushed further from camera to avoid near-plane clipping
    this.bowView.position.set(0.22, -0.24, -0.78);
    this.bowView.rotation.set(0.02, -0.18, 0.02);
    this.bowView.scale.setScalar(0.9);

    const woodMat = new THREE.MeshLambertMaterial({ color: 0x7a4f2e, flatShading: true });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x4a2f1b, flatShading: true });
    const stringMat = new THREE.LineBasicMaterial({ color: 0xe8e0cf });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xc9a07a, flatShading: true });
    const sleeveMat = new THREE.MeshLambertMaterial({ color: 0x5a5a4a, flatShading: true });

    // Limbs (upper/lower)
    const limbGeo = new THREE.BoxGeometry(0.05, 0.42, 0.05);
    const upper = new THREE.Mesh(limbGeo, woodMat);
    upper.position.set(0, 0.24, 0);
    upper.rotation.z = -0.28;
    this.bowView.add(upper);

    const lower = new THREE.Mesh(limbGeo, woodMat);
    lower.position.set(0, -0.24, 0);
    lower.rotation.z = 0.28;
    this.bowView.add(lower);

    // Grip
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.07), darkMat);
    grip.position.set(0, 0, 0.01);
    this.bowView.add(grip);

    // Tips
    const tipGeo = new THREE.BoxGeometry(0.035, 0.08, 0.035);
    const tipTop = new THREE.Mesh(tipGeo, darkMat);
    tipTop.position.set(-0.11, 0.44, 0);
    tipTop.rotation.z = -0.28;
    this.bowView.add(tipTop);
    const tipBot = new THREE.Mesh(tipGeo, darkMat);
    tipBot.position.set(-0.11, -0.44, 0);
    tipBot.rotation.z = 0.28;
    this.bowView.add(tipBot);

    // String
    const stringGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.12, 0.47, 0),
      new THREE.Vector3(-0.12, 0, 0),
      new THREE.Vector3(-0.12, -0.47, 0),
    ]);
    this.bowString = new THREE.Line(stringGeo, stringMat);
    this.bowView.add(this.bowString);

    // Arrow (visible when drawing / equipped)
    const arrow = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.02, 0.72),
      new THREE.MeshLambertMaterial({ color: 0x8a6a42, flatShading: true }),
    );
    arrow.position.set(-0.02, 0, -0.1);
    this.bowArrowView = arrow;
    this.bowView.add(arrow);

    // Arrow tip
    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.03, 0.08),
      new THREE.MeshLambertMaterial({ color: 0x9a9a9a, flatShading: true }),
    );
    tip.position.set(0, 0, -0.38);
    arrow.add(tip);

    // Bow hand (holds grip) - simple low-poly arm/hand
    const bowHand = new THREE.Group();
    const bowSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.28), sleeveMat);
    bowSleeve.position.set(0.02, -0.05, 0.2);
    bowHand.add(bowSleeve);
    const bowHandMesh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.1), skinMat);
    bowHandMesh.position.set(0.0, -0.02, 0.04);
    bowHand.add(bowHandMesh);
    this.bowView.add(bowHand);

    // Draw hand (pulls string) - moves with tension
    this.bowDrawHand = new THREE.Group();
    const drawSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.32), sleeveMat);
    drawSleeve.position.set(0, 0, 0.18);
    this.bowDrawHand.add(drawSleeve);
    const drawHandMesh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.1), skinMat);
    drawHandMesh.position.set(0, 0, 0.0);
    this.bowDrawHand.add(drawHandMesh);
    // Fingers hint
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.05), skinMat);
    fingers.position.set(0, -0.03, -0.04);
    this.bowDrawHand.add(fingers);
    this.bowDrawHand.position.set(-0.1, -0.02, 0.1);
    this.bowView.add(this.bowDrawHand);

    this.camera.add(this.bowView);
    this.bowView.visible = true;
  }

  private updateBowView(dt: number): void {
    if (!this.bowView) return;
    const isBow = this.weapons.def.id === 'bow';
    this.bowView.visible = isBow;

    if (!isBow) return;
    this.bowArrowHideTimer = Math.max(0, this.bowArrowHideTimer - dt);

    // Idle sway
    const t = performance.now() * 0.001;
    const moving = this.player.noiseRadius > 1.6;
    const sway = moving ? 0.008 : 0.003;
    const bob = moving ? 0.01 : 0.003;
    this.bowView.position.x = 0.22 + Math.sin(t * 1.8) * sway;
    this.bowView.position.y = -0.24 + Math.sin(t * 2.4) * bob;

    // Draw / nock animation
    const pull = this.bowTension; // 0..1
    const pullZ = pull * 0.26; // string/arrow pulled back toward camera
    const nockProgress =
      this.weapons.reload && this.weapons.reload.weapon === 'bow' ? this.weapons.reload.progress : 0;
    const nockEase = Math.sin(Math.PI * nockProgress);
    const nockOffset = 1 - nockProgress;
    const ammoId = this.weapons.loadedAmmo.bow ?? this.weapons.reload?.target ?? null;
    if (ammoId) {
      (this.bowArrowView.material as THREE.MeshLambertMaterial).color.setHex(AMMO_DEFS[ammoId].color);
    }

    this.bowArrowView.position.set(
      -0.06 - pull * 0.06 + nockOffset * 0.3,
      -nockEase * 0.2,
      -0.08 + pullZ + nockOffset * 0.08,
    );
    this.bowArrowView.visible = this.weapons.hasLoadedAmmo() && this.bowArrowHideTimer <= 0;

    // Draw hand follows the string (and reaches for the quiver while nocking)
    this.bowDrawHand.position.set(
      -0.1 - pull * 0.08 + nockOffset * 0.34,
      -0.02 - nockEase * 0.24,
      0.1 + pullZ + nockOffset * 0.14,
    );
    this.bowDrawHand.rotation.y = -0.1 - pull * 0.05;

    // String bends with pull
    const stringGeo = this.bowString.geometry as THREE.BufferGeometry;
    const pos = stringGeo.getAttribute('position') as THREE.BufferAttribute;
    // top point
    pos.setXYZ(0, -0.12, 0.47, 0);
    // middle point (pulled back with arrow/hand)
    pos.setXYZ(1, -0.12 - pull * 0.16, 0, pullZ + nockOffset * 0.05);
    // bottom point
    pos.setXYZ(2, -0.12, -0.47, 0);
    pos.needsUpdate = true;

    // Slight tilt when drawing/nocking (subtle)
    this.bowView.rotation.z = 0.02 + pull * 0.015 + nockEase * 0.06;
    this.bowView.rotation.x = 0.02 - pull * 0.01 - nockEase * 0.04;

    // Tremor visual (very light)
    if (this.bowTremor > 0) {
      this.bowView.position.x += (Math.random() - 0.5) * this.bowTremor * 0.003;
      this.bowView.position.y += (Math.random() - 0.5) * this.bowTremor * 0.003;
    }
  }

  private createRifleView(): void {
    this.rifleView = new THREE.Group();
    this.rifleView.name = 'rifleView';
    this.rifleView.position.set(0.24, -0.24, -0.78);
    this.rifleView.rotation.set(0.01, -0.08, -0.04);
    this.rifleView.scale.setScalar(0.95);

    const metal = new THREE.MeshLambertMaterial({ color: 0x34383a, flatShading: true });
    const wood = new THREE.MeshLambertMaterial({ color: 0x6d4a2e, flatShading: true });
    const skin = new THREE.MeshLambertMaterial({ color: 0xc9a07a, flatShading: true });
    const sleeve = new THREE.MeshLambertMaterial({ color: 0x5a5a4a, flatShading: true });

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.34), metal);
    receiver.position.set(0, 0, 0);
    this.rifleView.add(receiver);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.66, 8), metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.015, -0.46);
    this.rifleView.add(barrel);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.32), wood);
    stock.position.set(0, -0.01, 0.3);
    stock.rotation.x = -0.08;
    this.rifleView.add(stock);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.09), wood);
    grip.position.set(0, -0.12, 0.12);
    grip.rotation.x = -0.25;
    this.rifleView.add(grip);

    this.rifleMagazineView = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.09), metal);
    this.rifleMagazineView.position.set(0, -0.13, -0.02);
    this.rifleView.add(this.rifleMagazineView);

    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 8), metal);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.11, -0.08);
    this.rifleView.add(scope);

    // Hands
    const rearHand = new THREE.Group();
    const rearSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.28), sleeve);
    rearSleeve.position.set(0, -0.04, 0.18);
    rearHand.add(rearSleeve);
    const rearSkin = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.1), skin);
    rearSkin.position.set(0, -0.1, 0.03);
    rearHand.add(rearSkin);
    this.rifleView.add(rearHand);

    const frontHand = new THREE.Group();
    const frontSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.3), sleeve);
    frontSleeve.position.set(0, -0.02, 0.16);
    frontHand.add(frontSleeve);
    const frontSkin = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.1), skin);
    frontSkin.position.set(0, 0, -0.02);
    frontHand.add(frontSkin);
    frontHand.position.set(0, -0.12, -0.38);
    this.rifleView.add(frontHand);

    this.rifleFlashView = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.24, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 }),
    );
    this.rifleFlashView.rotation.x = -Math.PI / 2;
    this.rifleFlashView.position.set(0, 0.015, -0.86);
    this.rifleFlashView.visible = false;
    this.rifleView.add(this.rifleFlashView);

    this.camera.add(this.rifleView);
    this.rifleView.visible = false;
  }

  private updateRifleView(dt: number): void {
    if (!this.rifleView) return;
    const isRifle = this.weapons.def.id === 'rifle';
    this.rifleView.visible = isRifle;
    if (!isRifle) return;

    const t = performance.now() * 0.001;
    const moving = this.player.noiseRadius > 1.6;
    const sway = moving ? 0.007 : 0.0025;
    const bob = moving ? 0.01 : 0.003;
    this.rifleView.position.x = 0.24 + Math.sin(t * 1.7) * sway;
    this.rifleView.position.y = -0.24 + Math.sin(t * 2.3) * bob;
    this.rifleView.position.z = -0.78 + this.rifleRecoil * 0.09;
    this.rifleView.rotation.set(0.01 - this.rifleRecoil * 0.16, -0.08, -0.04);

    // Magazine drops/inserts during reload.
    const reloading = this.weapons.reload && this.weapons.reload.weapon === 'rifle';
    const reloadEase = reloading ? Math.sin(Math.PI * this.weapons.reloadProgress) : 0;
    this.rifleMagazineView.position.y = -0.13 - reloadEase * 0.3;
    this.rifleMagazineView.rotation.z = reloadEase * 0.5;
    this.rifleView.rotation.x += reloadEase * 0.5;
    this.rifleView.rotation.z -= reloadEase * 0.16;
    this.rifleView.position.y -= reloadEase * 0.16;

    this.rifleRecoil = Math.max(0, this.rifleRecoil - dt * 6);
    this.rifleFlashTimer = Math.max(0, this.rifleFlashTimer - dt);
    this.rifleFlashView.visible = this.rifleFlashTimer > 0;
  }

  // ---------- Shooting / Bow ----------

  private startBowDraw(): void {
    if (!this.input.state.pointerLocked) return;
    if (this.weapons.isReloading) return;
    if (!this.weapons.canUse()) {
      this.showPickupLog('Arma em péssimo estado. Limpe na mesa de armas do acampamento.');
      return;
    }
    if (!this.weapons.hasLoadedAmmo()) {
      const error = this.weapons.beginReload();
      this.showPickupLog(error ?? 'Nockando flecha. Solte e segure novamente para puxar.');
      return;
    }
    this.bowDrawing = true;
    this.bowTension = 0;
    this.bowHoldTime = 0;
    this.bowTremor = 0;
  }

  private updateBowDraw(dt: number): void {
    if (!this.bowDrawing || this.weapons.def.id !== 'bow') {
      this.bowTremor = Math.max(0, this.bowTremor - dt * 2);
      this.applyBowTremor(dt);
      return;
    }

    const drawTime = 1.0; // seconds to full draw
    this.bowTension = Math.min(1, this.bowTension + dt / drawTime);

    if (this.bowTension >= 1) {
      this.bowHoldTime += dt;
      // Fatigue after 2.8s at full draw
      if (this.bowHoldTime > 2.8) {
        this.bowTremor = Math.min(1, (this.bowHoldTime - 2.8) / 3.0);
      }
      // Auto-release if held too long
      if (this.bowHoldTime > 5.5) {
        this.releaseBow(true);
        return;
      }
    } else {
      this.bowHoldTime = 0;
      this.bowTremor = 0;
    }

    // Apply tremor to camera while aiming
    this.applyBowTremor(dt);
  }

  private applyBowTremor(dt: number): void {
    if (this.bowTremor <= 0) return;
    // Very light camera shake (only after holding too long at full draw)
    const t = performance.now() * 0.001;
    const amount = this.bowTremor * 0.0015;
    this.player.pitch.rotation.x += Math.sin(t * 7.5) * amount * dt;
    this.player.yaw.rotation.y += Math.cos(t * 6.2) * amount * dt;
  }

  private releaseBow(auto = false): void {
    if (!this.bowDrawing) return;
    const tension = this.bowTension;
    this.bowDrawing = false;
    this.bowTremor = 0;
    this.bowHoldTime = 0;
    this.bowTension = 0;

    if (!this.input.state.pointerLocked) return;
    if (!this.weapons.canUse()) {
      this.showPickupLog('Arma em péssimo estado. Limpe na mesa de armas do acampamento.');
      return;
    }

    if (tension < 0.2) {
      this.showPickupLog('Puxou pouco a corda: a flecha caiu sem força.');
      // still fire a weak arrow
    }

    if (auto) {
      this.showPickupLog('Seu braço cansou e o disparo saiu fraco.');
    }

    const ammo = this.weapons.consumeShot();
    if (!ammo) {
      this.showPickupLog('Sem flecha nockada. Pressione R para nockar.');
      return;
    }

    const def = this.weapons.def;
    this.weapons.applyShotWear();

    // Scale by tension and ammo type
    const power = THREE.MathUtils.lerp(0.25, 1.0, tension);
    const damage = Math.max(8, Math.round(def.damage * ammo.damageMul * power));
    const speed = def.projectileSpeed * ammo.speedMul * THREE.MathUtils.lerp(0.35, 1.0, tension);
    const gravity = def.gravity * THREE.MathUtils.lerp(1.25, 0.85, tension);
    this.emitShotNoise(def.noiseRadius * ammo.noiseMul);
    this.fireArrow(damage, speed, gravity, tension, ammo);
    this.bowArrowHideTimer = 0.35;
  }

  private cancelBowDraw(): void {
    this.bowDrawing = false;
    this.bowTension = 0;
    this.bowHoldTime = 0;
    this.bowTremor = 0;
  }

  private beginReload(): void {
    const error = this.weapons.beginReload();
    if (error) this.showPickupLog(error);
  }

  private emitShotNoise(radius: number): void {
    this.shotNoiseRadius = Math.max(this.shotNoiseRadius, radius);
    this.shotNoiseTimer = Math.max(this.shotNoiseTimer, 0.35);
  }

  private applyShotNoise(dt: number): void {
    if (this.shotNoiseTimer <= 0) return;
    this.shotNoiseTimer -= dt;
    this.player.noiseRadius = Math.max(this.player.noiseRadius, this.shotNoiseRadius);
    if (this.shotNoiseTimer <= 0) this.shotNoiseRadius = 0;
  }

  private getAimStatus(): string | undefined {
    if (this.bowDrawing && this.bowTension >= 1) return 'TENSÃO CHEIA';
    if (this.weapons.isReloading) return undefined;
    if (!this.weapons.hasLoadedAmmo()) return this.weapons.def.id === 'bow' ? 'SEM FLECHA' : 'VAZIO';
    return undefined;
  }

  private tryShootRifle(): void {
    if (!this.input.state.pointerLocked) return;
    if (this.weapons.isReloading) return;
    if (!this.weapons.canUse()) {
      this.showPickupLog('Arma em péssimo estado. Limpe na mesa de armas do acampamento.');
      return;
    }
    const ammo = this.weapons.consumeShot();
    if (!ammo) {
      const error = this.weapons.beginReload();
      this.showPickupLog(error ?? 'Rifle vazio. Recarregando...');
      return;
    }

    const def = this.weapons.def;
    this.weapons.applyShotWear();
    this.rifleRecoil = 1;
    this.rifleFlashTimer = 0.07;
    this.emitShotNoise(def.noiseRadius * ammo.noiseMul);
    this.fireHitscan(def.damage * ammo.damageMul, ammo);
  }

  private fireHitscan(damage: number, ammo: AmmoDef): void {
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);

    const ray = new THREE.Raycaster(origin, dir, 0.1, 220);
    // collect animal meshes
    const targets: THREE.Object3D[] = [];
    for (const a of this.animals) {
      if (!a.isDead) targets.push(a.group);
    }
    const hits = ray.intersectObjects(targets, true);
    if (hits.length > 0) {
      const hit = hits[0];
      const animal = this.findAnimalByObject(hit.object);
      if (animal && !animal.isDead) {
        const zone = this.getAnimalHitZone(hit.object);
        const finalDamage = this.computeAnimalDamage(damage, zone, 1);
        this.registerAnimalHit(animal, zone, ammo.peltPenalty);
        animal.takeDamage(finalDamage, this.player.position.clone());
        const zoneLabel = this.getZoneLabel(zone);
        if (animal.isDead) {
          this.spawnOdorSource(animal.position.clone(), 'blood', 18, 90);
          this.showPickupLog(`Abateu: ${animal.def.name} (tiro no(a) ${zoneLabel}).`);
        } else {
          this.spawnOdorSource(animal.position.clone(), 'blood', 10, 25);
          this.showPickupLog(`Acertou ${animal.def.name} no(a) ${zoneLabel} (-${finalDamage} HP, ${animal.health} restante).`);
        }
      }
    } else {
      // small miss feedback is optional
    }
  }

  private fireArrow(
    damage: number,
    speed: number,
    gravity: number,
    drawPower: number,
    ammo: AmmoDef,
  ): void {
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    origin.addScaledVector(dir, 0.6);

    const geo = new THREE.BoxGeometry(0.03, 0.03, 0.6);
    const mat = new THREE.MeshLambertMaterial({ color: ammo.color, flatShading: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);

    const velocity = dir.clone().multiplyScalar(speed);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      velocity,
      gravity,
      life: 6,
      damage,
      drawPower,
      peltPenalty: ammo.peltPenalty,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.velocity.y -= p.gravity * dt * 0.55; // tuned gravity for bow feel
      const delta = p.velocity.clone().multiplyScalar(dt);
      const nextPos = p.mesh.position.clone().add(delta);

      // Orient arrow
      const dir = delta.clone().normalize();
      if (dir.lengthSq() > 0.0001) {
        const look = p.mesh.position.clone().add(dir);
        p.mesh.lookAt(look);
      }

      // Collision with ground
      const groundY = this.getTerrainHeight(nextPos.x, nextPos.z);
      if (nextPos.y <= groundY + 0.05) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      // Collision with animals (raycast along projectile step for accurate hitboxes)
      let hitAnimal: Animal | null = null;
      let hitZone: 'head' | 'neck' | 'body' | 'limb' = 'body';
      const moveDir = delta.clone();
      const moveLen = moveDir.length();
      if (moveLen > 0.00001) {
        moveDir.multiplyScalar(1 / moveLen);
        const ray = new THREE.Raycaster(p.mesh.position.clone(), moveDir, 0, moveLen + 0.15);
        const targets: THREE.Object3D[] = [];
        for (const a of this.animals) {
          if (!a.isDead) targets.push(a.group);
        }
        const hits = ray.intersectObjects(targets, true);
        if (hits.length > 0) {
          const hit = hits[0];
          const animal = this.findAnimalByObject(hit.object);
          if (animal && !animal.isDead) {
            hitAnimal = animal;
            hitZone = this.getAnimalHitZone(hit.object);
          }
        }
      }

      // Fallback proximity check (helps if mesh bounds are thin/small)
      if (!hitAnimal) {
        for (const a of this.animals) {
          if (a.isDead) continue;
          const center = a.position.clone();
          center.y += 0.55 * a.def.scale;
          const d = center.distanceTo(nextPos);
          if (d < 0.75 * a.def.scale + 0.15) {
            hitAnimal = a;
            // Approximate zone by hit height if we only got proximity hit
            const localY = nextPos.y - a.position.y;
            const h = Math.max(0.3, a.def.scale * 1.6);
            const rel = localY / h;
            if (rel > 0.78) hitZone = 'head';
            else if (rel > 0.62) hitZone = 'neck';
            else if (rel > 0.25) hitZone = 'body';
            else hitZone = 'limb';
            break;
          }
        }
      }

      if (hitAnimal) {
        const finalDamage = this.computeAnimalDamage(p.damage, hitZone, p.drawPower);
        this.registerAnimalHit(hitAnimal, hitZone, p.peltPenalty);
        hitAnimal.takeDamage(finalDamage, this.player.position.clone());
        const zoneLabel = this.getZoneLabel(hitZone);
        if (hitAnimal.isDead) {
          this.spawnOdorSource(hitAnimal.position.clone(), 'blood', 18, 90);
          this.showPickupLog(`Abateu: ${hitAnimal.def.name} (flecha no(a) ${zoneLabel}).`);
        } else {
          this.spawnOdorSource(hitAnimal.position.clone(), 'blood', 10, 25);
          this.showPickupLog(`Flecha acertou ${hitAnimal.def.name} no(a) ${zoneLabel} (-${finalDamage} HP, ${hitAnimal.health} restante).`);
        }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      p.mesh.position.copy(nextPos);

      if (p.life <= 0 || p.mesh.position.length() > 400) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private findAnimalByObject(obj: THREE.Object3D): Animal | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      const id = cur.userData['animalId'];
      if (typeof id === 'number') {
        return this.animals.find((a) => a.id === id) ?? null;
      }
      cur = cur.parent;
    }
    return null;
  }

  private getAnimalHitZone(obj: THREE.Object3D): 'head' | 'neck' | 'body' | 'limb' {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.name === 'head') return 'head';
      if (cur.name === 'neck') return 'neck';
      if (cur.name === 'body') return 'body';
      cur = cur.parent;
    }
    return 'limb';
  }

  private getZoneLabel(zone: 'head' | 'neck' | 'body' | 'limb'): string {
    switch (zone) {
      case 'head': return 'cabeça';
      case 'neck': return 'pescoço';
      case 'body': return 'corpo';
      default: return 'membro';
    }
  }

  /** Track hide damage from ammo, wrong zone and extra hits for the skinning minigame. */
  private registerAnimalHit(
    animal: Animal,
    zone: 'head' | 'neck' | 'body' | 'limb',
    ammoPeltPenalty: number,
  ): void {
    const vital = zone === 'head' || zone === 'neck';
    const zonePenalty = vital ? 0 : 1;
    const repeatPenalty = animal.hitCount > 0 ? 1 : 0;
    animal.peltPenalty = Math.max(animal.peltPenalty, ammoPeltPenalty + zonePenalty + repeatPenalty);
    animal.hitCount += 1;
  }

  private computeAnimalDamage(baseDamage: number, zone: 'head' | 'neck' | 'body' | 'limb', drawPower = 1): number {
    let mult = 1;
    if (zone === 'head') mult = 3.2;
    else if (zone === 'neck') mult = 2.6;
    else if (zone === 'body') mult = 1.15;
    else mult = 0.65;

    // Fully/strongly drawn bow shots to head/neck are lethal.
    const chargedHeadNeckKill = drawPower >= 0.85 && (zone === 'head' || zone === 'neck');
    const dmg = Math.round(baseDamage * mult);
    if (chargedHeadNeckKill) return Math.max(dmg, 999);
    return Math.max(1, dmg);
  }

  // ---------- Animals / harvest ----------

  private spawnAnimals(): void {
    const plan: Array<{ species: AnimalSpecies; count: number }> = [
      { species: 'rabbit', count: 10 },
      { species: 'hare', count: 8 },
      { species: 'deer', count: 7 },
      { species: 'moose', count: 3 },
    ];

    for (const entry of plan) {
      let placed = 0;
      let attempts = 0;
      while (placed < entry.count && attempts < entry.count * 30) {
        attempts++;
        const x = (Math.random() - 0.5) * (this.terrainSize - 40);
        const z = (Math.random() - 0.5) * (this.terrainSize - 40);
        // keep away from camp/spawn
        const dCamp = Math.hypot(x - (-6), z - 4);
        if (dCamp < 28) continue;
        const y = this.getTerrainHeight(x, z);
        const pos = new THREE.Vector3(x, y, z);
        const animal = new Animal(entry.species, pos, (gx, gz) => this.getTerrainHeight(gx, gz), this.terrainSize / 2 - 6);
        this.animals.push(animal);
        this.scene.add(animal.group);
        placed++;
      }
    }
  }

  private spawnOdorSource(pos: THREE.Vector3, type: 'blood' | 'bait', radius: number, duration: number): void {
    this.odorSources.push({ pos: pos.clone(), radius, timeLeft: duration, type });
  }

  private dropBait(): void {
    if (!this.input.state.pointerLocked) return;
    if (!this.inventory.has('entrails', 1)) {
      this.showPickupLog('Sem entranhas para usar como isca. Processe um animal primeiro.');
      return;
    }

    this.inventory.remove('entrails', 1);
    const pos = this.player.position.clone();
    pos.y = this.getTerrainHeight(pos.x, pos.z) + 0.08;

    const group = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: 0x8a3f3f, flatShading: true });
    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), mat);
    blob.scale.set(1.3, 0.5, 1);
    group.add(blob);
    const dark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), new THREE.MeshLambertMaterial({ color: 0x3a1a1a }));
    dark.position.set(0.1, 0.06, 0.02);
    group.add(dark);
    group.position.copy(pos);
    this.scene.add(group);

    this.baitPickups.push({ mesh: group, pos: pos.clone(), timeLeft: 120 });
    this.spawnOdorSource(pos, 'bait', 28, 120);
    this.showPickupLog('Isca de entranhas colocada no chão. Animais podem investigar.');
  }

  private consumeBaitAt(index: number): void {
    const bait = this.baitPickups[index];
    if (!bait) return;
    this.scene.remove(bait.mesh);
    this.baitPickups.splice(index, 1);
    // remove matching odor source
    const src = this.odorSources.find((o) => o.type === 'bait' && o.pos.distanceTo(bait.pos) < 0.6);
    if (src) this.odorSources.splice(this.odorSources.indexOf(src), 1);
  }

  private updateOdorSources(dt: number): void {
    for (let i = this.odorSources.length - 1; i >= 0; i--) {
      this.odorSources[i].timeLeft -= dt;
      if (this.odorSources[i].timeLeft <= 0) this.odorSources.splice(i, 1);
    }
    for (let i = this.baitPickups.length - 1; i >= 0; i--) {
      const bait = this.baitPickups[i];
      bait.timeLeft -= dt;
      bait.mesh.rotation.y += dt * 0.25;
      if (bait.timeLeft <= 0) this.consumeBaitAt(i);
    }
  }

  private updateAnimals(dt: number): void {
    const moving = this.input.state.forward || this.input.state.backward || this.input.state.left || this.input.state.right;
    const crouched = this.input.state.crouch;
    const running = moving && this.input.state.run && !crouched;
    const playerVelocity = !moving ? 0 : (running ? 5 : (crouched ? 1.2 : 2.2));

    for (const a of this.animals) {
      a.update(dt, {
        playerPos: this.player.position,
        playerVelocity,
        playerCrouched: crouched,
        windDir: this.wind.getDirectionXZ(),
        windStrength: this.wind.strength,
        canSmellPlayer: (animalPos: THREE.Vector3) => {
          const res = this.wind.canSmellPlayer(this.player.position, animalPos, {
            baseRange: 42,
            halfAngleDeg: 28,
          });
          // Crouching/prone-like slow movement reduces scent footprint slightly
          const stealthMul = crouched ? 0.75 : (running ? 1.25 : 1.0);
          return { detected: res.detected && (stealthMul > 0), distance: res.distance / stealthMul };
        },
        canHearPlayer: (animalPos: THREE.Vector3) => {
          if (this.player.noiseRadius <= 0) return { detected: false, distance: Infinity };
          const dist = this.player.position.distanceTo(animalPos);
          return { detected: dist <= this.player.noiseRadius, distance: dist };
        },
        canSeePlayer: (animalPos: THREE.Vector3) => {
          // Simple sight cone: animal looks along +Z in local space; wide FOV, limited range.
          const toPlayer = this.player.position.clone().sub(animalPos);
          toPlayer.y = 0;
          const dist = toPlayer.length();
          const maxRange = 22 + this.wind.strength * -4; // strong wind slightly reduces sight
          if (dist > maxRange || dist < 0.001) return false;
          toPlayer.normalize();
          const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(a.group.quaternion);
          forward.y = 0;
          forward.normalize();
          const dot = THREE.MathUtils.clamp(forward.dot(toPlayer), -1, 1);
          const halfFov = THREE.MathUtils.degToRad(70);
          if (dot < Math.cos(halfFov)) return false;
          // Crouching in tall grass/bushes is harder to spot (prototype: simple reduction)
          if (crouched && dist > 8) return false;
          return true;
        },
        canSmellBait: (animalPos: THREE.Vector3, baitPos: THREE.Vector3) => {
          return this.wind.canSmellSource(baitPos, animalPos, 28);
        },
        nearbyBaits: this.baitPickups.map((b, index) => ({ pos: b.pos, index })),
        nearbyBlood: this.odorSources
          .filter((o) => o.type === 'blood' && o.timeLeft > 0)
          .map((o) => ({ pos: o.pos })),
        onBaitEaten: (index: number) => this.consumeBaitAt(index),
      });
    }
  }

  private getNearbyDeadAnimal(): Animal | null {
    const p = this.player.position;
    let best: Animal | null = null;
    let bestDist = Infinity;
    for (const a of this.animals) {
      if (!a.isDead || a.harvested) continue;
      const d = p.distanceTo(a.position);
      if (d < 2.0 && d < bestDist) {
        best = a;
        bestDist = d;
      }
    }
    return best;
  }

  private pickUpDeadAnimal(animal: Animal): void {
    if (animal.harvested || !animal.isDead) return;
    const isSmall = animal.def.species === 'rabbit' || animal.def.species === 'hare';

    if (isSmall && !this.shoulderedAnimal) {
      if (this.beltAnimals.length >= 3) {
        this.showPickupLog('Cinto cheio (3 animais pequenos). Solte um com G ou processe no acampamento.');
        return;
      }
      animal.harvested = true;
      this.beltAnimals.push(animal);
      this.scene.remove(animal.group);
      this.createCarryVisual(animal, this.beltAnimals.length - 1);
      this.updateCarryStats();
      this.showPickupLog(`${animal.def.name} pendurado no cinto (${this.beltAnimals.length}/3). [G] soltar.`);
      return;
    }

    if (this.shoulderedAnimal || this.beltAnimals.length > 0) {
      this.showPickupLog('Braços ocupados. Solte o animal atual com G antes de pegar outro.');
      return;
    }

    animal.harvested = true;
    this.shoulderedAnimal = animal;
    this.scene.remove(animal.group);
    this.createCarryVisual(animal, 0);
    this.updateCarryStats();
    this.showPickupLog(`Carregando ${animal.def.name.toLowerCase()} nos ombros. Movimento lento; [G] soltar.`);
  }

  private createCarryVisual(animal: Animal, slot: number): void {
    const group = new THREE.Group();
    const scale = animal.def.scale;
    const large = animal.def.species === 'deer' || animal.def.species === 'moose';
    const mat = new THREE.MeshLambertMaterial({ color: animal.def.bodyColor, flatShading: true });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62 * scale, 0.42 * scale, 1.0 * scale), mat);
    group.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.24 * scale, 0.32 * scale), mat);
    head.position.set(0, 0.12 * scale, 0.62 * scale);
    group.add(head);

    if (large) {
      group.scale.setScalar(0.55);
      group.position.set(0.0, -0.42, -0.75);
      group.rotation.set(0.15, 0.1, 0.2);
    } else {
      group.scale.setScalar(0.42);
      group.position.set(-0.36 + (slot % 3) * 0.12, -0.55 - Math.floor(slot / 3) * 0.22, -0.55);
      group.rotation.set(0.2, 0.3 + slot * 0.2, 0.1);
    }
    this.player.pitch.add(group);
    this.carryVisuals.push(group);
  }

  private updateCarryStats(): void {
    if (this.shoulderedAnimal) {
      this.player.carrySpeedMultiplier = this.shoulderedAnimal.def.species === 'moose' ? 0.55 : 0.65;
      this.player.carryBlocksRun = true;
      return;
    }
    if (this.beltAnimals.length > 0) {
      this.player.carrySpeedMultiplier = Math.max(0.82, 1 - this.beltAnimals.length * 0.05);
      this.player.carryBlocksRun = false;
      return;
    }
    if (this.cart.attached) {
      const load = this.cart.items.length;
      this.player.carrySpeedMultiplier = Math.max(0.58, 0.85 - load * 0.04);
      this.player.carryBlocksRun = load > 2;
      return;
    }
    this.player.carrySpeedMultiplier = 1;
    this.player.carryBlocksRun = false;
  }

  private dropCarriedAnimal(): void {
    let animal: Animal | null = null;
    if (this.shoulderedAnimal) {
      animal = this.shoulderedAnimal;
      this.shoulderedAnimal = null;
    } else if (this.beltAnimals.length > 0) {
      animal = this.beltAnimals.pop() ?? null;
    }
    if (!animal) {
      this.showPickupLog('Você não está carregando nada.');
      return;
    }

    // remove one visual
    const visual = this.carryVisuals.pop();
    if (visual) this.player.pitch.remove(visual);

    const pos = this.player.position.clone().addScaledVector(this.player.forward, 1.6);
    pos.y = this.getTerrainHeight(pos.x, pos.z);
    animal.group.position.copy(pos);
    animal.harvested = false;
    this.scene.add(animal.group);
    this.updateCarryStats();
    this.showPickupLog(`${animal.def.name} solto no chão. [E] pegar novamente.`);
  }

  private takeCarriedCarcassForProcessing(): Animal | null {
    if (this.shoulderedAnimal) {
      const animal = this.shoulderedAnimal;
      this.shoulderedAnimal = null;
      const visual = this.carryVisuals.pop();
      if (visual) this.player.pitch.remove(visual);
      this.updateCarryStats();
      return animal;
    }
    if (this.beltAnimals.length > 0) {
      const animal = this.beltAnimals.pop() ?? null;
      const visual = this.carryVisuals.pop();
      if (visual) this.player.pitch.remove(visual);
      this.updateCarryStats();
      return animal;
    }
    return null;
  }

  private harvestAnimal(animal: Animal): void {
    if (animal.harvested) return;
    animal.harvested = true;
    // Give carcass item (player processes at skinning table)
    const carcassId = (
      {
        rabbit: 'carcass_rabbit',
        hare: 'carcass_hare',
        deer: 'carcass_deer',
        moose: 'carcass_moose',
      } as const
    )[animal.def.species];
    this.inventory.add(carcassId, 1);

    this.showPickupLog(`Coletou carcaça de ${animal.def.name.toLowerCase()}. Leve à mesa de processamento.`);

    // Remove body from world (simple prototype)
    this.scene.remove(animal.group);
  }

  // ---------- Plants / bushes ----------

  private createBushes(count: number): void {
    const bushGeo = new THREE.IcosahedronGeometry(0.6, 0);
    const bushMat = new THREE.MeshLambertMaterial({ color: 0x3f6a35, flatShading: true });
    const mesh = new THREE.InstancedMesh(bushGeo, bushMat, count);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 8) {
      attempts++;
      const x = (Math.random() - 0.5) * (this.terrainSize - 10);
      const z = (Math.random() - 0.5) * (this.terrainSize - 10);
      const dCamp = Math.hypot(x - (-6), z - 4);
      if (dCamp < 8) continue;
      const y = this.getTerrainHeight(x, z);
      const s = 0.45 + Math.random() * 0.8;
      dummy.position.set(x, y + s * 0.35, z);
      dummy.rotation.set(Math.random() * 0.4, Math.random() * Math.PI * 2, Math.random() * 0.4);
      dummy.scale.set(s * (1 + Math.random() * 0.4), s * (0.6 + Math.random() * 0.3), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      const g = 0.75 + Math.random() * 0.4;
      color.setRGB(0.25 * g, 0.5 * g, 0.2 * g);
      mesh.setColorAt(placed, color);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
  }

  private createFirewoodPickups(count: number): void {
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f, flatShading: true });
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * (this.terrainSize - 20);
      const z = (Math.random() - 0.5) * (this.terrainSize - 20);
      if (Math.hypot(x + 4.5, z - 4.2) < 10) continue;
      const y = this.getTerrainHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const pieces = 1 + Math.floor(Math.random() * 2);
      for (let j = 0; j < pieces; j++) {
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.55, 5), woodMat);
        stick.rotation.z = Math.PI / 2;
        stick.rotation.y = Math.random() * Math.PI;
        stick.position.set((Math.random() - 0.5) * 0.15, 0.04 + j * 0.04, (Math.random() - 0.5) * 0.15);
        g.add(stick);
      }
      this.scene.add(g);
      this.firewoodPickups.push({ mesh: g, position: g.position.clone(), collected: false });
    }
  }

  private createLandmarks(): void {
    // Dirt trail from camp into forest
    this.createDirtTrail();

    // Mossy big rock
    this.createMossyRock(18, 30, 1.8);
    this.createMossyRock(-28, 55, 1.3);
    this.createMossyRock(45, -20, 1.5);

    // Dead trees
    this.createDeadTree(12, 26, 1.1);
    this.createDeadTree(-35, 18, 1.4);
    this.createDeadTree(52, 48, 1.0);
    this.createDeadTree(-20, -35, 1.2);

    // Small puddles
    this.createPuddle(10, 18, 1.6);
    this.createPuddle(-30, -10, 1.2);
  }

  private createDirtTrail(): void {
    const points: Array<[number, number]> = [
      [-4, 8], [-2, 14], [2, 22], [8, 32], [14, 44], [20, 58], [28, 72]
    ];
    const dirtMat = new THREE.MeshLambertMaterial({ color: 0x6a5a42, flatShading: true });
    for (let i = 0; i < points.length - 1; i++) {
      const [x1, z1] = points[i];
      const [x2, z2] = points[i + 1];
      const midX = (x1 + x2) / 2;
      const midZ = (z1 + z2) / 2;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dx, dz);
      const geo = new THREE.PlaneGeometry(1.8, len + 0.4);
      const mesh = new THREE.Mesh(geo, dirtMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -angle;
      const y = this.getTerrainHeight(midX, midZ) + 0.03;
      mesh.position.set(midX, y, midZ);
      this.scene.add(mesh);
    }
  }

  private createMossyRock(x: number, z: number, scale: number): void {
    const y = this.getTerrainHeight(x, z);
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x7f7f78, flatShading: true });
    const mossMat = new THREE.MeshLambertMaterial({ color: 0x5f7a4a, flatShading: true });
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0 * scale, 0), rockMat);
    rock.position.set(x, y + 0.55 * scale, z);
    rock.scale.set(1.2, 0.8, 1.0);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    this.scene.add(rock);

    const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 * scale, 0), mossMat);
    moss.position.set(x + 0.2 * scale, y + 0.9 * scale, z - 0.1 * scale);
    moss.scale.set(1.1, 0.35, 1.0);
    this.scene.add(moss);
  }

  private createDeadTree(x: number, z: number, scale: number): void {
    const y = this.getTerrainHeight(x, z);
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x5a4635, flatShading: true });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * scale, 0.28 * scale, 3.2 * scale, 6), woodMat);
    trunk.position.set(x, y + 1.6 * scale, z);
    trunk.rotation.z = 0.25;
    trunk.rotation.x = 0.08;
    this.scene.add(trunk);

    for (let i = 0; i < 3; i++) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * scale, 0.07 * scale, 1.1 * scale, 5), woodMat);
      branch.position.set(x + (i - 1) * 0.25, y + (1.8 + i * 0.45) * scale, z);
      branch.rotation.z = 0.8 + i * 0.3;
      branch.rotation.y = i * 0.8;
      this.scene.add(branch);
    }
  }

  private createPuddle(x: number, z: number, scale: number): void {
    const y = this.getTerrainHeight(x, z) + 0.02;
    const mat = new THREE.MeshLambertMaterial({ color: 0x5f7f96, flatShading: true, transparent: true, opacity: 0.85 });
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.8 * scale, 8), mat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(x, y, z);
    this.scene.add(puddle);
  }

  private createCollectiblePlants(count: number): void {
    const defs: Array<{ itemId: CollectiblePlant['itemId']; name: string; color: number; leafColor: number }> = [
      { itemId: 'herb_fibra', name: 'Fibra vegetal', color: 0x7fa05a, leafColor: 0x6d8f4a },
      { itemId: 'herb_raiz', name: 'Raiz amarga', color: 0x9a6a3a, leafColor: 0x587a3f },
      { itemId: 'herb_cogumelo', name: 'Cogumelo silvestre', color: 0xc9a07a, leafColor: 0x8b4a3a },
    ];

    for (let i = 0; i < count; i++) {
      const def = defs[Math.floor(Math.random() * defs.length)];
      const x = (Math.random() - 0.5) * (this.terrainSize - 20);
      const z = (Math.random() - 0.5) * (this.terrainSize - 20);
      const dCamp = Math.hypot(x - (-6), z - 4);
      if (dCamp < 10) continue;
      const y = this.getTerrainHeight(x, z);

      const g = new THREE.Group();
      g.position.set(x, y, z);

      if (def.itemId === 'herb_cogumelo') {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 5), new THREE.MeshLambertMaterial({ color: 0xd8ccb0, flatShading: true }));
        stem.position.y = 0.06;
        g.add(stem);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.08, 6), new THREE.MeshLambertMaterial({ color: def.leafColor, flatShading: true }));
        cap.position.y = 0.14;
        g.add(cap);
      } else {
        // leafy plant
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.22, 5), new THREE.MeshLambertMaterial({ color: 0x6a5a3a, flatShading: true }));
        stem.position.y = 0.11;
        g.add(stem);
        for (let j = 0; j < 4; j++) {
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.06), new THREE.MeshLambertMaterial({ color: j % 2 === 0 ? def.color : def.leafColor, flatShading: true }));
          leaf.position.y = 0.16 + j * 0.04;
          leaf.rotation.y = (j / 4) * Math.PI * 2;
          leaf.rotation.z = 0.35;
          g.add(leaf);
        }
      }

      this.scene.add(g);
      this.plants.push({
        id: this.nextPlantId++,
        mesh: g,
        itemId: def.itemId,
        name: def.name,
        collected: false,
        position: g.position.clone(),
      });
    }
  }

  private getNearbyPlant(): CollectiblePlant | null {
    const p = this.player.position;
    let best: CollectiblePlant | null = null;
    let bestDist = Infinity;
    for (const plant of this.plants) {
      if (plant.collected) continue;
      const d = p.distanceTo(plant.position);
      if (d < 1.8 && d < bestDist) {
        best = plant;
        bestDist = d;
      }
    }
    return best;
  }

  private collectPlant(plant: CollectiblePlant): void {
    plant.collected = true;
    this.inventory.add(plant.itemId, 1);
    this.scene.remove(plant.mesh);
    this.showPickupLog(`Coletou: ${plant.name}.`);
  }

  // ---------- Terrain ----------

  private createTerrain(): void {
    const geo = new THREE.PlaneGeometry(
      this.terrainSize,
      this.terrainSize,
      this.terrainSegments,
      this.terrainSegments,
    );
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = this.sampleHeight(x, z);
      pos.setY(i, h);

      const t = THREE.MathUtils.clamp((h + 2) / (this.terrainMaxHeight + 2), 0, 1);
      if (t < 0.35) {
        color.setRGB(0.23, 0.32, 0.18);
      } else if (t < 0.7) {
        color.setRGB(0.28, 0.38, 0.2);
      } else {
        color.setRGB(0.42, 0.4, 0.34);
      }
      const variation = (this.noise.noise2D(x * 0.2, z * 0.2) + 1) * 0.04;
      color.r = THREE.MathUtils.clamp(color.r + variation, 0, 1);
      color.g = THREE.MathUtils.clamp(color.g + variation, 0, 1);
      color.b = THREE.MathUtils.clamp(color.b + variation * 0.5, 0, 1);

      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const groundTexture = this.createGroundTexture();
    groundTexture.repeat.set(28, 28);

    const mat = new THREE.MeshLambertMaterial({
      map: groundTexture,
      vertexColors: true,
      flatShading: false,
    });

    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = false;
    this.scene.add(this.terrain);
  }

  private sampleHeight(x: number, z: number): number {
    const base = this.noise.fbm(x * 0.012, z * 0.012, 4, 2.1, 0.55);
    const hills = this.noise.fbm(x * 0.03 + 100, z * 0.03 + 100, 3, 2.0, 0.5);
    const detail = this.noise.noise2D(x * 0.08, z * 0.08) * 0.15;

    let h = base * 6.5 + hills * 3.5 + detail;

    // Flatten a small starting clearing around camp/spawn
    const dist = Math.sqrt((x + 2) * (x + 2) + (z - 4) * (z - 4));
    const clearing = THREE.MathUtils.smoothstep(dist, 6, 24);
    h = THREE.MathUtils.lerp(0.6, h, clearing);

    return h;
  }

  getTerrainHeight(x: number, z: number): number {
    const half = this.terrainSize / 2 - 1;
    const cx = THREE.MathUtils.clamp(x, -half, half);
    const cz = THREE.MathUtils.clamp(z, -half, half);
    return this.sampleHeight(cx, cz);
  }

  private confinePlayerToWorld(): void {
    const half = this.terrainSize / 2 - 4;
    this.player.position.x = THREE.MathUtils.clamp(this.player.position.x, -half, half);
    this.player.position.z = THREE.MathUtils.clamp(this.player.position.z, -half, half);
  }

  // ---------- Props (trees / rocks) ----------

  private createTrees(count: number): void {
    // We'll build 3 tree archetypes and place them as individual groups merged into instancing per-part.
    // To keep code simple and still improve visuals, we create 3 instanced sets: pine, broadleaf, tall pine.
    this.createPineTrees(Math.floor(count * 0.45));
    this.createBroadleafTrees(Math.floor(count * 0.35));
    this.createTallPines(Math.floor(count * 0.2));
  }


  private createPineTrees(count: number): void {
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.24, 2.0, 6);
    trunkGeo.translate(0, 1.0, 0);
    const f1 = new THREE.ConeGeometry(1.15, 1.8, 7);
    f1.translate(0, 2.0, 0);
    const f2 = new THREE.ConeGeometry(0.9, 1.5, 7);
    f2.translate(0, 2.8, 0);
    const f3 = new THREE.ConeGeometry(0.6, 1.1, 7);
    f3.translate(0, 3.5, 0);

    const trunkTex = this.createBarkTexture();
    const foliageTex = this.createFoliageTexture();
    const trunkMat = new THREE.MeshLambertMaterial({ map: trunkTex, flatShading: true });
    const foliageMat = new THREE.MeshLambertMaterial({ map: foliageTex, flatShading: true });

    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const m1 = new THREE.InstancedMesh(f1, foliageMat, count);
    const m2 = new THREE.InstancedMesh(f2, foliageMat, count);
    const m3 = new THREE.InstancedMesh(f3, foliageMat, count);

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 8) {
      attempts++;
      const x = (Math.random() - 0.5) * (this.terrainSize - 10);
      const z = (Math.random() - 0.5) * (this.terrainSize - 10);
      if (Math.hypot(x + 2, z - 4) < 12) continue;
      const y = this.getTerrainHeight(x, z);
      if (y > 7.8) continue;
      const s = 0.7 + Math.random() * 0.9;
      dummy.position.set(x, y, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.06, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.06);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunk.setMatrixAt(placed, dummy.matrix);
      m1.setMatrixAt(placed, dummy.matrix);
      m2.setMatrixAt(placed, dummy.matrix);
      m3.setMatrixAt(placed, dummy.matrix);
      const g = 0.72 + Math.random() * 0.35;
      color.setRGB(0.55 * g, 0.78 * g, 0.48 * g);
      m1.setColorAt(placed, color); m2.setColorAt(placed, color); m3.setColorAt(placed, color);
      color.setRGB(0.82 + Math.random() * 0.15, 0.72 + Math.random() * 0.1, 0.6);
      trunk.setColorAt(placed, color);
      placed++;
    }
    for (const m of [trunk, m1, m2, m3]) {
      m.count = placed;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.scene.add(m);
    }
  }

  private createBroadleafTrees(count: number): void {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 2.4, 6);
    trunkGeo.translate(0, 1.2, 0);
    const canopyGeo = new THREE.IcosahedronGeometry(1.25, 0);
    canopyGeo.translate(0, 3.1, 0);
    const canopyLowGeo = new THREE.DodecahedronGeometry(1.0, 0);
    canopyLowGeo.translate(0, 2.35, 0);

    const trunkMat = new THREE.MeshLambertMaterial({ map: this.createBarkTexture(), flatShading: true });
    const foliageMat = new THREE.MeshLambertMaterial({ map: this.createFoliageTexture(), flatShading: true });

    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const c1 = new THREE.InstancedMesh(canopyGeo, foliageMat, count);
    const c2 = new THREE.InstancedMesh(canopyLowGeo, foliageMat, count);

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0; let attempts = 0;
    while (placed < count && attempts < count * 8) {
      attempts++;
      const x = (Math.random() - 0.5) * (this.terrainSize - 10);
      const z = (Math.random() - 0.5) * (this.terrainSize - 10);
      if (Math.hypot(x + 2, z - 4) < 12) continue;
      const y = this.getTerrainHeight(x, z);
      if (y > 7.2) continue;
      const s = 0.75 + Math.random() * 1.1;
      dummy.position.set(x, y, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.08, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.08);
      dummy.scale.set(s * (0.9 + Math.random() * 0.2), s, s * (0.9 + Math.random() * 0.2));
      dummy.updateMatrix();
      trunk.setMatrixAt(placed, dummy.matrix);
      c1.setMatrixAt(placed, dummy.matrix);
      c2.setMatrixAt(placed, dummy.matrix);
      const g = 0.7 + Math.random() * 0.4;
      color.setRGB(0.42 * g, 0.7 * g, 0.32 * g);
      c1.setColorAt(placed, color);
      color.setRGB(0.35 * g, 0.62 * g, 0.28 * g);
      c2.setColorAt(placed, color);
      color.setRGB(0.75 + Math.random() * 0.15, 0.62 + Math.random() * 0.1, 0.5);
      trunk.setColorAt(placed, color);
      placed++;
    }
    for (const m of [trunk, c2, c1]) {
      m.count = placed;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.scene.add(m);
    }
  }

  private createTallPines(count: number): void {
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.32, 3.2, 6);
    trunkGeo.translate(0, 1.6, 0);
    const f1 = new THREE.ConeGeometry(1.4, 2.0, 7); f1.translate(0, 2.8, 0);
    const f2 = new THREE.ConeGeometry(1.1, 1.8, 7); f2.translate(0, 3.8, 0);
    const f3 = new THREE.ConeGeometry(0.75, 1.4, 7); f3.translate(0, 4.7, 0);
    const f4 = new THREE.ConeGeometry(0.45, 1.0, 7); f4.translate(0, 5.4, 0);

    const trunkMat = new THREE.MeshLambertMaterial({ map: this.createBarkTexture(), flatShading: true });
    const foliageMat = new THREE.MeshLambertMaterial({ map: this.createFoliageTexture(), flatShading: true });
    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const m1 = new THREE.InstancedMesh(f1, foliageMat, count);
    const m2 = new THREE.InstancedMesh(f2, foliageMat, count);
    const m3 = new THREE.InstancedMesh(f3, foliageMat, count);
    const m4 = new THREE.InstancedMesh(f4, foliageMat, count);

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0; let attempts = 0;
    while (placed < count && attempts < count * 8) {
      attempts++;
      const x = (Math.random() - 0.5) * (this.terrainSize - 10);
      const z = (Math.random() - 0.5) * (this.terrainSize - 10);
      if (Math.hypot(x + 2, z - 4) < 14) continue;
      const y = this.getTerrainHeight(x, z);
      if (y > 7.0) continue;
      const s = 0.9 + Math.random() * 1.1;
      dummy.position.set(x, y, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.05, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.05);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      for (const m of [trunk, m1, m2, m3, m4]) m.setMatrixAt(placed, dummy.matrix);
      const g = 0.68 + Math.random() * 0.3;
      color.setRGB(0.45 * g, 0.7 * g, 0.42 * g);
      for (const m of [m1, m2, m3, m4]) m.setColorAt(placed, color);
      color.setRGB(0.78 + Math.random() * 0.15, 0.66 + Math.random() * 0.1, 0.56);
      trunk.setColorAt(placed, color);
      placed++;
    }
    for (const m of [trunk, m1, m2, m3, m4]) {
      m.count = placed;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.scene.add(m);
    }
  }

  private createRocks(count: number): void {
    const geo = new THREE.DodecahedronGeometry(0.7, 0);
    const tex = this.createRockTexture();
    const mat = new THREE.MeshLambertMaterial({ map: tex, flatShading: true, color: 0x9a968d });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();

    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 6) {
      attempts++;
      const x = (Math.random() - 0.5) * (this.terrainSize - 8);
      const z = (Math.random() - 0.5) * (this.terrainSize - 8);
      if (Math.hypot(x + 2, z - 4) < 10) continue;
      const y = this.getTerrainHeight(x, z);
      const s = 0.4 + Math.random() * 1.4;
      dummy.position.set(x, y + s * 0.25, z);
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      dummy.scale.set(s, s * (0.5 + Math.random() * 0.5), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);
  }

  // ---------- Textures (bitmap, nearest) ----------

  private makeCanvasTexture(
    size: number,
    draw: (ctx: CanvasRenderingContext2D, size: number) => void,
    repeat = false,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    draw(ctx, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createGroundTexture(): THREE.CanvasTexture {
    return this.makeCanvasTexture(128, (ctx, size) => {
      ctx.fillStyle = '#6a7a52';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 1800; i++) {
        const x = Math.floor(Math.random() * size);
        const y = Math.floor(Math.random() * size);
        const v = Math.random();
        if (v < 0.33) ctx.fillStyle = '#5f6f46';
        else if (v < 0.66) ctx.fillStyle = '#7a8a5a';
        else ctx.fillStyle = '#5a5a3f';
        ctx.fillRect(x, y, 2, 2);
      }
      for (let i = 0; i < 300; i++) {
        ctx.fillStyle = 'rgba(40,35,25,0.35)';
        ctx.fillRect(Math.floor(Math.random() * size), Math.floor(Math.random() * size), 1, 1);
      }
    }, true);
  }

  private createBarkTexture(): THREE.CanvasTexture {
    return this.makeCanvasTexture(64, (ctx, size) => {
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 4) {
        for (let x = 0; x < size; x += 2) {
          const shade = 0.7 + Math.random() * 0.4;
          const r = Math.floor(90 * shade);
          const g = Math.floor(58 * shade);
          const b = Math.floor(36 * shade);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(x + (y % 8 === 0 ? 1 : 0), y, 2, 3);
        }
      }
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = 'rgba(30,18,10,0.45)';
        const x = Math.floor(Math.random() * size);
        ctx.fillRect(x, 0, 1, size);
      }
    }, true);
  }

  private createFoliageTexture(): THREE.CanvasTexture {
    return this.makeCanvasTexture(64, (ctx, size) => {
      ctx.fillStyle = '#3f5f2f';
      ctx.fillRect(0, 0, size, size);
      const colors = ['#4f6f38', '#2f4f24', '#5f7a42', '#3a5a2a', '#6a8550'];
      for (let i = 0; i < 700; i++) {
        ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
        const x = Math.floor(Math.random() * size);
        const y = Math.floor(Math.random() * size);
        const s = 1 + Math.floor(Math.random() * 3);
        ctx.fillRect(x, y, s, s);
      }
    }, true);
  }

  private createRockTexture(): THREE.CanvasTexture {
    return this.makeCanvasTexture(64, (ctx, size) => {
      ctx.fillStyle = '#7a7a74';
      ctx.fillRect(0, 0, size, size);
      const colors = ['#8a8a84', '#666660', '#94948e', '#5a5a55'];
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
        ctx.fillRect(Math.floor(Math.random() * size), Math.floor(Math.random() * size), 2, 2);
      }
    }, true);
  }

  // ---------- UI ----------

  private showPickupLog(message: string): void {
    const el = document.getElementById('pickup-log');
    if (!el) return;
    const line = document.createElement('div');
    line.textContent = message;
    el.prepend(line);
    // keep last 5
    while (el.children.length > 5) {
      el.removeChild(el.lastChild as Node);
    }
    setTimeout(() => {
      if (line.parentElement === el) line.remove();
    }, 6000);
  }
}
