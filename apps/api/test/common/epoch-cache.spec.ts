import { describe, expect, it, vi } from 'vitest';
import { EpochCache } from '../../src/common/epoch-cache.js';
import { bumpSyncEpoch } from '../../src/common/sync-epoch.js';

describe('EpochCache', () => {
  it('serves a hit until a watched domain is written, then recomputes', async () => {
    const cache = new EpochCache<number>(['epoch-test-a'], 60_000);
    let n = 0;
    const load = vi.fn(async () => ++n);
    expect(await cache.get('k', load)).toBe(1);
    expect(await cache.get('k', load)).toBe(1);
    bumpSyncEpoch('epoch-test-other');
    expect(await cache.get('k', load)).toBe(1);
    bumpSyncEpoch('epoch-test-a');
    expect(await cache.get('k', load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('expires after the TTL and shares one computation between concurrent misses', async () => {
    vi.useFakeTimers();
    try {
      const cache = new EpochCache<number>(['epoch-test-b'], 1_000);
      let n = 0;
      const load = vi.fn(async () => ++n);
      const [a, b] = await Promise.all([cache.get('k', load), cache.get('k', load)]);
      expect([a, b]).toEqual([1, 1]);
      expect(load).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1_500);
      expect(await cache.get('k', load)).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not cache a failed computation', async () => {
    const cache = new EpochCache<number>(['epoch-test-c'], 60_000);
    await expect(cache.get('k', async () => { throw new Error('db down'); })).rejects.toThrow('db down');
    expect(await cache.get('k', async () => 7)).toBe(7);
  });
});
