export type EventHandler<T = unknown> = (payload: T) => void;

/**
 * Barramento de eventos simples para desacoplar sistemas.
 * Exemplos de eventos: 'ANIMAL_HIT', 'ITEM_SOLD', 'PLAYER_LOCKED', 'PLAYER_UNLOCKED'
 */
export class EventBus {
  private listeners = new Map<string, Set<EventHandler<any>>>();

  on<T = unknown>(event: string, handler: EventHandler<T>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<any>);
    return () => this.off(event, handler);
  }

  off<T = unknown>(event: string, handler: EventHandler<T>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.delete(handler as EventHandler<any>);
    if (set.size === 0) this.listeners.delete(event);
  }

  emit<T = unknown>(event: string, payload: T): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of [...set]) {
      handler(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const bus = new EventBus();
