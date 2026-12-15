import * as THREE from 'three';

export type CampfireState = 'UNLIT' | 'LIT';

export class Campfire {
  readonly group = new THREE.Group();
  readonly light: THREE.PointLight;
  readonly interactRadius = 2.2;
  state: CampfireState = 'LIT';

  private readonly flames: THREE.Mesh[] = [];
  private readonly flameMats: THREE.MeshBasicMaterial[] = [];
  private readonly emberSprites: THREE.Mesh[] = [];
  private time = 0;
  private readonly baseLightIntensity = 2.2;
  private readonly lightBasePos = new THREE.Vector3();

  constructor(position: THREE.Vector3) {
    this.group.position.copy(position);
    this.lightBasePos.set(position.x, position.y + 0.9, position.z);

    this.build();

    this.light = new THREE.PointLight(0xff8c3b, this.baseLightIntensity, 18, 2);
    this.light.position.copy(this.lightBasePos);
    this.light.castShadow = false;

    this.setState('LIT');
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  toggle(): void {
    this.setState(this.state === 'LIT' ? 'UNLIT' : 'LIT');
  }

  lightUp(): void {
    this.setState('LIT');
  }

  extinguish(): void {
    this.setState('UNLIT');
  }

  setState(next: CampfireState): void {
    this.state = next;
    const lit = next === 'LIT';
    this.light.visible = lit;
    for (const f of this.flames) f.visible = lit;
    for (const e of this.emberSprites) e.visible = lit;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.state !== 'LIT') {
      this.light.intensity = 0;
      return;
    }

    // Organic flicker
    const n =
      Math.sin(this.time * 9.0) * 0.18 +
      Math.sin(this.time * 13.7 + 0.7) * 0.12 +
      Math.sin(this.time * 5.2 + 1.3) * 0.1;
    this.light.intensity = this.baseLightIntensity + n;

    // Slight position wobble
    this.light.position.set(
      this.lightBasePos.x + Math.sin(this.time * 6.0) * 0.04,
      this.lightBasePos.y + Math.sin(this.time * 10.0) * 0.03,
      this.lightBasePos.z + Math.cos(this.time * 7.0) * 0.04,
    );

    // Animate flames
    for (let i = 0; i < this.flames.length; i++) {
      const flame = this.flames[i];
      const phase = this.time * (7 + i * 1.3) + i * 0.9;
      const s = 0.85 + Math.sin(phase) * 0.18 + Math.sin(phase * 1.7) * 0.08;
      flame.scale.set(s * (1 - i * 0.08), s * (1 + i * 0.1), s * (1 - i * 0.08));
      flame.position.y = 0.18 + i * 0.07 + Math.sin(phase) * 0.03;
      flame.rotation.y += dt * (0.8 + i * 0.2);
    }

    // Embers rising
    for (let i = 0; i < this.emberSprites.length; i++) {
      const e = this.emberSprites[i];
      e.position.y += dt * (0.25 + i * 0.05);
      e.position.x = Math.sin(this.time * 2 + i) * 0.08;
      e.position.z = Math.cos(this.time * 1.7 + i) * 0.08;
      const mat = e.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.35 + Math.sin(this.time * 4 + i) * 0.15;
      if (e.position.y > 1.2) {
        e.position.y = 0.25 + Math.random() * 0.2;
      }
    }
  }

  private build(): void {
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0x6d6a63, flatShading: true });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x4a2f1b, flatShading: true });
    const ashMat = new THREE.MeshLambertMaterial({ color: 0x2f2b28, flatShading: true });
    const charMat = new THREE.MeshLambertMaterial({ color: 0x3a2416, flatShading: true });

    // Stone ring
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), stoneMat);
      stone.position.set(Math.cos(a) * 0.52, 0.07, Math.sin(a) * 0.52);
      stone.scale.set(1 + Math.random() * 0.3, 0.55 + Math.random() * 0.2, 1 + Math.random() * 0.2);
      stone.rotation.y = Math.random() * Math.PI;
      this.group.add(stone);
    }

    // Ash bed
    const ash = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.05, 8), ashMat);
    ash.position.y = 0.02;
    this.group.add(ash);

    // Charred center
    const char = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.06, 7), charMat);
    char.position.y = 0.04;
    this.group.add(char);

    // Crossed logs
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.9, 6), woodMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (i / 4) * Math.PI + (i % 2) * 0.2;
      log.position.y = 0.1 + (i % 2) * 0.03;
      this.group.add(log);
    }

    // Flames (stylized low-poly cones/planes)
    const flameColors = [0xffd36a, 0xff9a3a, 0xff6a2a];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: flameColors[i],
        transparent: true,
        opacity: 0.82 - i * 0.12,
        depthWrite: false,
      });
      this.flameMats.push(mat);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16 - i * 0.03, 0.45 + i * 0.1, 5), mat);
      flame.position.set(0, 0.2 + i * 0.08, 0);
      this.group.add(flame);
      this.flames.push(flame);
    }

    // Small ember sprites
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb04a,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      });
      const ember = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.04), mat);
      ember.position.set((Math.random() - 0.5) * 0.15, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 0.15);
      this.group.add(ember);
      this.emberSprites.push(ember);
    }
  }
}
