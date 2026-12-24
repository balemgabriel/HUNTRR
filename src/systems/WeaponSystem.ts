import type { Inventory, InventoryItemId } from './Inventory';

export type WeaponBase = 'bow' | 'rifle' | 'revolver' | 'dagger' | 'lasso';
export type WeaponId =
  | 'bow' | 'bow_recurve'
  | 'rifle' | 'rifle_buffalo'
  | 'revolver' | 'revolver_dueller'
  | 'dagger' | 'lasso';
export type BowAmmoId = 'arrow_wood' | 'arrow_broad' | 'arrow_light';
export type RifleAmmoId = 'round_standard' | 'round_soft' | 'round_fmj';
export type RevolverAmmoId = 'round_revolver';
export type AmmoId = BowAmmoId | RifleAmmoId | RevolverAmmoId;

export interface AmmoDef {
  id: AmmoId;
  name: string;
  /** Short HUD label. */
  short: string;
  weapon: WeaponBase;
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
  round_revolver: {
    id: 'round_revolver',
    name: 'Cartucho .38',
    short: '.38',
    weapon: 'revolver',
    damageMul: 1,
    speedMul: 1,
    noiseMul: 0.85,
    peltPenalty: 1,
    capacity: 6,
    reloadSeconds: 1.5,
    color: 0xd9b26a,
    description: 'Rápido e letal a curta distância.',
  },
};

export interface WeaponDef {
  id: WeaponId;
  base: WeaponBase;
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
  /** Minimum seconds between shots (controls fire rate). */
  fireCooldown: number;
  /** Cylinder / magazine capacity (firearms). */
  capacity: number;
  /** Multiplier on ammo reload time. */
  reloadMul: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  bow: {
    id: 'bow', base: 'bow', name: 'Arco de caça',
    damage: 55, noiseRadius: 8, peltDamage: 0, conditionLossPerShot: 0.8,
    gravity: 9.8, projectileSpeed: 42, range: 55, fireCooldown: 0.35, capacity: 1, reloadMul: 1,
  },
  bow_recurve: {
    id: 'bow_recurve', base: 'bow', name: 'Arco recurvo',
    damage: 78, noiseRadius: 9, peltDamage: 0, conditionLossPerShot: 0.9,
    gravity: 9.8, projectileSpeed: 52, range: 70, fireCooldown: 0.3, capacity: 1, reloadMul: 0.9,
  },
  rifle: {
    id: 'rifle', base: 'rifle', name: 'Rifle .30',
    damage: 100, noiseRadius: 120, peltDamage: 1, conditionLossPerShot: 1.6,
    gravity: 0, projectileSpeed: 0, range: 180, fireCooldown: 0.85, capacity: 5, reloadMul: 1,
  },
  rifle_buffalo: {
    id: 'rifle_buffalo', base: 'rifle', name: 'Rifle Buffalo .50',
    damage: 185, noiseRadius: 150, peltDamage: 2, conditionLossPerShot: 2.1,
    gravity: 0, projectileSpeed: 0, range: 220, fireCooldown: 1.35, capacity: 3, reloadMul: 1.25,
  },
  revolver: {
    id: 'revolver', base: 'revolver', name: 'Revólver .38',
    damage: 62, noiseRadius: 85, peltDamage: 1, conditionLossPerShot: 1.1,
    gravity: 0, projectileSpeed: 0, range: 90, fireCooldown: 0.42, capacity: 6, reloadMul: 1,
  },
  revolver_dueller: {
    id: 'revolver_dueller', base: 'revolver', name: 'Revólver de Duelo',
    damage: 58, noiseRadius: 78, peltDamage: 1, conditionLossPerShot: 1.0,
    gravity: 0, projectileSpeed: 0, range: 85, fireCooldown: 0.16, capacity: 8, reloadMul: 0.8,
  },
  dagger: {
    id: 'dagger', base: 'dagger', name: 'Adaga',
    damage: 48, noiseRadius: 2, peltDamage: 0, conditionLossPerShot: 0.3,
    gravity: 0, projectileSpeed: 0, range: 2.4, fireCooldown: 0.45, capacity: 0, reloadMul: 1,
  },
  lasso: {
    id: 'lasso', base: 'lasso', name: 'Laço',
    damage: 0, noiseRadius: 4, peltDamage: 0, conditionLossPerShot: 0.2,
    gravity: 0, projectileSpeed: 0, range: 10, fireCooldown: 0.7, capacity: 0, reloadMul: 1,
  },
};

