import * as THREE from 'three';
import type { InventoryItemId } from './Inventory';

export type SettlementId = 'red_rock' | 'pine_hollow' | 'fort_mesa';

export type TradeItemId =
  | 'medicine' | 'bandana' | 'round_revolver' | 'round_standard'
  | 'pelt_deer' | 'pelt_moose' | 'pelt_rabbit' | 'meat_cooked'
  | 'gold_bar' | 'arrow_wood';

export interface Settlement {
  id: SettlementId;
  name: string;
  x: number;
  z: number;
  /** Multiplier applied to base prices (high = expensive to buy, lucrative to sell). */
  priceMul: Partial<Record<TradeItemId, number>>;
  stock: Record<TradeItemId, number>;
}

export interface TradeCaravan {
  id: number;
  name: string;
  group: THREE.Group;
  route: SettlementId[];
  routeIndex: number;
  cargo: TradeItemId[];
  pause: number;
  speed: number;
  from: SettlementId;
  to: SettlementId;
}

const TRADE_ITEMS: TradeItemId[] = [
  'medicine', 'bandana', 'round_revolver', 'round_standard',
  'pelt_deer', 'pelt_moose', 'pelt_rabbit', 'meat_cooked',
  'gold_bar', 'arrow_wood',
];

export const TRADE_BASE_PRICE: Record<TradeItemId, number> = {
  medicine: 22,
  bandana: 18,
  round_revolver: 1,
  round_standard: 1,
  pelt_deer: 22,
  pelt_moose: 40,
  pelt_rabbit: 6,
  meat_cooked: 6,
  gold_bar: 160,
  arrow_wood: 1,
};

export const ITEM_LABEL: Record<TradeItemId, string> = {
  medicine: 'Remédio',
  bandana: 'Bandana',
  round_revolver: 'Cartucho .38',
  round_standard: 'Cartucho .30',
  pelt_deer: 'Pele de cervo',
  pelt_moose: 'Pele de alce',
  pelt_rabbit: 'Pele de coelho',
  meat_cooked: 'Carne assada',
  gold_bar: 'Barra de ouro',
  arrow_wood: 'Flecha de madeira',
};

const DEFAULT_MUL = 1;
const BASE_STOCK = 10;

function makeStock(): Record<TradeItemId, number> {
  const stock = {} as Record<TradeItemId, number>;
  for (const id of TRADE_ITEMS) stock[id] = BASE_STOCK;
  return stock;
}

const MAT = {
  wood: new THREE.MeshLambertMaterial({ color: 0x6f4a2d, flatShading: true }),
  darkWood: new THREE.MeshLambertMaterial({ color: 0x4a2f1b, flatShading: true }),
  canvas: new THREE.MeshLambertMaterial({ color: 0xd6c39a, flatShading: true }),
  iron: new THREE.MeshLambertMaterial({ color: 0x555555, flatShading: true }),
  horse: new THREE.MeshLambertMaterial({ color: 0x6b442a, flatShading: true }),
  coat: new THREE.MeshLambertMaterial({ color: 0x4e5d3f, flatShading: true }),
  skin: new THREE.MeshLambertMaterial({ color: 0xc9a07a, flatShading: true }),
  hat: new THREE.MeshLambertMaterial({ color: 0x33281e, flatShading: true }),
};

