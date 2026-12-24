export type Vocation = 'bounty_hunter' | 'hunter' | 'trader';

export interface VocationConfig {
  id: Vocation;
  name: string;
  /** Spawn point chosen by the vocation. */
  spawn: { x: number; z: number };
  money: number;
  weapons: Array<'bow' | 'rifle' | 'revolver' | 'dagger' | 'lasso'>;
  equipped: 'bow' | 'rifle' | 'revolver' | 'dagger' | 'lasso';
  items: Array<{ id: import('./Inventory').InventoryItemId; amount: number }>;
  /** Bow/rifle preloaded rounds. */
  preload: { bow?: number; rifle?: number; revolver?: number };
  /** Starts with a cart near spawn. */
  cart: boolean;
  /** Starts with a saddled horse near spawn. */
  horse: boolean;
  /** Starts with a horse thief/outlaw wanted target nearby. */
  outlawNearby: boolean;
}

export const VOCATIONS: Record<Vocation, VocationConfig> = {
  bounty_hunter: {
    id: 'bounty_hunter',
    name: 'Bounty Hunter',
    spawn: { x: 71, z: -40 }, // just outside sheriff's office
    money: 45,
    weapons: ['revolver', 'dagger', 'lasso'],
    equipped: 'revolver',
    items: [
      { id: 'round_revolver', amount: 36 },
      { id: 'medicine', amount: 1 },
      { id: 'entrails', amount: 2 },
    ],
    preload: { revolver: 6 },
    cart: false,
    horse: true,
    outlawNearby: true,
  },
  hunter: {
    id: 'hunter',
    name: 'Caçador',
    spawn: { x: -2, z: 10 }, // existing isolated camp
    money: 30,
    weapons: ['bow', 'rifle', 'dagger'],
    equipped: 'bow',
    items: [
      { id: 'arrow_wood', amount: 18 },
      { id: 'arrow_broad', amount: 6 },
      { id: 'arrow_light', amount: 10 },
      { id: 'round_standard', amount: 30 },
      { id: 'round_soft', amount: 10 },
      { id: 'round_fmj', amount: 12 },
      { id: 'entrails', amount: 2 },
    ],
    preload: { bow: 1, rifle: 5 },
    cart: true,
    horse: false,
    outlawNearby: false,
  },
  trader: {
    id: 'trader',
    name: 'Trader',
    spawn: { x: 54, z: -44 }, // near general store
    money: 180,
    weapons: ['revolver', 'dagger'],
    equipped: 'revolver',
    items: [
      { id: 'round_revolver', amount: 42 },
      { id: 'medicine', amount: 2 },
      { id: 'pelt_deer', amount: 2 },
      { id: 'meat_cooked', amount: 3 },
    ],
    preload: { revolver: 6 },
    cart: true,
    horse: true,
    outlawNearby: false,
  },
};

export class VocationMenu {
  readonly element: HTMLElement | null;
  chosen: Vocation | null = null;
  onSelectSound?: () => void;
  private readonly onChoose: (vocation: Vocation) => void;

  constructor(onChoose: (vocation: Vocation) => void) {
    this.onChoose = onChoose;
    this.element = document.getElementById('vocation-menu');
    if (!this.element) return;
    const cards = this.element.querySelectorAll<HTMLButtonElement>('.voc-card');
    cards.forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset['vocation'] as Vocation | undefined;
        if (!id || !(id in VOCATIONS) || this.chosen) return;
        this.chosen = id;
        this.onSelectSound?.();
        this.element?.classList.add('hidden');
        this.onChoose(id);
      });
    });
  }
}
