export type WeaponId = 'bow' | 'rifle';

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

  get def(): WeaponDef {
    return WEAPONS[this.current];
  }

  equip(id: WeaponId): void {
    this.current = id;
    this.render();
  }

  /** Returns false if weapon is too dirty/broken to use reliably. */
  canUse(): boolean {
    return this.condition[this.current] > 2;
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

  conditionLabel(): string {
    const c = this.condition[this.current];
    if (c >= 80) return 'Limpa';
    if (c >= 45) return 'Suja';
    if (c >= 15) return 'Muito suja';
    return 'Precária';
  }

  render(): void {
    const el = document.getElementById('status-weapon');
    if (!el) return;
    const def = this.def;
    const c = Math.round(this.condition[this.current]);
    el.textContent = `${def.name} • ${c}% (${this.conditionLabel()})`;
  }
}
