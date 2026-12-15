import * as THREE from 'three';

export type CampAction = 'sleep' | 'skin' | 'weapons' | 'firewood';

export interface CampInteractable {
  id: CampAction;
  label: string;
  position: THREE.Vector3;
  radius: number;
}

export class Camp {
  readonly group = new THREE.Group();
  readonly interactables: CampInteractable[] = [];
  readonly firewoodPilePosition = new THREE.Vector3();
  firewoodAvailable = 5;

  constructor(private readonly getGroundHeight: (x: number, z: number) => number) {
    this.build();
  }

  private placeOnGround(obj: THREE.Object3D, x: number, z: number, yOffset = 0): void {
    const y = this.getGroundHeight(x, z) + yOffset;
    obj.position.set(x, y, z);
  }

  private build(): void {
    const centerX = -6;
    const centerZ = 4;

    this.buildTent(centerX - 2.8, centerZ - 1.8);
    this.buildSkinningTable(centerX + 3.4, centerZ - 1.2);
    this.buildWeaponTable(centerX - 0.8, centerZ - 4.4);
    this.buildWoodPile(centerX + 2.2, centerZ + 2.2);
    this.buildCrates(centerX - 4.0, centerZ + 1.0);
    this.buildLantern(centerX - 1.6, centerZ - 3.2);
    this.buildGroundDetails(centerX, centerZ);
  }

