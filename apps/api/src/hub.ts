/** Verteilt Ereignisse live an angemeldete Nutzer (WebSocket). Die Transportschicht trägt sich hier ein. */
export type Listener = (event: { type: string; data: unknown }) => void;

export class Hub {
  private listeners = new Map<string, Set<Listener>>();

  subscribe(userId: string, l: Listener): () => void {
    const set = this.listeners.get(userId) ?? new Set<Listener>();
    set.add(l);
    this.listeners.set(userId, set);
    return () => {
      set.delete(l);
      if (set.size === 0) this.listeners.delete(userId);
    };
  }

  emit(userId: string | null | undefined, type: string, data: unknown): void {
    if (!userId) return;
    for (const l of this.listeners.get(userId) ?? []) l({ type, data });
  }
}