/** Regional prices, supply/demand drift and caravans moving goods between settlements. */
export class TradeSystem {
  readonly settlements: Record<SettlementId, Settlement> = {
    red_rock: {
      id: 'red_rock',
      name: 'Red Rock (povoado)',
      x: 62,
      z: -52,
      // Manufactured goods are expensive; local pelts are cheap.
      priceMul: {
        medicine: 2.2, bandana: 1.9, round_revolver: 1.35, round_standard: 1.2,
        pelt_deer: 0.65, pelt_moose: 0.7, pelt_rabbit: 0.6, meat_cooked: 0.75,
        gold_bar: 0.95, arrow_wood: 1.3,
      },
      stock: makeStock(),
    },
    pine_hollow: {
      id: 'pine_hollow',
      name: 'Pine Hollow (acampamento)',
      x: -6,
      z: 4,
      priceMul: {
        medicine: 1.85, bandana: 1.6, round_revolver: 1.7, round_standard: 1.6,
        pelt_deer: 1.45, pelt_moose: 1.5, pelt_rabbit: 1.35, meat_cooked: 1.4,
        gold_bar: 1.1, arrow_wood: 0.8,
      },
      stock: makeStock(),
    },
    fort_mesa: {
      id: 'fort_mesa',
      name: 'Fort Mesa (posto avançado)',
      x: -82,
      z: 62,
      // Cheap medicine/ammo, top dollar for furs and gold.
      priceMul: {
        medicine: 0.65, bandana: 0.75, round_revolver: 0.7, round_standard: 0.75,
        pelt_deer: 2.1, pelt_moose: 2.0, pelt_rabbit: 1.9, meat_cooked: 1.8,
        gold_bar: 1.35, arrow_wood: 0.7,
      },
      stock: makeStock(),
    },
  };

  readonly caravans: TradeCaravan[] = [];
  private readonly outpost = new THREE.Group();

  constructor(
    getGroundHeight: (x: number, z: number) => number,
    private readonly reputation: () => { fame: number; infamy: number },
  ) {
    this.buildOutpost(getGroundHeight);

    const plans: Array<{ name: string; route: SettlementId[]; cargo: TradeItemId[]; startIndex: number }> = [
      {
        name: 'Caravana de Remédios',
        route: ['red_rock', 'fort_mesa', 'pine_hollow'],
        cargo: ['medicine', 'bandana', 'round_revolver'],
        startIndex: 0,
      },
      {
        name: 'Caravana de Peles',
        route: ['fort_mesa', 'red_rock', 'pine_hollow'],
        cargo: ['pelt_deer', 'pelt_moose', 'gold_bar'],
        startIndex: 1,
      },
      {
        name: 'Caravana de Suprimentos',
        route: ['pine_hollow', 'red_rock', 'fort_mesa'],
        cargo: ['meat_cooked', 'arrow_wood', 'round_standard'],
        startIndex: 2,
      },
    ];

    plans.forEach((plan, i) => {
      const group = this.buildWagon();
      const from = this.settlements[plan.route[plan.startIndex]];
      // Offset each caravan slightly so they don't overlap at town.
      const x = from.x + (i - 1) * 4;
      const z = from.z + (i - 1) * 3;
      group.position.set(x, getGroundHeight(x, z), z);
      this.caravans.push({
        id: i + 1,
        name: plan.name,
        group,
        route: plan.route,
        routeIndex: plan.startIndex,
        cargo: plan.cargo,
        pause: 2 + i * 2,
        speed: 3.2 + i * 0.35,
        from: plan.route[plan.startIndex],
        to: plan.route[(plan.startIndex + 1) % plan.route.length],
      });
    });
  }

  get group(): THREE.Group {
    return this.outpost;
  }

  /** Reputation modifies prices: fame earns a discount, infamy draws a markup. */
  private reputationMul(): number {
    const { fame, infamy } = this.reputation();
    return 1 - Math.min(0.15, fame * 0.01) + Math.min(0.25, infamy * 0.015);
  }

  private scarcity(settlement: Settlement, item: TradeItemId): number {
    const stock = settlement.stock[item] ?? BASE_STOCK;
    return THREE.MathUtils.clamp(1.4 - stock / 20, 0.6, 1.6);
  }

  /** Price the trader charges for one unit of `item` at a settlement. */
  buyPrice(settlementId: SettlementId, item: TradeItemId): number {
    const s = this.settlements[settlementId];
    const mul = s.priceMul[item] ?? DEFAULT_MUL;
    return Math.max(1, Math.round(TRADE_BASE_PRICE[item] * mul * this.scarcity(s, item) * this.reputationMul()));
  }

  /** Price the trader pays for one unit of `item` at a settlement. */
  sellPrice(settlementId: SettlementId, item: TradeItemId): number {
    return Math.max(1, Math.floor(this.buyPrice(settlementId, item) * 0.85));
  }

