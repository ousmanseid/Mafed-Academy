import { getSyncEpoch } from './sync-epoch.js';

/**
 * Short-lived read cache for expensive aggregate reads.
 * An entry is served only while the domain epochs it was computed under are unchanged (any successful
 * write in those domains bumps them) and its TTL has not passed. The TTL bounds staleness for writes the
 * epochs cannot see (another API instance, the worker). Concurrent misses for one key share one computation.
 */
export class EpochCache<T> {
  private readonly entries = new Map<string, { value: T; epoch: string; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<T>>();

  constructor(
    private readonly domains: string[],
    private readonly ttlMs: number,
    private readonly maxEntries = 64,
  ) {}

  get(key: string, load: () => Promise<T>): Promise<T> {
    const epoch = getSyncEpoch(...this.domains);
    const hit = this.entries.get(key);
    if (hit && hit.epoch === epoch && Date.now() < hit.expiresAt) return Promise.resolve(hit.value);
    const pending = this.inFlight.get(key);
    if (pending) return pending;
    const computation = load()
      .then((value) => {
        if (this.entries.size >= this.maxEntries) this.entries.delete(this.entries.keys().next().value as string);
        this.entries.set(key, { value, epoch, expiresAt: Date.now() + this.ttlMs });
        return value;
      })
      .finally(() => {
        if (this.inFlight.get(key) === computation) this.inFlight.delete(key);
      });
    this.inFlight.set(key, computation);
    return computation;
  }

  clear(): void {
    this.entries.clear();
  }
}
