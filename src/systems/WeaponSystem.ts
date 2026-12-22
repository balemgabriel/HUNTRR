import type { Inventory, InventoryItemId } from './Inventory';

export type WeaponId = 'bow' | 'rifle';
export type BowAmmoId = 'arrow_wood' | 'arrow_broad' | 'arrow_light';
export type RifleAmmoId = 'round_standard' | 'round_soft' | 'round_fmj';
export type AmmoId = BowAmmoId | RifleAmmoId;

export interface AmmoDef {
  id: AmmoId;
  name: string;
  /** Short HUD label. */
  short: string;
  weapon: WeaponId;
  damageMul: number;
  speedMul: number;
  noiseMul: number;
  /** Base hide damage caused by the projectile itself (0 = clean). */
  peltPenalty: number;
  capacity: number;
  reloadSeconds: number;
  color: number;
  description: string;
}

export const AMMO_DEFS: Record<AmmoId, AmmoDef> = {
  arrow_wood: {
    id: 'arrow_wood',
    name: 'Flecha de madeira',
    short: 'MADEIRA',
    weapon: 'bow',
    damageMul: 1,
    speedMul: 1,
    noiseMul: 1,
    peltPenalty: 0,
    capacity: 1,
    reloadSeconds: 0.45,
    color: 0x9a7547,
    description: 'Equilibrada. Não danifica a pele.',
  },
  arrow_broad: {
    id: 'arrow_broad',
    name: 'Flecha ponta larga',
    short: 'PONTA LARGA',
    weapon: 'bow',
    damageMul: 1.4,
    speedMul: 0.88,
    noiseMul: 1.1,
    peltPenalty: 1,
    capacity: 1,
    reloadSeconds: 0.6,
    color: 0xb47643,
    description: 'Mais dano e abate fácil, mas rasga a pele.',
  },
  arrow_light: {
    id: 'arrow_light',
    name: 'Flecha leve',
    short: 'LEVE',
    weapon: 'bow',
    damageMul: 0.75,
    speedMul: 1.18,
    noiseMul: 0.5,
    peltPenalty: 0,
    capacity: 1,
    reloadSeconds: 0.35,
    color: 0xc9b58d,
    description: 'Rápida e silenciosa, porém fraca.',
  },
  round_standard: {
    id: 'round_standard',
    name: 'Cartucho .30',
    short: '.30',
    weapon: 'rifle',
    damageMul: 1,
    speedMul: 1,
    noiseMul: 1,
    peltPenalty: 1,
    capacity: 5,
    reloadSeconds: 1.9,
    color: 0xc9a86a,
    description: 'Cartucho comum. Potente, danifica a pele.',
  },
  round_soft: {
    id: 'round_soft',
    name: 'Cartucho ponta macia',
    short: 'MACIA',
    weapon: 'rifle',
    damageMul: 1.3,
    speedMul: 1,
    noiseMul: 1.12,
    peltPenalty: 2,
    capacity: 5,
    reloadSeconds: 2.1,
    color: 0xc87054,
    description: 'Muito letal, mas destrói a pele.',
  },
  round_fmj: {
    id: 'round_fmj',
    name: 'Cartucho encamisado',
    short: 'FMJ',
    weapon: 'rifle',
    damageMul: 1.1,
    speedMul: 1,
    noiseMul: 1,
    peltPenalty: 0,
    capacity: 5,
    reloadSeconds: 2.2,
    color: 0xd8d0b0,
    description: 'Penetração limpa. Preserva a pele.',
  },
};

interface ReloadState {
  active: boolean;
  progress: number;
  duration: number;
  weapon: WeaponId;
  target: AmmoId;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: number;
  noiseRadius: number;
  /** How much this weapon degrades hide quality (higher = worse for pelt). */
  peltDamage: number;
  /** Base condition loss per shot/use. */
  conditionLossPerShot: number;
  /** Projectile gravity (m/s^2). 0 = hitscan. */
  gravity: number;
  /** Muzzle/launch speed (for projectile weapons). */
  projectileSpeed: number;
  /** Max effective range hint (m). */
  range: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  bow: {
    id: 'bow',
    name: 'Arco de caça',
    damage: 55,
    noiseRadius: 8,
    peltDamage: 0,
    conditionLossPerShot: 0.8,
    gravity: 9.8,
    projectileSpeed: 42,
    range: 55,
  },
  rifle: {
    id: 'rifle',
    name: 'Rifle .30',
    damage: 100,
    noiseRadius: 120,
    peltDamage: 1,
    conditionLossPerShot: 1.6,
    gravity: 0,
    projectileSpeed: 0,
    range: 180,
  },
};

export class WeaponSystem {
  current: WeaponId = 'bow';
  condition: Record<WeaponId, number> = {
    bow: 100,
    rifle: 100,
  };