  /** Adjust stock after a transaction so prices react to supply and demand. */
  recordBuy(settlementId: SettlementId, item: TradeItemId, amount: number): void {
    const s = this.settlements[settlementId];
    s.stock[item] = Math.max(0, (s.stock[item] ?? BASE_STOCK) - amount);
  }

  recordSell(settlementId: SettlementId, item: TradeItemId, amount: number): void {
    const s = this.settlements[settlementId];
    s.stock[item] = Math.min(30, (s.stock[item] ?? BASE_STOCK) + amount);
  }

  /** Caravan prices blend origin/destination scarcity, with a discount on its own cargo. */
  caravanPrice(caravan: TradeCaravan, item: TradeItemId, buying: boolean): number {
    const a = this.settlements[caravan.from];
    const b = this.settlements[caravan.to];
    const mul = ((a.priceMul[item] ?? DEFAULT_MUL) + (b.priceMul[item] ?? DEFAULT_MUL)) / 2;
    const stock = (a.stock[item] + b.stock[item]) / 2;
    const scarcity = THREE.MathUtils.clamp(1.4 - stock / 20, 0.6, 1.6);
    const cargoBonus = caravan.cargo.includes(item) ? 0.85 : 1;
    const price = TRADE_BASE_PRICE[item] * mul * scarcity * this.reputationMul() * cargoBonus;
    return buying ? Math.max(1, Math.round(price)) : Math.max(1, Math.floor(price * 0.85));
  }

  getNearestSettlement(pos: THREE.Vector3, radius = 30): SettlementId | null {
    let best: SettlementId | null = null;
    let bestDist = radius;
    for (const s of Object.values(this.settlements)) {
      const d = Math.hypot(pos.x - s.x, pos.z - s.z);
      if (d < bestDist) { best = s.id; bestDist = d; }
    }
    return best;
  }

  getNearbyCaravan(pos: THREE.Vector3, radius = 3.4): TradeCaravan | null {
    let best: TradeCaravan | null = null;
    let bestDist = radius;
    for (const c of this.caravans) {
      const d = Math.hypot(pos.x - c.group.position.x, pos.z - c.group.position.z);
      if (d < bestDist) { best = c; bestDist = d; }
    }
    return best;
  }

