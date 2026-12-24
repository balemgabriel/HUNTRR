export type InventoryItemId =
  | 'meat_raw'
  | 'meat_cooked'
  | 'entrails'
  | 'pelt_rabbit'
  | 'pelt_deer'
  | 'pelt_hare'
  | 'pelt_moose'
  | 'carcass_rabbit'
  | 'carcass_hare'
  | 'carcass_deer'
  | 'carcass_moose'
  | 'herb_fibra'
  | 'herb_raiz'
  | 'herb_cogumelo'
  | 'firewood'
  | 'arrow_wood'
  | 'arrow_broad'
  | 'arrow_light'
  | 'round_standard'
  | 'round_soft'
  | 'round_fmj'
  | 'round_revolver'
  | 'medicine'
  | 'bandana'
  | 'gold_bar';

export interface InventoryItemDef {
  id: InventoryItemId;
  name: string;
  stackable: boolean;
}

export const ITEM_DEFS: Record<InventoryItemId, InventoryItemDef> = {
  meat_raw: { id: 'meat_raw', name: 'Carne crua', stackable: true },
  meat_cooked: { id: 'meat_cooked', name: 'Carne assada', stackable: true },
  entrails: { id: 'entrails', name: 'Entranhas', stackable: true },
  pelt_rabbit: { id: 'pelt_rabbit', name: 'Pele de coelho', stackable: true },
  pelt_deer: { id: 'pelt_deer', name: 'Pele de cervo', stackable: true },
  pelt_hare: { id: 'pelt_hare', name: 'Pele de lebre', stackable: true },
  pelt_moose: { id: 'pelt_moose', name: 'Pele de alce', stackable: true },
  carcass_rabbit: { id: 'carcass_rabbit', name: 'Carcaça de coelho', stackable: true },
  carcass_hare: { id: 'carcass_hare', name: 'Carcaça de lebre', stackable: true },
  carcass_deer: { id: 'carcass_deer', name: 'Carcaça de cervo', stackable: true },
  carcass_moose: { id: 'carcass_moose', name: 'Carcaça de alce', stackable: true },
  herb_fibra: { id: 'herb_fibra', name: 'Fibra vegetal', stackable: true },
  herb_raiz: { id: 'herb_raiz', name: 'Raiz amarga', stackable: true },
  herb_cogumelo: { id: 'herb_cogumelo', name: 'Cogumelo silvestre', stackable: true },
  firewood: { id: 'firewood', name: 'Lenha', stackable: true },
  arrow_wood: { id: 'arrow_wood', name: 'Flecha de madeira', stackable: true },
  arrow_broad: { id: 'arrow_broad', name: 'Flecha ponta larga', stackable: true },
  arrow_light: { id: 'arrow_light', name: 'Flecha leve', stackable: true },
  round_standard: { id: 'round_standard', name: 'Cartucho .30', stackable: true },
  round_soft: { id: 'round_soft', name: 'Cartucho ponta macia', stackable: true },
  round_fmj: { id: 'round_fmj', name: 'Cartucho encamisado', stackable: true },
  round_revolver: { id: 'round_revolver', name: 'Cartucho .38', stackable: true },
  medicine: { id: 'medicine', name: 'Remédio', stackable: true },
  bandana: { id: 'bandana', name: 'Bandana', stackable: false },
  gold_bar: { id: 'gold_bar', name: 'Barra de ouro', stackable: true },
};

export class Inventory {
  private readonly counts = new Map<InventoryItemId, number>();

  add(id: InventoryItemId, amount = 1): void {
    this.counts.set(id, (this.counts.get(id) ?? 0) + amount);
    this.render();
  }

  remove(id: InventoryItemId, amount = 1): boolean {
    const current = this.counts.get(id) ?? 0;
    if (current < amount) return false;
    const next = current - amount;
    if (next <= 0) this.counts.delete(id);
    else this.counts.set(id, next);
    this.render();
    return true;
  }

  get(id: InventoryItemId): number {
    return this.counts.get(id) ?? 0;
  }

  has(id: InventoryItemId, amount = 1): boolean {
    return this.get(id) >= amount;
  }

  entries(): Array<{ def: InventoryItemDef; count: number }> {
    const out: Array<{ def: InventoryItemDef; count: number }> = [];
    for (const [id, count] of this.counts.entries()) {
      if (count > 0) out.push({ def: ITEM_DEFS[id], count });
    }
    out.sort((a, b) => a.def.name.localeCompare(b.def.name, 'pt-BR'));
    return out;
  }

  render(): void {
    const el = document.getElementById('inventory-list');
    if (!el) return;
    const items = this.entries();
    if (items.length === 0) {
      el.innerHTML = '<span style="opacity:.55">Vazio</span>';
      return;
    }
    el.innerHTML = items
      .map((e) => `<div>${e.def.name} <span style="opacity:.7">x${e.count}</span></div>`)
      .join('');
  }
}