interface ReloadState {
  active: true;
  progress: number;
  duration: number;
  weapon: WeaponBase;
  target: AmmoId;
}

export class WeaponSystem {
  current: WeaponId = 'bow';
  condition: Record<WeaponId, number> = {
    bow: 100, bow_recurve: 100,
    rifle: 100, rifle_buffalo: 100,
    revolver: 100, revolver_dueller: 100,
    dagger: 100, lasso: 100,
  };

  /** Upgrades unlocked through shops. */
  owned: Set<WeaponId> = new Set(['bow', 'bow_recurve', 'rifle', 'rifle_buffalo', 'revolver', 'revolver_dueller', 'dagger', 'lasso']);
  /** Selected variant for each weapon slot. */
  activeVariant: Record<WeaponBase, WeaponId> = {
    bow: 'bow', rifle: 'rifle', revolver: 'revolver', dagger: 'dagger', lasso: 'lasso',
  };

  /** Ammo the player wants to use for each weapon slot. */
  selectedAmmo: Record<WeaponBase, AmmoId> = {
    bow: 'arrow_wood',
    rifle: 'round_standard',
    revolver: 'round_revolver',
    dagger: 'round_revolver',
    lasso: 'round_revolver',
  };

  /** Ammo actually nocked/loaded. Changing type unloads the old ammo. */
  loadedAmmo: Record<WeaponBase, AmmoId | null> = {
    bow: null,
    rifle: null,
    revolver: null,
    dagger: null,
    lasso: null,
  };

  /** Rifle rounds currently in the magazine. */
  magazine = 0;
  /** Revolver rounds currently in the cylinder. */
  revolverMagazine = 0;

  /** Active nock/reload animation, when any. */
  reload: ReloadState | null = null;

  constructor(private readonly inventory: Inventory) {}

  get def(): WeaponDef {
    return WEAPONS[this.current];
  }

  get base(): WeaponBase {
    return WEAPONS[this.current].base;
  }

  get ammoDef(): AmmoDef | null {
    const id = this.loadedAmmo[this.base];
    return id ? AMMO_DEFS[id] : null;
  }

  get selectedAmmoDef(): AmmoDef {
    return AMMO_DEFS[this.selectedAmmo[this.base]];
  }

  get isReloading(): boolean {
    return this.reload !== null;
  }

  get reloadProgress(): number {
    return this.reload?.progress ?? 0;
  }

  get isTool(): boolean {
    return this.base === 'dagger' || this.base === 'lasso';
  }

  hasLoadedAmmo(): boolean {
    if (this.base === 'bow') return this.loadedAmmo.bow !== null;
    if (this.base === 'rifle') return this.magazine > 0 && this.loadedAmmo.rifle !== null;
    if (this.base === 'revolver') return this.revolverMagazine > 0 && this.loadedAmmo.revolver !== null;
    return true; // dagger / lasso
  }

  /** Returns false if weapon is too dirty/broken to use reliably. */
  canUse(): boolean {
    return this.condition[this.current] > 2;
  }

  canFire(): boolean {
    return this.canUse() && !this.isReloading && this.hasLoadedAmmo();
  }

  /** Equip a weapon slot, respecting the selected variant. */
  equip(base: WeaponBase): void {
    const id = this.activeVariant[base];
    if (this.current === id) return;
    this.cancelReload();
    this.current = id;
    this.render();
  }