  update(dt: number, getGroundHeight: (x: number, z: number) => number): void {
    // Mean reversion of local supply
    for (const s of Object.values(this.settlements)) {
      for (const id of TRADE_ITEMS) {
        s.stock[id] += (BASE_STOCK - s.stock[id]) * Math.min(1, dt * 0.006);
      }
    }

    for (const c of this.caravans) {
      if (c.pause > 0) {
        c.pause -= dt;
        continue;
      }
      const targetId = c.route[c.routeIndex];
      const target = this.settlements[targetId];
      const p = c.group.position;
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.5) {
        c.from = targetId;
        c.routeIndex = (c.routeIndex + 1) % c.route.length;
        c.to = c.route[c.routeIndex];
        c.pause = 5;
        // Restock cargo at the settlement
        for (const item of c.cargo) {
          this.settlements[c.from].stock[item] = Math.max(1, this.settlements[c.from].stock[item] - 0.5);
        }
        continue;
      }
      const step = Math.min(dist, c.speed * dt);
      p.x += (dx / dist) * step;
      p.z += (dz / dist) * step;
      p.y = getGroundHeight(p.x, p.z);
      const desired = Math.atan2(dx, dz);
      c.group.rotation.y = lerpAngle(c.group.rotation.y, desired, 1 - Math.exp(-3 * dt));
    }
  }

  private buildWagon(): THREE.Group {
    const g = new THREE.Group();

    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, 2.7), MAT.wood);
    bed.position.y = 0.85;
    g.add(bed);
    const sideGeo = new THREE.BoxGeometry(0.1, 0.6, 2.7);
    const left = new THREE.Mesh(sideGeo, MAT.darkWood); left.position.set(-0.8, 1.2, 0); g.add(left);
    const right = new THREE.Mesh(sideGeo, MAT.darkWood); right.position.set(0.8, 1.2, 0); g.add(right);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 0.1), MAT.darkWood); back.position.set(0, 1.2, 1.3); g.add(back);

    // Canvas cover (arched low-poly)
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 2.4, 7, 1, true, 0, Math.PI), MAT.canvas);
    cover.rotation.z = Math.PI / 2;
    cover.rotation.y = Math.PI / 2;
    cover.position.set(0, 1.45, -0.05);
    g.add(cover);

    for (const [wx, wz] of [[-0.98, -0.9], [0.98, -0.9], [-0.98, 0.9], [0.98, 0.9]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 10), MAT.darkWood);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.5, wz);
      g.add(wheel);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 10), MAT.iron);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(wx, 0.5, wz);
      g.add(rim);
    }

    // Shafts + draft horse in front (-Z)
    for (const sx of [-0.45, 0.45]) {
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.0), MAT.darkWood);
      shaft.position.set(sx, 0.85, -2.2);
      g.add(shaft);
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.65, 1.55), MAT.horse);
    body.position.set(0, 1.1, -3.0);
    g.add(body);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.75, 0.35), MAT.horse);
    neck.position.set(0, 1.55, -3.7);
    neck.rotation.x = -0.35;
    g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.65), MAT.horse);
    head.position.set(0, 1.82, -4.1);
    g.add(head);
    for (const [lx, lz] of [[-0.25, -3.55], [0.25, -3.55], [-0.25, -2.45], [0.25, -2.45]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.14), MAT.horse);
      leg.position.set(lx, 0.4, lz);
      g.add(leg);
    }

    // Driver on the bench
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.28), MAT.coat);
    torso.position.set(0, 1.5, 0.85);
    g.add(torso);
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), MAT.skin);
    headMesh.position.set(0, 1.95, 0.85);
    g.add(headMesh);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 8), MAT.hat);
    brim.position.set(0, 2.12, 0.85);
    g.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.22, 8), MAT.hat);
    crown.position.set(0, 2.24, 0.85);
    g.add(crown);

    return g;
  }

  private buildOutpost(getGroundHeight: (x: number, z: number) => number): void {
    const s = this.settlements.fort_mesa;
    const y = getGroundHeight(s.x, s.z);
    this.outpost.position.set(s.x, y, s.z);

    // Trading post cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(6, 3.4, 5), MAT.wood);
    cabin.position.set(0, 1.7, -2);
    this.outpost.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.25, 5.6), MAT.darkWood);
    roof.position.set(0, 3.55, -2);
    this.outpost.add(roof);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 2.0), MAT.canvas);
    awning.position.set(0, 2.6, 1.2);
    awning.rotation.x = 0.2;
    this.outpost.add(awning);
    for (const px of [-2.6, 2.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.18), MAT.darkWood);
      post.position.set(px, 1.3, 2.0);
      this.outpost.add(post);
    }
    const sign = this.signTexture('FORT MESA', '#3a2414', '#f0d488');
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.0), new THREE.MeshLambertMaterial({ map: sign }));
    signMesh.position.set(0, 3.9, 0.56);
    this.outpost.add(signMesh);

    // Crates and barrels
    for (const [cx, cz] of [[-3.6, 1.4], [-3.6, 2.3], [3.5, 1.6]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), MAT.darkWood);
      crate.position.set(cx, 0.4, cz);
      this.outpost.add(crate);
    }
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 8), MAT.wood);
    barrel.position.set(3.7, 0.45, 2.6);
    this.outpost.add(barrel);

    // Palisade posts
    for (let i = -4; i <= 4; i++) {
      if (Math.abs(i) <= 1) continue;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.2, 6), MAT.darkWood);
      p.position.set(i * 1.4, 1.1, 4.2);
      this.outpost.add(p);
    }
  }

  private signTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = fg;
    ctx.font = 'bold 28px Courier New';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** Convenience for entering pack sizes in trade dialogues. */
export const TRADE_PACK: Partial<Record<TradeItemId, number>> = {
  round_revolver: 12,
  round_standard: 10,
  arrow_wood: 8,
};

export function tradeItemIdFromInventory(id: InventoryItemId): TradeItemId | null {
  return TRADE_ITEMS.includes(id as TradeItemId) ? (id as TradeItemId) : null;
}
