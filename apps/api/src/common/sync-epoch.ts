/**
 * Process-local monotonic invalidation counters per operational domain.
 * Services with short-lived in-memory read caches store the epoch observed when reading
 * and treat entries as stale as soon as any mutating service bumps the domain epoch.
 */
const domainEpochs = new Map<string, number>();

export function bumpSyncEpoch(domain: string): number {
  const next = (domainEpochs.get(domain) ?? 0) + 1;
  domainEpochs.set(domain, next);
  return next;
}

export function getSyncEpoch(...domains: string[]): string {
  return domains.map((d) => `${d}:${domainEpochs.get(d) ?? 0}`).join('|');
}