  /** Ammo the player wants to use for each weapon. */
  selectedAmmo: Record<WeaponId, AmmoId> = {
    bow: 'arrow_wood',
    rifle: 'round_standard',
  };

  /** Ammo actually nocked/loaded. Changing type unloads the old ammo. */
  loadedAmmo: Record<WeaponId, AmmoId | null> = {
    bow: null,
    rifle: null,
  };

  /** Rifle rounds currently in the magazine. */
  magazine = 0;

  /** Active nock/reload animation, when any. */
  reload: ReloadState | null = null;

  constructor(private readonly inventory: Inventory) {}

  get def(): WeaponDef {
    return WEAPONS[this.current];
  }

  get ammoDef(): AmmoDef | null {
    const id = this.loadedAmmo[this.current];
    return id ? AMMO_DEFS[id] : null;
  }

  get selectedAmmoDef(): AmmoDef {
    return AMMO_DEFS[this.selectedAmmo[this.current]];
  }

  get isReloading(): boolean {
    return this.reload !== null;
  }

  get reloadProgress(): number {
    return this.reload?.progress ?? 0;
  }

  hasLoadedAmmo(): boolean {
    if (this.current === 'bow') return this.loadedAmmo.bow !== null;
    return this.magazine > 0 && this.loadedAmmo.rifle !== null;
  }

  /** Returns false if weapon is too dirty/broken to use reliably. */
  canUse(): boolean {
    return this.condition[this.current] > 2;
  }

  canFire(): boolean {
    return this.canUse() && !this.isReloading && this.hasLoadedAmmo();
  }

  equip(id: WeaponId): void {
    if (this.current === id) return;
    this.cancelReload();
    this.current = id;
    this.render();
  }

  /** Cycle to the next ammo type that is in inventory or already loaded. */
  selectNextAmmo(): string | null {
    if (this.reload) return 'Aguarde a recarga/nock terminar.';
    const weapon = this.current;
    const options = this.availableAmmo(weapon);
    if (options.length === 0) {
      return 'Sem munição disponível para esta arma. Reabasteça na mesa de armas.';
    }
    const current = this.selectedAmmo[weapon];
    const index = options.indexOf(current);
    const next = options[(index + 1) % options.length];
    if (next === current) return 'Você já está usando a única munição disponível.';

    this.unloadCurrent();
    this.selectedAmmo[weapon] = next;
    const def = AMMO_DEFS[next];
    const reloadError = this.beginReload();
    this.render();
    const suffix = reloadError
      ? ` ${reloadError}`
      : ` ${weapon === 'bow' ? 'Nockando.' : 'Recarregando.'}`;
    return `Munição: ${def.name} (${def.short}) - ${def.description}${suffix}`;
  }

  /** Begin nock (bow) or magazine reload (rifle). Error message when impossible. */
  beginReload(): string | null {
    if (this.reload) return null;
    if (!this.canUse()) return 'Arma em péssimo estado. Limpe na mesa de armas do acampamento.';

    const weapon = this.current;
    const target = this.selectedAmmo[weapon];
    const def = AMMO_DEFS[target];

    if (weapon === 'bow') {
      if (this.loadedAmmo.bow) return null;
      if (!this.inventory.has(target, 1)) {
        return `Sem ${def.name.toLowerCase()}. Reabasteça na mesa de armas.`;
      }
      this.reload = {
        active: true,
        progress: 0,
        duration: def.reloadSeconds,
        weapon,
        target,
      };
      return null;
    }

    if (this.magazine > 0 && !this.loadedAmmo.rifle) this.loadedAmmo.rifle = target;
    if (this.loadedAmmo.rifle && this.loadedAmmo.rifle !== target) this.unloadCurrent();
    if (this.magazine >= def.capacity) return null;
    if (!this.inventory.has(target, 1)) {
      return `Sem ${def.name.toLowerCase()}. Reabasteça na mesa de armas.`;
    }
    this.reload = {
      active: true,
      progress: 0,
      duration: def.reloadSeconds,
      weapon,
      target,
    };
    return null;
  }

  /** Advance nock/reload. Returns a completion message, when any. */
  updateReload(dt: number): string | null {
    if (!this.reload) return null;
    this.reload.progress += dt / this.reload.duration;
    if (this.reload.progress < 1) return null;

    const { weapon, target } = this.reload;
    const def = AMMO_DEFS[target];
    let message = '';

    if (weapon === 'bow') {
      if (this.inventory.remove(target, 1)) {
        this.loadedAmmo.bow = target;
        message = `Flecha nockada: ${def.short}. Segure para puxar.`;
      } else {
        message = `Sem ${def.name.toLowerCase()} para nockar.`;
      }
    } else {
      const needed = def.capacity - this.magazine;
      const amount = Math.min(needed, this.inventory.get(target));
      if (amount > 0) {
        this.inventory.remove(target, amount);
        this.loadedAmmo.rifle = target;
        this.magazine += amount;
        message = `Rifle recarregado: ${this.magazine}/${def.capacity} ${def.short}.`;
      } else {
        message = `Sem ${def.name.toLowerCase()} para recarregar.`;
      }
    }

    this.reload = null;
    this.render();
    return message;
  }