  /** Switch between owned variants of the currently equipped slot ([X]). */
  cycleVariant(): string | null {
    const base = this.base;
    const variants = (Object.values(WEAPONS) as WeaponDef[]).filter(
      (d) => d.base === base && this.owned.has(d.id),
    );
    if (variants.length <= 1) return `Esta arma não tem variantes alternativas.`;
    const idx = variants.findIndex((d) => d.id === this.current);
    const next = variants[(idx + 1) % variants.length];
    this.selectVariant(next.id);
    return `Variante: ${next.name} (dano ${next.damage}, cadência ${(1 / next.fireCooldown).toFixed(1)} tiro/s).`;
  }

  selectVariant(id: WeaponId): void {
    if (!this.owned.has(id)) return;
    const def = WEAPONS[id];
    this.activeVariant[def.base] = id;
    this.current = id;
    // Clamp magazine if switching to a smaller cylinder/magazine
    if (def.base === 'rifle') this.magazine = Math.min(this.magazine, def.capacity);
    if (def.base === 'revolver') this.revolverMagazine = Math.min(this.revolverMagazine, def.capacity);
    this.render();
  }

  /** Cycle to the next ammo type that is in inventory or already loaded. */
  selectNextAmmo(): string | null {
    if (this.reload) return 'Aguarde a recarga/nock terminar.';
    const base = this.base;
    const options = this.availableAmmo(base);
    if (options.length === 0) {
      return 'Sem munição disponível para esta arma. Reabasteça na mesa de armas.';
    }
    const current = this.selectedAmmo[base];
    const index = options.indexOf(current);
    const next = options[(index + 1) % options.length];
    if (next === current) return 'Você já está usando a única munição disponível.';

    this.unloadCurrent();
    this.selectedAmmo[base] = next;
    const def = AMMO_DEFS[next];
    const reloadError = this.beginReload();
    this.render();
    const suffix = reloadError
      ? ` ${reloadError}`
      : ` ${base === 'bow' ? 'Nockando.' : 'Recarregando.'}`;
    return `Munição: ${def.name} (${def.short}) - ${def.description}${suffix}`;
  }

