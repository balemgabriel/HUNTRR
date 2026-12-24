import * as THREE from 'three';

export interface Collider { minX: number; maxX: number; minZ: number; maxZ: number }

export interface TownInteractable {
  id: 'bank_teller' | 'bank_vault' | 'store_shop' | 'store_sell' |
      'saloon_bar' | 'saloon_room' | 'sheriff_desk' | 'stable_buy';
  label: string;
  position: THREE.Vector3;
  radius: number;
}

export interface TownMapMarker { label: string; x: number; z: number; color: string }

export interface TownSpawn {
  teller: THREE.Vector3;
  guard: THREE.Vector3;
  sheriff: THREE.Vector3;
  bartender: THREE.Vector3;
  merchant: THREE.Vector3;
  stablehand: THREE.Vector3;
  townsfolk: THREE.Vector3[];
  lawmen: THREE.Vector3[];
  horses: THREE.Vector3[];
}

type Facade = '+X' | '-X' | '+Z';

interface BuildingSpec {
  name: string;
  sign: string;
  bg: string;
  fg: string;
  markerLabel: string;
  markerColor: string;
  cx: number;
  cz: number;
  widthX: number;
  depthZ: number;
  facade: Facade;
  doorWidth: number;
  wallColor: number;
  trimColor: number;
  awning: boolean;
}

/**
 * Povoado velho oeste centrado em (62, -52), com platô plano de raio 26.
 * Todas as coordenadas de construção são locais ao centro; colisores,
 * interactables, markers e spawns são convertidos para coordenadas mundo.
 */
export class Town {
  readonly group = new THREE.Group();
  readonly center: THREE.Vector3;
  readonly colliders: Collider[] = [];
  readonly interactables: TownInteractable[] = [];
  readonly markers: TownMapMarker[] = [];
  readonly spawns: TownSpawn;
  readonly townRadius = 26;

  private readonly centerX = 62;
  private readonly centerZ = -52;
  private readonly mats: Record<string, THREE.Material>;

  constructor(private readonly getGroundHeight: (x: number, z: number) => number) {
    this.center = new THREE.Vector3(this.centerX, this.getGroundHeight(this.centerX, this.centerZ), this.centerZ);
    this.mats = {
      wood: new THREE.MeshLambertMaterial({ color: 0x7a5738, flatShading: true }),
      darkWood: new THREE.MeshLambertMaterial({ color: 0x4a3422, flatShading: true }),
      plank: new THREE.MeshLambertMaterial({ color: 0x8c6540, flatShading: true }),
      adobe: new THREE.MeshLambertMaterial({ color: 0xb98c62, flatShading: true }),
      roof: new THREE.MeshLambertMaterial({ color: 0x5c432e, flatShading: true }),
      iron: new THREE.MeshLambertMaterial({ color: 0x5a5e60, flatShading: true }),
      darkIron: new THREE.MeshLambertMaterial({ color: 0x33373a, flatShading: true }),
      brass: new THREE.MeshLambertMaterial({ color: 0xc9a24c, flatShading: true }),
      glass: new THREE.MeshBasicMaterial({ color: 0xffd28a }),
      dirt: new THREE.MeshLambertMaterial({ color: 0x866a47, flatShading: true }),
      hay: new THREE.MeshLambertMaterial({ color: 0xbfa05a, flatShading: true }),
      cloth: new THREE.MeshLambertMaterial({ color: 0x9c4838, flatShading: true }),
      water: new THREE.MeshLambertMaterial({ color: 0x4b7c8c, flatShading: true }),
      paper: new THREE.MeshLambertMaterial({ color: 0xe5d5b0, flatShading: true }),
    };

    this.build();
    this.spawns = this.buildSpawns();
  }

  // ---------------------------------------------------------------------------
  // API pública
  // ---------------------------------------------------------------------------

  isInTown(x: number, z: number): boolean {
    return Math.hypot(x - this.centerX, z - this.centerZ) <= this.townRadius;
  }