  cancelReload(): void {
    if (!this.reload) return;
    this.reload = null;
    this.render();
  }

  /** Consume the loaded round/arrow and return its definition. */
  consumeShot(): AmmoDef | null {
    if (this.reload) return null;
    if (this.current === 'bow') {
      const id = this.loadedAmmo.bow;
      if (!id) return null;
      this.loadedAmmo.bow = null;
      this.render();
      return AMMO_DEFS[id];
    }

    const id = this.loadedAmmo.rifle;
    if (!id || this.magazine <= 0) return null;
    this.magazine -= 1;
    if (this.magazine <= 0) this.loadedAmmo.rifle = null;
    this.render();
    return AMMO_DEFS[id];
  }

  /** Apply wear after a shot. */
  applyShotWear(): void {
    const def = this.def;
    this.condition[this.current] = Math.max(0, this.condition[this.current] - def.conditionLossPerShot);
    this.render();
  }

  cleanCurrent(amount = 100): void {
    this.condition[this.current] = Math.min(100, this.condition[this.current] + amount);
    this.render();
  }

  /** Camp bench restock for the currently selected ammo type. */
  restockSelected(): string {
    const def = this.selectedAmmoDef;
    const amount = def.weapon === 'bow' ? 6 : 12;
    this.inventory.add(def.id, amount);
    this.render();
    return `+${amount} ${def.name.toLowerCase()}`;
  }

  conditionLabel(): string {
    const c = this.condition[this.current];
    if (c >= 80) return 'Limpa';
    if (c >= 45) return 'Suja';
    if (c >= 15) return 'Muito suja';
    return 'Precária';
  }

  ammoText(): string {
    const weapon = this.current;
    const selected = this.selectedAmmoDef;
    const reserve = this.inventory.get(selected.id);

    if (weapon === 'bow') {
      const loadedId = this.loadedAmmo.bow;
      const loaded = loadedId ? AMMO_DEFS[loadedId].short : '---';
      const count = loadedId ? 1 : 0;
      return `Flecha ${loaded} ${count}/1 • ${selected.short} x${reserve}`;
    }

    const capacity = AMMO_DEFS[selected.id].capacity;
    return `${selected.short} ${this.magazine}/${capacity} • reserva ${reserve}`;
  }

  render(extraStatus?: string): void {
    const weaponEl = document.getElementById('status-weapon');
    if (weaponEl) {
      const def = this.def;
      const c = Math.round(this.condition[this.current]);
      weaponEl.textContent = `${def.name} • ${c}% (${this.conditionLabel()})`;
    }

    const ammoEl = document.getElementById('status-ammo');
    if (ammoEl) {
      const extra = extraStatus ? ` • ${extraStatus}` : '';
      ammoEl.textContent = `${this.ammoText()}${extra}`;
    }

    const reloadEl = document.getElementById('status-reload');
    if (reloadEl) {
      if (this.reload) {
        const label = this.reload.weapon === 'bow' ? 'NOCKANDO' : 'RECARREGANDO';
        reloadEl.textContent = `${label} ${Math.round(this.reload.progress * 100)}%`;
        reloadEl.classList.add('visible');
      } else {
        reloadEl.textContent = '';
        reloadEl.classList.remove('visible');
      }
    }
  }

  private availableAmmo(weapon: WeaponId): AmmoId[] {
    const result: AmmoId[] = [];
    for (const def of Object.values(AMMO_DEFS)) {
      if (def.weapon !== weapon) continue;
      const inReserve = this.inventory.get(def.id as InventoryItemId) > 0;
      const isLoaded = this.loadedAmmo[weapon] === def.id;
      const isInMagazine = weapon === 'rifle' && this.magazine > 0 && isLoaded;
      if (inReserve || isLoaded || isInMagazine) result.push(def.id);
    }
    return result;
  }

  private unloadCurrent(): void {
    const weapon = this.current;
    const id = this.loadedAmmo[weapon];
    if (!id) return;

    if (weapon === 'bow') {
      this.inventory.add(id, 1);
      this.loadedAmmo.bow = null;
      return;
    }

    if (this.magazine > 0) this.inventory.add(id, this.magazine);
    this.magazine = 0;
    this.loadedAmmo.rifle = null;
  }
}
