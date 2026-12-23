/** Typed publish/subscribe. The simulation emits; rendering, audio and UI listen. */
export class EventBus<Events extends object> {
  private handlers = new Map<keyof Events, Set<(payload: never) => void>>()

  on<K extends keyof Events>(type: K, fn: (payload: Events[K]) => void): () => void {
    let set = this.handlers.get(type)
    if (!set) this.handlers.set(type, (set = new Set()))
    set.add(fn as (payload: never) => void)
    return () => { set.delete(fn as (payload: never) => void) }
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    this.handlers.get(type)?.forEach((fn) => (fn as (p: Events[K]) => void)(payload))
  }
}
