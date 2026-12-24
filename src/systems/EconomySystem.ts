export type CrimeType =
  | 'horse_theft'
  | 'bank_robbery'
  | 'vault_robbery'
  | 'assault'
  | 'murder'
  | 'shooting_in_town';

export class EconomySystem {
  money = 35;
  bankBalance = 0;
  /** Reputation earned through honest trade, bounties and paying debts. */
  fame = 0;
  /** Reputation lost through crimes (independent of currently being wanted). */
  infamy = 0;
  bounty = 0;
  /** 0..5 wanted stars. */
  wantedLevel = 0;
  /** Heat points used to raise/lower wanted level. */
  heat = 0;
  crimes: Record<string, number> = {};
  lastCrimeAge = 999;
  robberyLoot = 0;

  addMoney(amount: number): void {
    this.money = Math.max(0, this.money + Math.round(amount));
    this.render();
  }

  spendMoney(amount: number): boolean {
    if (this.money < amount) return false;
    this.money -= Math.round(amount);
    this.render();
    return true;
  }

  addBounty(amount: number): void {
    this.bounty += Math.round(amount);
    this.render();
  }

  addFame(amount: number): void {
    this.fame = Math.max(0, this.fame + Math.round(amount));
    this.render();
  }

  addInfamy(amount: number): void {
    this.infamy = Math.max(0, this.infamy + Math.round(amount));
    this.render();
  }

  deposit(amount: number): number {
    const value = Math.min(this.money, Math.max(0, Math.round(amount)));
    if (value <= 0) return 0;
    this.money -= value;
    this.bankBalance += value;
    this.render();
    return value;
  }

  withdraw(amount: number): number {
    const value = Math.min(this.bankBalance, Math.max(0, Math.round(amount)));
    if (value <= 0) return 0;
    this.bankBalance -= value;
    this.money += value;
    this.render();
    return value;
  }

  commitCrime(type: CrimeType, witnessed: boolean, bountyValue = 0, disguised = false): void {
    this.crimes[type] = (this.crimes[type] ?? 0) + 1;
    this.lastCrimeAge = 0;
    if (disguised) {
      // Bandana hides identity: no bounty, no heat. Infamy still grows as a reputation mark.
      this.addInfamy(1);
      return;
    }
    this.addBounty(bountyValue);
    this.addInfamy(type === 'murder' || type === 'vault_robbery' ? 3 : 2);
    if (!witnessed) return;

    const heatGain: Record<CrimeType, number> = {
      horse_theft: 18,
      bank_robbery: 45,
      vault_robbery: 55,
      assault: 14,
      murder: 38,
      shooting_in_town: 10,
    };
    this.heat = Math.min(120, this.heat + (heatGain[type] ?? 10));
    this.syncWanted();
  }

  /** Called at robbery completion so the player can literally run away with the cash. */
  triggerAlarm(witnessed = true): void {
    if (!witnessed) return;
    this.heat = Math.max(this.heat, 50);
    this.syncWanted();
  }

  private syncWanted(): void {
    const level = Math.min(5, Math.ceil(this.heat / 22));
    if (level > this.wantedLevel) this.wantedLevel = level;
  }

  payBounty(): boolean {
    if (this.bounty <= 0) return false;
    if (!this.spendMoney(this.bounty)) return false;
    this.bounty = 0;
    this.heat = 0;
    this.wantedLevel = 0;
    this.render();
    return true;
  }

  clearWanted(reduceBounty = false): void {
    this.heat = 0;
    this.wantedLevel = 0;
    if (reduceBounty) this.bounty = 0;
    this.render();
  }

  /**
   * Wanted cools down when the law cannot see the player and they are away from town.
   * Returns true whenever the star level drops (so the engine can notify the player).
   */
  update(dt: number, lawSeeingPlayer: boolean, playerFarFromTown: boolean): boolean {
    this.lastCrimeAge += dt;
    if (lawSeeingPlayer || !playerFarFromTown) return false;
    if (this.wantedLevel <= 0 && this.heat <= 0) return false;

    this.heat = Math.max(0, this.heat - dt * 2.4);
    const nextLevel = Math.min(5, Math.ceil(this.heat / 22));
    if (nextLevel < this.wantedLevel) {
      this.wantedLevel = nextLevel;
      this.render();
      return true;
    }
    return false;
  }

  render(): void {
    const money = document.getElementById('status-money');
    if (money) money.textContent = `$${this.money}`;

    const wanted = document.getElementById('status-wanted');
    if (wanted) {
      const filled = '★'.repeat(this.wantedLevel);
      const empty = '☆'.repeat(5 - this.wantedLevel);
      wanted.textContent = this.wantedLevel > 0 ? `PROCURADO ${filled}${empty}` : '';
      wanted.classList.toggle('active', this.wantedLevel > 0);
    }

    const bounty = document.getElementById('status-bounty');
    if (bounty) {
      const rep = this.fame > 0 || this.infamy > 0
        ? ` • FAMA ${this.fame} / INFÂMIA ${this.infamy}` : '';
      bounty.textContent = (this.bounty > 0 ? `RECOMPENSA $${this.bounty}` : '') + rep;
      bounty.classList.toggle('visible', this.bounty > 0 || this.fame > 0 || this.infamy > 0);
    }
  }
}