  /** Begin nock (bow) or magazine reload (rifle/revolver). Error message when impossible. */
  beginReload(): string | null {
    if (this.reload) return null;
    if (!this.canUse()) return 'Arma em péssimo estado. Limpe na mesa de armas do acampamento.';

    const base = this.base;
    const target = this.selectedAmmo[base];
    const def = AMMO_DEFS[target];

    if (this.isTool) return null;

    if (base === 'bow') {
      if (this.loadedAmmo.bow) return null;
      if (!this.inventory.has(target, 1)) {
        return `Sem ${def.name.toLowerCase()}. Reabasteça na mesa de armas.`;
      }
      this.reload = {
        active: true,
        progress: 0,
        duration: def.reloadSeconds * this.def.reloadMul,
        weapon: base,
        target,
      };
      return null;
    }

    const isRevolver = base === 'revolver';
    const mag = isRevolver ? this.revolverMagazine : this.magazine;
    if (mag > 0 && !this.loadedAmmo[base]) this.loadedAmmo[base] = target;
    if (this.loadedAmmo[base] && this.loadedAmmo[base] !== target) this.unloadCurrent();
    if (mag >= this.def.capacity) return null;
    if (!this.inventory.has(target, 1)) {
      return `Sem ${def.name.toLowerCase()}. Reabasteça na mesa de armas.`;
    }
    this.reload = {
      active: true,
      progress: 0,
      duration: def.reloadSeconds * this.def.reloadMul,
      weapon: base,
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
      const isRevolver = weapon === 'revolver';
      const capacity = WEAPONS[this.activeVariant[weapon]].capacity;
      const currentMag = isRevolver ? this.revolverMagazine : this.magazine;
      const needed = capacity - currentMag;
      const amount = Math.min(needed, this.inventory.get(target));
      if (amount > 0) {
        this.inventory.remove(target, amount);
        this.loadedAmmo[weapon] = target;
        if (isRevolver) this.revolverMagazine += amount;
        else this.magazine += amount;
        const nextMag = isRevolver ? this.revolverMagazine : this.magazine;
        message = `${isRevolver ? 'Revólver' : 'Rifle'} recarregado: ${nextMag}/${capacity} ${def.short}.`;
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
    const base = this.base;
    if (base === 'bow') {
      const id = this.loadedAmmo.bow;
      if (!id) return null;
      this.loadedAmmo.bow = null;
      this.render();
      return AMMO_DEFS[id];
    }

    const id = this.loadedAmmo[base];
    if (!id) return null;
    if (base === 'revolver') {
      if (this.revolverMagazine <= 0) return null;
      this.revolverMagazine -= 1;
      if (this.revolverMagazine <= 0) this.loadedAmmo.revolver = null;
      this.render();
      return AMMO_DEFS[id];
    }
    if (this.magazine <= 0) return null;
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
    const base = this.base;
    const selected = this.selectedAmmoDef;
    const reserve = this.inventory.get(selected.id);

    if (base === 'bow') {
      const loadedId = this.loadedAmmo.bow;
      const loaded = loadedId ? AMMO_DEFS[loadedId].short : '---';
      const count = loadedId ? 1 : 0;
      return `Flecha ${loaded} ${count}/1 • ${selected.short} x${reserve}`;
    }

    if (base === 'dagger') return 'CORPO A CORPO • silenciosa';
    if (base === 'lasso') return 'ALCANCE 10M • captura';

    const capacity = this.def.capacity;
    const current = base === 'revolver' ? this.revolverMagazine : this.magazine;
    return `${selected.short} ${current}/${capacity} • reserva ${reserve}`;
  }

  /** Compact text for the minimal weapon HUD (#weapon-hud-ammo). */
  hudAmmoText(): string {
    const base = this.base;
    const selected = this.selectedAmmoDef;
    const reserve = this.inventory.get(selected.id);

    if (base === 'bow') {
      const loadedId = this.loadedAmmo.bow;
      const loaded = loadedId ? AMMO_DEFS[loadedId].short : '---';
      const count = loadedId ? 1 : 0;
      return `FLECHA ${loaded} ${count}/1 • ${reserve}`;
    }

    if (base === 'dagger') return 'ADAGA • SILENCIOSA';
    if (base === 'lasso') return 'LAÇO • 10M';

    const capacity = this.def.capacity;
    const current = base === 'revolver' ? this.revolverMagazine : this.magazine;
    return `${selected.short} ${current}/${capacity} • ${reserve}`;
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
        const label = this.reload.weapon === 'bow' ? 'NOCKANDO'
          : this.reload.weapon === 'revolver' ? 'RECARREGANDO CILINDRO' : 'RECARREGANDO';
        reloadEl.textContent = `${label} ${Math.round(this.reload.progress * 100)}%`;
        reloadEl.classList.add('visible');
      } else {
        reloadEl.textContent = '';
        reloadEl.classList.remove('visible');
      }
    }
  }

  private availableAmmo(base: WeaponBase): AmmoId[] {
    const result: AmmoId[] = [];
    for (const def of Object.values(AMMO_DEFS)) {
      if (def.weapon !== base) continue;
      const inReserve = this.inventory.get(def.id as InventoryItemId) > 0;
      const isLoaded = this.loadedAmmo[base] === def.id;
      const isInMagazine = base !== 'bow' && (base === 'revolver' ? this.revolverMagazine : this.magazine) > 0 && isLoaded;
      if (inReserve || isLoaded || isInMagazine) result.push(def.id);
    }
    return result;
  }

  private unloadCurrent(): void {
    const base = this.base;
    const id = this.loadedAmmo[base];
    if (!id) return;

    if (base === 'bow') {
      this.inventory.add(id, 1);
      this.loadedAmmo.bow = null;
      return;
    }

    if (base === 'revolver') {
      if (this.revolverMagazine > 0) this.inventory.add(id, this.revolverMagazine);
      this.revolverMagazine = 0;
      this.loadedAmmo.revolver = null;
      return;
    }

    if (this.magazine > 0) this.inventory.add(id, this.magazine);
    this.magazine = 0;
    this.loadedAmmo.rifle = null;
  }
}