  private buildTent(x: number, z: number): void {
    const tent = new THREE.Group();

    const fabricMat = new THREE.MeshLambertMaterial({ color: 0x7a6a4a, flatShading: true });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x4f432f, flatShading: true });
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f, flatShading: true });
    const bedMat = new THREE.MeshLambertMaterial({ color: 0x6a5a44, flatShading: true });

    // Triangular prism tent
    const tentGeo = new THREE.BufferGeometry();
    const w = 1.3;
    const h = 1.6;
    const d = 1.6;
    const vertices = new Float32Array([
      -w, 0, -d,  0, h, -d,  0, h, d,
      -w, 0, -d,  0, h, d,  -w, 0, d,
      w, 0, -d,   0, h, d,   0, h, -d,
      w, 0, -d,   w, 0, d,   0, h, d,
      -w, 0, -d,  w, 0, -d,  0, h, -d,
      -w, 0, d,   0, h, d,   w, 0, d,
      -w, 0, -d,  -w, 0, d,  w, 0, d,
      -w, 0, -d,  w, 0, d,   w, 0, -d,
    ]);
    tentGeo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    tentGeo.computeVertexNormals();
    tent.add(new THREE.Mesh(tentGeo, fabricMat));

    // Front opening flap
    const flapGeo = new THREE.BufferGeometry();
    const fw = 0.45;
    const flap = new Float32Array([
      -fw, 0, d + 0.01,  0, h * 0.75, d + 0.01,  fw, 0, d + 0.01,
    ]);
    flapGeo.setAttribute('position', new THREE.BufferAttribute(flap, 3));
    flapGeo.computeVertexNormals();
    tent.add(new THREE.Mesh(flapGeo, darkMat));

    // Ridge pole
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 3.4, 5);
    poleGeo.rotateX(Math.PI / 2);
    poleGeo.translate(0, h, 0);
    tent.add(new THREE.Mesh(poleGeo, woodMat));

    // Bedroll inside
    const bedroll = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 1.8), bedMat);
    bedroll.position.set(0.15, 0.07, -0.1);
    tent.add(bedroll);

    // Small supply box
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.25, 0.25), woodMat);
    box.position.set(-0.75, 0.13, -0.8);
    tent.add(box);

    tent.rotation.y = 0.25;
    this.placeOnGround(tent, x, z);
    this.group.add(tent);

    this.interactables.push({
      id: 'sleep',
      label: '[E] Dormir / Passar tempo',
      position: new THREE.Vector3(x, this.getGroundHeight(x, z), z),
      radius: 2.4,
    });
  }

  private buildSkinningTable(x: number, z: number): void {
    const table = new THREE.Group();
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x7a5738, flatShading: true });
    const darkWood = new THREE.MeshLambertMaterial({ color: 0x4a3422, flatShading: true });

    const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.9), woodMat);
    top.position.y = 0.85;
    table.add(top);

    const legGeo = new THREE.BoxGeometry(0.1, 0.85, 0.1);
    for (const [lx, lz] of [[-0.68, -0.35], [0.68, -0.35], [-0.68, 0.35], [0.68, 0.35]] as [number, number][]) {
      const leg = new THREE.Mesh(legGeo, darkWood);
      leg.position.set(lx, 0.425, lz);
      table.add(leg);
    }

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 5), darkWood);
    pole.position.set(-0.7, 0.7, 0);
    table.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.05), darkWood);
    arm.position.set(-0.5, 1.35, 0);
    table.add(arm);

    // hanging rope hint
    const rope = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.35, 0.02), new THREE.MeshLambertMaterial({ color: 0x9a8a6a, flatShading: true }));
    rope.position.set(-0.35, 1.15, 0);
    table.add(rope);

    table.rotation.y = -0.3;
    this.placeOnGround(table, x, z);
    this.group.add(table);

    this.interactables.push({
      id: 'skin',
      label: '[E] Mesa de processamento (esfolar/entranhas)',
      position: new THREE.Vector3(x, this.getGroundHeight(x, z), z),
      radius: 1.8,
    });
  }

  private buildWeaponTable(x: number, z: number): void {
    const table = new THREE.Group();
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x7a5738, flatShading: true });
    const darkWood = new THREE.MeshLambertMaterial({ color: 0x4a3422, flatShading: true });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x8a8a8a, flatShading: true });

    const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.75), woodMat);
    top.position.y = 0.82;
    table.add(top);
    const legGeo = new THREE.BoxGeometry(0.09, 0.82, 0.09);
    for (const [lx, lz] of [[-0.6, -0.28], [0.6, -0.28], [-0.6, 0.28], [0.6, 0.28]] as [number, number][]) {
      const leg = new THREE.Mesh(legGeo, darkWood);
      leg.position.set(lx, 0.41, lz);
      table.add(leg);
    }

    // Bow prop
    const bowCurve = new THREE.TorusGeometry(0.32, 0.025, 5, 10, Math.PI);
    const bow = new THREE.Mesh(bowCurve, darkWood);
    bow.position.set(-0.25, 0.95, 0);
    bow.rotation.z = Math.PI;
    bow.rotation.x = Math.PI / 2;
    table.add(bow);
    const stringGeo = new THREE.BoxGeometry(0.01, 0.62, 0.01);
    const str = new THREE.Mesh(stringGeo, new THREE.MeshLambertMaterial({ color: 0xd8d2c0, flatShading: true }));
    str.position.set(-0.25, 0.95, 0);
    str.rotation.x = Math.PI / 2;
    table.add(str);

    // Rifle prop
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.06), metalMat);
    barrel.position.set(0.25, 0.95, 0.05);
    table.add(barrel);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.09), darkWood);
    stock.position.set(-0.05, 0.92, 0.05);
    table.add(stock);

    // Ammo box detail
    const ammo = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.12), new THREE.MeshLambertMaterial({ color: 0x556040, flatShading: true }));
    ammo.position.set(0.45, 0.9, -0.15);
    table.add(ammo);

    table.rotation.y = 0.5;
    this.placeOnGround(table, x, z);
    this.group.add(table);

    this.interactables.push({
      id: 'weapons',
      label: '[E] Mesa de armas (1 arco / 2 rifle / R limpar)',
      position: new THREE.Vector3(x, this.getGroundHeight(x, z), z),
      radius: 1.8,
    });
  }

  private buildWoodPile(x: number, z: number): void {
    const pile = new THREE.Group();
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.7, 6), woodMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (Math.random() - 0.5) * 0.4;
      log.position.set((Math.random() - 0.5) * 0.35, 0.05 + i * 0.05, (Math.random() - 0.5) * 0.25);
      pile.add(log);
    }
    this.placeOnGround(pile, x, z);
    this.group.add(pile);

    this.firewoodPilePosition.set(x, this.getGroundHeight(x, z), z);
    this.interactables.push({
      id: 'firewood',
      label: '[E] Pegar lenha',
      position: this.firewoodPilePosition.clone(),
      radius: 1.6,
    });
  }

  private buildCrates(x: number, z: number): void {
    const crateMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3a, flatShading: true });
    const dark = new THREE.MeshLambertMaterial({ color: 0x5a3f28, flatShading: true });
    const group = new THREE.Group();

    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 0.6), crateMat);
    c1.position.y = 0.275;
    group.add(c1);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 0.45), dark);
    c2.position.set(0.15, 0.72, 0.05);
    c2.rotation.y = 0.3;
    group.add(c2);

    this.placeOnGround(group, x, z);
    group.rotation.y = 0.4;
    this.group.add(group);
  }

  private buildLantern(x: number, z: number): void {
    const group = new THREE.Group();
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x5a4028, flatShading: true });
    const metalMat = new THREE.MeshLambertMaterial({ color: 0x8a7a5a, flatShading: true });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffcc88 });

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.2, 5), woodMat);
    post.position.y = 0.6;
    group.add(post);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.03, 0.03), woodMat);
    arm.position.set(0.15, 1.18, 0);
    group.add(arm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), metalMat);
    lamp.position.set(0.28, 1.05, 0);
    group.add(lamp);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.07), glowMat);
    glow.position.set(0.28, 1.04, 0);
    group.add(glow);

    // warm point light (small)
    const light = new THREE.PointLight(0xffc07a, 0.7, 7, 2);
    light.position.set(0.28, 1.05, 0);
    group.add(light);

    this.placeOnGround(group, x, z);
    this.group.add(group);
  }

  private buildGroundDetails(centerX: number, centerZ: number): void {
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f, flatShading: true });
    // Log seats around fire area
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.9, 6), woodMat);
      log.rotation.z = Math.PI / 2;
      const a = (i / 3) * Math.PI * 2;
      const x = centerX + Math.cos(a) * 1.8;
      const z = centerZ + Math.sin(a) * 1.8;
      this.placeOnGround(log, x, z, 0.16);
      log.rotation.y = a + Math.PI / 2;
      this.group.add(log);
    }
  }
}