  /** Empurra pos (apenas XZ) para fora dos AABBs pelo menor eixo de penetração. */
  resolveCollision(pos: THREE.Vector3, radius = 0.45): void {
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.colliders) {
        if (pos.x + radius <= c.minX || pos.x - radius >= c.maxX ||
            pos.z + radius <= c.minZ || pos.z - radius >= c.maxZ) continue;

        const pushLeft = (pos.x + radius) - c.minX;
        const pushRight = c.maxX - (pos.x - radius);
        const pushNorth = (pos.z + radius) - c.minZ;
        const pushSouth = c.maxZ - (pos.z - radius);
        const minPush = Math.min(pushLeft, pushRight, pushNorth, pushSouth);

        if (minPush === pushLeft) pos.x = c.minX - radius;
        else if (minPush === pushRight) pos.x = c.maxX + radius;
        else if (minPush === pushNorth) pos.z = c.minZ - radius;
        else pos.z = c.maxZ + radius;
      }
    }
  }

  getNearbyInteractable(pos: THREE.Vector3): TownInteractable | null {
    let best: TownInteractable | null = null;
    let bestSq = Infinity;
    for (const it of this.interactables) {
      const dx = pos.x - it.position.x;
      const dz = pos.z - it.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= it.radius * it.radius && distSq < bestSq) {
        best = it;
        bestSq = distSq;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Helpers de posicionamento
  // ---------------------------------------------------------------------------

  private wx(lx: number): number { return this.centerX + lx; }
  private wz(lz: number): number { return this.centerZ + lz; }
  private ground(lx: number, lz: number): number {
    return this.getGroundHeight(this.wx(lx), this.wz(lz));
  }

  private placeOnGround(obj: THREE.Object3D, lx: number, lz: number, yOffset = 0): void {
    obj.position.set(this.wx(lx), this.ground(lx, lz) + yOffset, this.wz(lz));
  }

  private spawnAt(lx: number, lz: number): THREE.Vector3 {
    return new THREE.Vector3(this.wx(lx), this.ground(lx, lz), this.wz(lz));
  }

  private addColliderLocal(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.colliders.push({
      minX: this.wx(minX), maxX: this.wx(maxX),
      minZ: this.wz(minZ), maxZ: this.wz(maxZ),
    });
  }

  private addInteractable(
    id: TownInteractable['id'], label: string, lx: number, lz: number, radius: number,
  ): void {
    this.interactables.push({ id, label, position: this.spawnAt(lx, lz), radius });
  }

  private addBox(
    parent: THREE.Object3D, mat: THREE.Material,
    x: number, y: number, z: number, sx: number, sy: number, sz: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private makeSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 256, 64);
      // Régua horizontal de madeira + moldura
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.fillRect(0, 31, 256, 2);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, 248, 56);
      ctx.fillStyle = fg;
      const size = text.length > 6 ? 30 : 38;
      ctx.font = `bold ${size}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 128, 34);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makePosterTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#e5d5b0';
      ctx.fillRect(0, 0, 64, 96);
      ctx.strokeStyle = '#4a3422';
      ctx.lineWidth = 3;
      ctx.strokeRect(3, 3, 58, 90);
      ctx.fillStyle = '#3a2618';
      ctx.font = 'bold 11px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('PROCURADO', 32, 20);
      ctx.fillRect(16, 26, 32, 34);
      ctx.font = 'bold 10px Georgia, serif';
      ctx.fillText('RECOMPENSA', 32, 72);
      ctx.font = 'bold 14px Georgia, serif';
      ctx.fillText('$500', 32, 87);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ---------------------------------------------------------------------------
  // Montagem geral
  // ---------------------------------------------------------------------------

  private build(): void {
    this.buildStreet();

    // 5 prédios entráveis, fachadas voltadas para a rua principal (x local 0)
    this.buildBuilding({
      name: 'BANK', sign: 'BANK', bg: '#4b3928', fg: '#e6c77a',
      markerLabel: 'B', markerColor: '#e0b84c',
      cx: -11, cz: -6, widthX: 7, depthZ: 7, facade: '+X', doorWidth: 1.8,
      wallColor: 0xc2a47c, trimColor: 0x5a412a, awning: false,
    });
    this.buildInteriorBank();

    this.buildBuilding({
      name: 'SALOON', sign: 'SALOON', bg: '#5c2f22', fg: '#f0d9a0',
      markerLabel: 'S', markerColor: '#c86b3c',
      cx: 11, cz: -6, widthX: 7, depthZ: 7, facade: '-X', doorWidth: 1.8,
      wallColor: 0x9c6b46, trimColor: 0x4a2f1e, awning: true,
    });
    this.buildInteriorSaloon();

    this.buildBuilding({
      name: 'MERCADO', sign: 'MERCADO', bg: '#3e4f32', fg: '#ead9a6',
      markerLabel: 'M', markerColor: '#7ca85a',
      cx: -11, cz: 7, widthX: 7, depthZ: 6.5, facade: '+X', doorWidth: 1.8,
      wallColor: 0xb58a60, trimColor: 0x5b422b, awning: true,
    });
    this.buildInteriorStore();

    this.buildBuilding({
      name: 'SHERIFF', sign: 'SHERIFF', bg: '#303c4b', fg: '#e8d7a8',
      markerLabel: 'L', markerColor: '#5b8fd6',
      cx: 11, cz: 7, widthX: 7, depthZ: 6.5, facade: '-X', doorWidth: 1.8,
      wallColor: 0xbfa17a, trimColor: 0x4d3a28, awning: false,
    });
    this.buildInteriorSheriff();

    this.buildBuilding({
      name: 'ESTABULO', sign: 'ESTABULO', bg: '#4b3524', fg: '#e3c68a',
      markerLabel: 'E', markerColor: '#a87d4f',
      cx: 0, cz: -19, widthX: 9, depthZ: 7, facade: '+Z', doorWidth: 2.6,
      wallColor: 0x8c5d3c, trimColor: 0x47301e, awning: false,
    });
    this.buildInteriorStable();

    // Cenário da rua
    this.buildHitchingPost(-6.4, 5.6, 0);
    this.buildHitchingPost(-6.4, 8.8, 0);
    this.buildHitchingPost(6.4, -8.2, 0);
    this.buildHitchingPost(6.4, -3.8, 0);
    this.buildHitchingPost(-5.6, -14.0, Math.PI / 2);
    this.buildHitchingPost(5.6, -14.0, Math.PI / 2);

    const lampPositions: [number, number][] = [
      [-6.6, -10.8], [6.6, -10.8],
      [-6.6, 1.6], [6.6, 1.6],
      [-6.6, 11.4], [6.6, 11.4],
      [0, -13.8],
    ];
    for (const [lx, lz] of lampPositions) this.buildLantern(lx, lz);

    this.buildBarrel(-6.6, -9.4);
    this.buildBarrel(-6.1, -9.8);
    this.buildBarrel(6.6, -2.8);
    this.buildBarrel(-6.4, 10.2);
    this.buildBarrel(6.5, 10.0);
    this.buildCrates(6.2, 9.4);
    this.buildWagon(-3.2, 12.6);
    this.buildTrough(2.6, -21.0);
  }

  private buildStreet(): void {
    // Calçadas de madeira em x local ±7.5, ao longo da rua principal (Z)
    for (const side of [-1, 1]) {
      const cx = side * 7.5;
      for (let z = -12.4; z < 12.4; z += 2.2) {
        const len = Math.min(2.1, 12.5 - z);
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 0.14, len),
          (Math.floor((z + 20) / 2.2) % 2 === 0) ? this.mats.plank : this.mats.wood,
        );
        this.placeOnGround(board, cx, z + len / 2, 0.07);
        this.group.add(board);
      }
      // Meio-fio
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 24.8), this.mats.darkWood);
      this.placeOnGround(curb, cx - side * 0.84, 0, 0.09);
      this.group.add(curb);
    }

    // Passarela de madeira até o estábulo
    for (let z = -15.3; z < -12.3; z += 1.5) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.13, 1.4), this.mats.plank);
      this.placeOnGround(board, 0, z + 0.7, 0.065);
      this.group.add(board);
    }

    // Sulcos de carroça na rua de terra
    for (const rx of [-1.7, 1.7]) {
      const rut = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.03, 30), this.mats.dirt);
      this.placeOnGround(rut, rx, -1, 0.015);
      this.group.add(rut);
    }
  }

  // ---------------------------------------------------------------------------
  // Prédios (fachada falsa, telhado, letreiro, portas com vão real)
  // ---------------------------------------------------------------------------

  private buildBuilding(spec: BuildingSpec): void {
    const { cx, cz, widthX, depthZ, facade, doorWidth } = spec;
    const halfW = widthX / 2;
    const halfD = depthZ / 2;
    const t = 0.24;
    const h = 3.2;
    const doorH = 2.3;
    const wallMat = new THREE.MeshLambertMaterial({ color: spec.wallColor, flatShading: true });
    const trimMat = new THREE.MeshLambertMaterial({ color: spec.trimColor, flatShading: true });

    const building = new THREE.Group();
    this.placeOnGround(building, cx, cz);
    this.group.add(building);

    // Piso de tábuas
    this.addBox(building, this.mats.plank, 0, 0.06, 0, widthX - 0.3, 0.12, depthZ - 0.3);

    // Paredes laterais e do fundo (a parede da fachada é montada com vão de porta abaixo)
    if (facade !== '-X') {
      this.addBox(building, wallMat, -halfW + t / 2, h / 2, 0, t, h, depthZ);
      this.addColliderLocal(cx - halfW, cx - halfW + t, cz - halfD, cz + halfD);
    }

    if (facade !== '+X') {
      this.addBox(building, wallMat, halfW - t / 2, h / 2, 0, t, h, depthZ);
      this.addColliderLocal(cx + halfW - t, cx + halfW, cz - halfD, cz + halfD);
    }

    this.addBox(building, wallMat, 0, h / 2, -halfD + t / 2, widthX - 2 * t, h, t);
    this.addColliderLocal(cx - halfW + t, cx + halfW - t, cz - halfD, cz - halfD + t);

    if (facade !== '+Z') {
      this.addBox(building, wallMat, 0, h / 2, halfD - t / 2, widthX - 2 * t, h, t);
      this.addColliderLocal(cx - halfW + t, cx + halfW - t, cz + halfD - t, cz + halfD);
    }

    // Fachada com vão de porta real (sem colisor no vão)
    if (facade === '+X' || facade === '-X') {
      const wallX = facade === '+X' ? halfW - t / 2 : -halfW + t / 2;
      const colMinX = facade === '+X' ? cx + halfW - t : cx - halfW;
      const colMaxX = facade === '+X' ? cx + halfW : cx - halfW + t;
      const zA0 = -halfD + t;
      const zA1 = -doorWidth / 2;
      const zB0 = doorWidth / 2;
      const zB1 = halfD - t;

      this.addBox(building, wallMat, wallX, h / 2, (zA0 + zA1) / 2, t, h, zA1 - zA0);
      this.addColliderLocal(colMinX, colMaxX, cz + zA0, cz + zA1);

      this.addBox(building, wallMat, wallX, h / 2, (zB0 + zB1) / 2, t, h, zB1 - zB0);
      this.addColliderLocal(colMinX, colMaxX, cz + zB0, cz + zB1);

      // Verga acima da porta (sem colisor: passa por baixo)
      this.addBox(building, wallMat, wallX, (doorH + h) / 2, 0, t, h - doorH, doorWidth);
      // Moldura da porta
      this.addBox(building, trimMat, wallX, doorH / 2, zA1 - 0.06, t + 0.06, doorH, 0.12);
      this.addBox(building, trimMat, wallX, doorH / 2, zB0 + 0.06, t + 0.06, doorH, 0.12);
      this.addBox(building, trimMat, wallX, doorH + 0.05, 0, t + 0.06, 0.12, doorWidth);
    } else {
      const wallZ = halfD - t / 2;
      const colMinZ = cz + halfD - t;
      const colMaxZ = cz + halfD;
      const xA0 = -halfW + t;
      const xA1 = -doorWidth / 2;
      const xB0 = doorWidth / 2;
      const xB1 = halfW - t;

      this.addBox(building, wallMat, (xA0 + xA1) / 2, h / 2, wallZ, xA1 - xA0, h, t);
      this.addColliderLocal(cx + xA0, cx + xA1, colMinZ, colMaxZ);

      this.addBox(building, wallMat, (xB0 + xB1) / 2, h / 2, wallZ, xB1 - xB0, h, t);
      this.addColliderLocal(cx + xB0, cx + xB1, colMinZ, colMaxZ);

      this.addBox(building, wallMat, 0, (doorH + h) / 2, wallZ, doorWidth, h - doorH, t);
      this.addBox(building, trimMat, xA1 - 0.06, doorH / 2, wallZ, 0.12, doorH, t + 0.06);
      this.addBox(building, trimMat, xB0 + 0.06, doorH / 2, wallZ, 0.12, doorH, t + 0.06);
      this.addBox(building, trimMat, 0, doorH + 0.05, wallZ, doorWidth, 0.12, t + 0.06);
    }

    // Telhado plano de tábuas
    this.addBox(building, this.mats.roof, 0, h + 0.09, 0, widthX - 0.1, 0.18, depthZ - 0.1);
    this.addBox(building, trimMat, 0, h + 0.22, -halfD + 0.5, widthX - 0.1, 0.1, 0.14);
    this.addBox(building, trimMat, 0, h + 0.22, halfD - 0.5, widthX - 0.1, 0.1, 0.14);

    // Fachada falsa western (parapeito mais alto que o telhado) + letreiro
    const signTex = this.makeSignTexture(spec.sign, spec.bg, spec.fg);
    const signMat = new THREE.MeshLambertMaterial({ map: signTex, flatShading: true });
    const frontH = 1.85;
    const frontY = h + frontH / 2;

    if (facade === '+X' || facade === '-X') {
      const dir = facade === '+X' ? 1 : -1;
      this.addBox(building, wallMat, dir * (halfW + 0.06), frontY, 0, 0.22, frontH, depthZ + 0.5);
      this.addBox(building, trimMat, dir * (halfW + 0.06), h + frontH + 0.08, 0, 0.34, 0.18, depthZ + 0.7);
      // Degraus laterais da fachada falsa
      this.addBox(building, trimMat, dir * (halfW + 0.06), h + 0.22, 0, 0.3, 0.14, depthZ + 0.4);
      // Letreiro voltado para a rua
      const faceIdx = facade === '+X' ? 0 : 1;
      const materials: THREE.Material[] = [trimMat, trimMat, trimMat, trimMat, trimMat, trimMat];
      materials[faceIdx] = signMat;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, depthZ - 0.4), materials);
      sign.position.set(dir * (halfW + 0.2), frontY, 0);
      building.add(sign);
    } else {
      this.addBox(building, wallMat, 0, frontY, halfD + 0.06, widthX + 0.5, frontH, 0.22);
      this.addBox(building, trimMat, 0, h + frontH + 0.08, halfD + 0.06, widthX + 0.7, 0.18, 0.34);
      this.addBox(building, trimMat, 0, h + 0.22, halfD + 0.06, widthX + 0.4, 0.14, 0.3);
      const materials: THREE.Material[] = [trimMat, trimMat, trimMat, trimMat, trimMat, trimMat];
      materials[4] = signMat; // face +Z
      const sign = new THREE.Mesh(new THREE.BoxGeometry(widthX - 0.4, 0.95, 0.08), materials);
      sign.position.set(0, frontY, halfD + 0.2);
      building.add(sign);
    }

    // Marhcador de mini-mapa na entrada
    const mx = facade === '+X' ? cx + halfW + 0.5 : facade === '-X' ? cx - halfW - 0.5 : cx;
    const mz = facade === '+Z' ? cz + halfD + 0.5 : cz;
    this.markers.push({ label: spec.markerLabel, x: this.wx(mx), z: this.wz(mz), color: spec.markerColor });

    // Portas / toldo de varanda
    const doors = new THREE.Group();
    building.add(doors);
    if (spec.name === 'SALOON') {
      // Portas de vaivém (apenas visuais, sem colisor)
      const doorZ = doorWidth / 2;
      this.addBox(doors, trimMat, -halfW - 0.14, 1.0, -doorZ / 2, 0.07, 1.15, doorZ - 0.08);
      this.addBox(doors, trimMat, -halfW - 0.14, 1.0, doorZ / 2, 0.07, 1.15, doorZ - 0.08);
    } else if (facade === '+Z') {
      // Portão do estábulo aberto para os lados
      this.addBox(doors, trimMat, -doorWidth / 2 - 0.05, 1.1, halfD + 0.14, 0.1, 2.2, 0.08);
      this.addBox(doors, trimMat, doorWidth / 2 + 0.05, 1.1, halfD + 0.14, 0.1, 2.2, 0.08);
    }

    if (spec.awning) {
      const dir = facade === '+X' ? 1 : -1;
      this.addBox(building, this.mats.roof, dir * (halfW + 0.7), 2.75, 0, 1.4, 0.12, depthZ - 0.4);
      for (const pz of [-halfD + 0.4, halfD - 0.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.75, 5), this.mats.darkWood);
        post.position.set(dir * (halfW + 1.3), 1.375, pz);
        building.add(post);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Interiores e interactables
  // ---------------------------------------------------------------------------

  private buildInteriorBank(): void {
    const g = new THREE.Group();
    this.placeOnGround(g, -11, -6);
    this.group.add(g);

    // Balcão do caixa (paralelo ao eixo Z); caixa fica atrás, em x local -12.2
    // Deixa passagem ~1.2m nas duas pontas para alcançar o cofre ao fundo
    this.addBox(g, this.mats.wood, 0.6, 0.55, 0, 0.6, 1.1, 4.0);
    this.addBox(g, this.mats.plank, 0.6, 1.14, 0, 0.8, 0.09, 4.2);
    for (const sz of [-1.4, 0, 1.4]) {
      this.addBox(g, this.mats.brass, 0.6, 0.78, sz, 0.64, 0.06, 0.14);
    }
    this.addColliderLocal(-10.7, -10.1, -8.0, -4.0);
    this.addInteractable('bank_teller', '[E] Caixa do banco (depositar / sacar)', -9.8, -6, 2.0);

    // Cofre de ferro ao fundo (parede oeste)
    this.addBox(g, this.mats.darkIron, -3.25, 1.15, 0, 0.28, 2.3, 2.0);
    this.addBox(g, this.mats.iron, -3.08, 1.15, 0, 0.14, 1.9, 1.6);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 5, 10), this.mats.brass);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(-2.98, 1.15, 0);
    g.add(wheel);
    this.addInteractable('bank_vault', '[E] Cofre de ferro', -13.3, -6, 1.8);

    // Mesa e cadeira do caixa
    this.addBox(g, this.mats.darkWood, -1.9, 0.4, -1.8, 0.9, 0.8, 1.2);
  }

  private buildInteriorSaloon(): void {
    const g = new THREE.Group();
    this.placeOnGround(g, 11, -6);
    this.group.add(g);

    // Bar interno ao fundo (lado +X), bartender atrás em x local +13.4
    this.addBox(g, this.mats.darkWood, 1.4, 0.58, 0, 0.7, 1.16, 4.4);
    this.addBox(g, this.mats.plank, 1.4, 1.2, 0, 0.9, 0.1, 4.6);
    this.addBox(g, this.mats.wood, 1.9, 0.9, 0, 0.3, 1.8, 4.4);
    for (const sz of [-1.5, -0.5, 0.5, 1.5]) {
      this.addBox(g, this.mats.brass, 0.98, 0.82, sz, 0.1, 0.14, 0.14);
    }
    this.addColliderLocal(12.05, 12.75, -8.2, -3.8);
    this.addInteractable('saloon_bar', '[E] Bar do Saloon (tomar um drinque)', 11.6, -6, 2.0);

    // Prateleira de garrafas atrás do balcão
    this.addBox(g, this.mats.wood, 2.35, 1.7, 0, 0.28, 0.1, 4.6);
    this.addBox(g, this.mats.wood, 2.35, 2.2, 0, 0.28, 0.1, 4.6);
    for (let i = -4; i <= 4; i++) {
      this.addBox(g, this.mats.cloth, 2.3, 1.85, i * 0.48, 0.12, 0.25, 0.12);
    }

    // Mesa para alugar quarto (canto noroeste do saloon)
    this.addBox(g, this.mats.wood, -1.4, 0.78, 2.4, 1.2, 0.1, 0.8);
    this.addBox(g, this.mats.darkWood, -1.4, 0.39, 2.4, 0.14, 0.78, 0.14);
    this.addBox(g, this.mats.paper, -1.4, 0.85, 2.4, 0.35, 0.03, 0.28);
    this.addColliderLocal(9.0, 10.2, -4.0, -3.2);
    this.addInteractable('saloon_room', '[E] Alugar quarto no Saloon', 9.6, -4.3, 1.7);

    // Mesas extras
    this.addBox(g, this.mats.wood, -1.1, 0.76, -2.2, 1.3, 0.1, 0.9);
    this.addBox(g, this.mats.darkWood, -1.1, 0.38, -2.2, 0.14, 0.76, 0.14);
    this.addColliderLocal(9.35, 10.65, -8.65, -7.75);
  }

  private buildInteriorStore(): void {
    const g = new THREE.Group();
    this.placeOnGround(g, -11, 7);
    this.group.add(g);

    // Prateleiras ao longo da parede do fundo
    for (const sy of [0.6, 1.3, 2.0]) {
      this.addBox(g, this.mats.wood, -2.7, sy, 0, 0.7, 0.1, 5.0);
    }
    this.addBox(g, this.mats.darkWood, -3.05, 1.2, -2.4, 0.1, 2.4, 0.1);
    this.addBox(g, this.mats.darkWood, -3.05, 1.2, 2.4, 0.1, 2.4, 0.1);
    for (let i = -4; i <= 4; i++) {
      this.addBox(g, (i % 2 === 0) ? this.mats.cloth : this.mats.hay, -2.65, 0.75, i * 0.52, 0.25, 0.25, 0.3);
      this.addBox(g, this.mats.wood, -2.65, 1.45, i * 0.52, 0.28, 0.24, 0.28);
    }
    this.addColliderLocal(-14.2, -13.4, 4.5, 9.5);

    // Balcão de compras (merchant atrás, x local -12.4)
    this.addBox(g, this.mats.wood, -0.3, 0.55, -1.6, 0.6, 1.1, 2.4);
    this.addBox(g, this.mats.plank, -0.3, 1.14, -1.6, 0.78, 0.09, 2.6);
    this.addColliderLocal(-11.6, -11.0, 4.2, 6.6);
    this.addInteractable('store_shop', '[E] Comprar suprimentos', -10.4, 5.4, 1.8);

    // Mesa de troca / venda de peles e carne
    this.addBox(g, this.mats.wood, 0.2, 0.48, 2.1, 1.6, 0.96, 0.6);
    this.addBox(g, this.mats.brass, 0.2, 1.0, 2.1, 0.3, 0.08, 0.3);
    this.addColliderLocal(-11.6, -10.0, 8.8, 9.4);
    this.addInteractable('store_sell', '[E] Vender peles / carne', -10.8, 8.5, 1.7);
  }

  private buildInteriorSheriff(): void {
    const g = new THREE.Group();
    this.placeOnGround(g, 11, 7);
    this.group.add(g);

    // Mesa do xerife (sheriff atrás, x local +13.2)
    this.addBox(g, this.mats.darkWood, 1.0, 0.42, 0, 0.95, 0.84, 2.0);
    this.addBox(g, this.mats.plank, 1.0, 0.88, 0, 1.1, 0.08, 2.1);
    this.addBox(g, this.mats.paper, 0.9, 0.94, -0.3, 0.35, 0.02, 0.28);
    this.addColliderLocal(11.5, 12.5, 6.0, 8.0);
    this.addInteractable('sheriff_desk', '[E] Mesa do xerife (procurados / recompensa)', 11.0, 7.0, 1.8);

    // Cadeira e estante de arquivos
    this.addBox(g, this.mats.wood, 2.2, 0.5, -1.8, 0.55, 1.0, 1.1);
    this.addColliderLocal(12.9, 13.5, 4.7, 5.8);

    // Cartaz de procurado na parede norte (visor para o interior) e na fachada
    const posterMat = new THREE.MeshLambertMaterial({ map: this.makePosterTexture(), flatShading: true });
    const posterInside = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.04),
      [this.mats.paper, this.mats.paper, this.mats.paper, this.mats.paper, posterMat, this.mats.paper]);
    posterInside.position.set(-0.6, 1.7, -3.03);
    g.add(posterInside);

    const posterOutside = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, 0.6),
      [this.mats.paper, posterMat, this.mats.paper, this.mats.paper, this.mats.paper, this.mats.paper]);
    posterOutside.position.set(-3.6, 1.65, 1.8);
    g.add(posterOutside);
  }

  private buildInteriorStable(): void {
    const g = new THREE.Group();
    this.placeOnGround(g, 0, -19);
    this.group.add(g);

    // Curral de madeira na metade oeste (x local -4.2..-0.7, z -21.8..-18.0)
    const rail = (x: number, z: number, sx: number, sz: number) => {
      this.addBox(g, this.mats.wood, x, 0.75, z, sx, 0.12, sz);
      this.addBox(g, this.mats.wood, x, 1.35, z, sx, 0.12, sz);
      this.addColliderLocal(x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2);
      for (const dx of sx > sz ? [-sx / 2, sx / 2] : [0]) {
        for (const dz of sz > sx ? [-sz / 2, sz / 2] : [0]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), this.mats.darkWood);
          post.position.set(x + dx, 0.775, z + dz);
          g.add(post);
        }
      }
    };
    rail(-2.45, -21.8, 3.5, 0.14);
    rail(-2.45, -18.0, 3.5, 0.14);
    rail(-4.2, -19.9, 0.14, 3.8);
    rail(-0.7, -19.9, 0.14, 3.8);

    // Feno no curral
    this.addBox(g, this.mats.hay, -3.4, 0.3, -21.0, 1.0, 0.6, 1.2);

    // Bebedouro (lado leste do estábulo)
    this.buildTrough(2.6, -21.0);

    // Bancada de selaria / compra de cavalos
    this.addBox(g, this.mats.wood, 2.8, 0.5, 1.2, 1.2, 1.0, 0.6);
    this.addBox(g, this.mats.hay, 2.4, 1.15, 1.2, 0.4, 0.3, 0.4);
    this.addColliderLocal(2.2, 3.4, -17.8, -17.2);
    this.addInteractable('stable_buy', '[E] Comprar cavalo no estábulo', 1.8, -17.4, 2.0);
  }

  // ---------------------------------------------------------------------------
  // Elementos de cenário
  // ---------------------------------------------------------------------------

  private buildHitchingPost(lx: number, lz: number, rotation = 0): void {
    const g = new THREE.Group();
    for (const pz of [-0.8, 0.8]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.25, 5), this.mats.darkWood);
      post.position.set(0, 0.625, pz);
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.8, 5), this.mats.wood);
    bar.rotation.x = Math.PI / 2;
    bar.position.y = 1.1;
    g.add(bar);
    this.placeOnGround(g, lx, lz);
    g.rotation.y = rotation;
    this.group.add(g);
  }

  private buildLantern(lx: number, lz: number): void {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.5, 5), this.mats.darkWood);
    post.position.y = 1.25;
    g.add(post);
    const arm = this.addBox(g, this.mats.darkWood, 0.2, 2.42, 0, 0.45, 0.05, 0.05);
    arm.rotation.z = -0.12;
    this.addBox(g, this.mats.iron, 0.4, 2.25, 0, 0.16, 0.22, 0.16);
    this.addBox(g, this.mats.glass, 0.4, 2.23, 0, 0.1, 0.12, 0.1);
    const light = new THREE.PointLight(0xffc07a, 0.65, 8, 2);
    light.position.set(0.4, 2.24, 0);
    g.add(light);
    this.placeOnGround(g, lx, lz);
    this.group.add(g);
  }

  private buildBarrel(lx: number, lz: number): void {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.27, 0.78, 8), this.mats.wood);
    body.position.y = 0.39;
    g.add(body);
    for (const hy of [0.16, 0.62]) {
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 8), this.mats.darkIron);
      hoop.position.y = hy;
      g.add(hoop);
    }
    this.placeOnGround(g, lx, lz);
    this.group.add(g);
    this.addColliderLocal(lx - 0.3, lx + 0.3, lz - 0.3, lz + 0.3);
  }

  private buildCrates(lx: number, lz: number): void {
    const g = new THREE.Group();
    this.addBox(g, this.mats.wood, 0, 0.3, 0, 0.7, 0.6, 0.65);
    this.addBox(g, this.mats.darkWood, 0.1, 0.78, 0.05, 0.45, 0.36, 0.45);
    this.placeOnGround(g, lx, lz);
    g.rotation.y = 0.25;
    this.group.add(g);
    this.addColliderLocal(lx - 0.4, lx + 0.4, lz - 0.4, lz + 0.4);
  }

  private buildTrough(lx: number, lz: number): void {
    const g = new THREE.Group();
    this.addBox(g, this.mats.darkWood, 0, 0.28, 0, 1.9, 0.56, 0.7);
    this.addBox(g, this.mats.water, 0, 0.5, 0, 1.7, 0.06, 0.52);
    this.placeOnGround(g, lx, lz);
    this.group.add(g);
    this.addColliderLocal(lx - 0.95, lx + 0.95, lz - 0.35, lz + 0.35);
  }

  private buildWagon(lx: number, lz: number): void {
    const g = new THREE.Group();
    this.addBox(g, this.mats.wood, 0, 0.85, 0, 1.9, 0.45, 2.4);
    this.addBox(g, this.mats.plank, 0, 1.28, -1.1, 1.9, 0.75, 0.1);
    this.addBox(g, this.mats.plank, -0.9, 1.12, 0, 0.1, 0.45, 2.4);
    this.addBox(g, this.mats.plank, 0.9, 1.12, 0, 0.1, 0.45, 2.4);
    this.addBox(g, this.mats.hay, 0, 1.15, 0.3, 1.5, 0.3, 1.4);
    for (const wx of [-1.0, 1.0]) {
      for (const wz of [-0.8, 0.8]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 5, 10), this.mats.darkWood);
        wheel.rotation.y = Math.PI / 2;
        wheel.position.set(wx, 0.46, wz);
        g.add(wheel);
      }
    }
    this.addBox(g, this.mats.darkWood, -0.45, 0.65, 1.85, 0.1, 0.1, 1.5);
    this.addBox(g, this.mats.darkWood, 0.45, 0.65, 1.85, 0.1, 0.1, 1.5);
    this.placeOnGround(g, lx, lz);
    this.group.add(g);
    this.addColliderLocal(lx - 1.05, lx + 1.05, lz - 1.25, lz + 1.25);
  }

  // ---------------------------------------------------------------------------
  // Spawns de NPCs e cavalos (coordenadas mundo, Y = altura do terreno)
  // ---------------------------------------------------------------------------

  private buildSpawns(): TownSpawn {
    return {
      teller: this.spawnAt(-12.2, -6),
      guard: this.spawnAt(-13.2, -3.6),
      sheriff: this.spawnAt(13.2, 7.0),
      bartender: this.spawnAt(13.5, -6),
      merchant: this.spawnAt(-12.4, 5.4),
      stablehand: this.spawnAt(2.0, -19.4),
      townsfolk: [
        this.spawnAt(-1.8, -9.5),
        this.spawnAt(2.0, -3.0),
        this.spawnAt(-6.6, 3.0),
        this.spawnAt(6.6, 1.5),
      ],
      lawmen: [
        this.spawnAt(9.6, 4.8),
        this.spawnAt(9.6, 9.5),
        this.spawnAt(5.9, 7.0),
      ],
      horses: [
        this.spawnAt(5.7, -8.2),
        this.spawnAt(-5.7, 5.6),
        this.spawnAt(-5.6, -13.0),
        this.spawnAt(5.6, -13.0),
        this.spawnAt(-2.4, -19.8),
      ],
    };
  }
}
