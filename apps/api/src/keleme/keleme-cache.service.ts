import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as net from 'node:net';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  lastAccessedAt: number;
}

export interface KelemeCacheStats {
  hits: number;
  misses: number;
  sets: number;
  invalidations: number;
  entries: number;
  redisEnabled: boolean;
  redisHealthy: boolean;
}

/**
 * Dual-tier Cache for Keleme AI (LRU in-memory + optional non-blocking Redis RESP).
 *
 * Security Invariants:
 * - Global keys (`rag:*`) are strictly limited to non-sensitive approved institutional policies.
 * - Per-user / per-actor keys MUST embed caller userId + actorCode + scope hash (`user:<id>:...`)
 *   and use short TTLs with explicit invalidation on writes.
 * - Never serves another user's private cached data.
 */
@Injectable()
export class KelemeCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(KelemeCacheService.name);
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly maxEntries = 1200;

  private stats = {
    hits: 0,
    misses: 0,
    sets: 0,
    invalidations: 0,
  };

  private readonly redisHost: string;
  private readonly redisPort: number;
  private readonly redisPassword: string;
  private readonly redisDb: number;
  private redisCircuitOpenUntil = 0;

  constructor(@Optional() private readonly config?: ConfigService) {
    this.redisHost = this.readEnv('REDIS_HOST', '');
    this.redisPort = Number(this.readEnv('REDIS_PORT', '6379')) || 6379;
    this.redisPassword = this.readEnv('REDIS_PASSWORD', '');
    this.redisDb = Number(this.readEnv('REDIS_DB', '0')) || 0;
  }

  onModuleDestroy(): void {
    this.store.clear();
    this.inFlight.clear();
  }

  private readEnv(key: string, fallback: string): string {
    const fromCfg = this.config?.get<string | number | boolean>(key);
    const val = fromCfg !== undefined && fromCfg !== null ? String(fromCfg) : process.env[key];
    return val ? val.trim() : fallback;
  }

  private isRedisConfigured(): boolean {
    if (!this.redisHost || this.readEnv('NODE_ENV', 'development') === 'test') {
      return false;
    }
    return Date.now() >= this.redisCircuitOpenUntil;
  }

  async get<T>(key: string): Promise<T | undefined> {
    const now = Date.now();
    const local = this.store.get(key);
    if (local) {
      if (local.expiresAt > now) {
        local.lastAccessedAt = now;
        this.stats.hits += 1;
        return local.value as T;
      }
      this.store.delete(key);
    }

    if (this.isRedisConfigured()) {
      const fromRedis = await this.redisCommand(['GET', key]);
      if (typeof fromRedis === 'string' && fromRedis.length > 0) {
        try {
          const parsed = JSON.parse(fromRedis) as { v: T; exp: number };
          if (parsed && parsed.exp > now) {
            this.writeLocal(key, parsed.v, parsed.exp - now);
            this.stats.hits += 1;
            return parsed.v;
          }
        } catch {
          // Ignore corrupted remote cache JSON
        }
      }
    }

    this.stats.misses += 1;
    return undefined;
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    if (ttlMs <= 0) return;
    this.writeLocal(key, value, ttlMs);
    this.stats.sets += 1;

    if (this.isRedisConfigured()) {
      const ttlSeconds = Math.max(1, Math.ceil(ttlMs / 1000));
      const payload = JSON.stringify({ v: value, exp: Date.now() + ttlMs });
      void this.redisCommand(['SETEX', key, String(ttlSeconds), payload]);
    }
  }

  /**
   * Singleflight cache wrapper: deduplicates concurrent identical cache misses.
   */
  async getOrSet<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
    const cached = await this.get<T>(key);
    if (cached !== undefined) {
      return { value: cached, hit: true };
    }

    const existingPromise = this.inFlight.get(key);
    if (existingPromise) {
      const value = (await existingPromise) as T;
      return { value, hit: true };
    }

    const promise = loader()
      .then(async (result) => {
        if (result !== undefined && result !== null) {
          await this.set(key, result, ttlMs);
        }
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    const value = await promise;
    return { value, hit: false };
  }

  async invalidatePrefix(prefix: string): Promise<number> {
    let removed = 0;
    for (const key of Array.from(this.store.keys())) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    for (const key of Array.from(this.inFlight.keys())) {
      if (key.startsWith(prefix)) {
        this.inFlight.delete(key);
      }
    }
    this.stats.invalidations += Math.max(1, removed);

    if (this.isRedisConfigured()) {
      const keys = await this.redisCommand(['KEYS', `${prefix}*`]);
      if (Array.isArray(keys) && keys.length > 0) {
        await this.redisCommand(['DEL', ...keys.map(String)]);
      }
    }
    return removed;
  }

  async invalidateKey(key: string): Promise<void> {
    this.store.delete(key);
    this.inFlight.delete(key);
    this.stats.invalidations += 1;
    if (this.isRedisConfigured()) {
      void this.redisCommand(['DEL', key]);
    }
  }

  getStats(): KelemeCacheStats {
    const now = Date.now();
    for (const [k, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(k);
      }
    }
    return {
      ...this.stats,
      entries: this.store.size,
      redisEnabled: Boolean(this.redisHost && this.readEnv('NODE_ENV', 'development') !== 'test'),
      redisHealthy: Boolean(this.redisHost) && Date.now() >= this.redisCircuitOpenUntil,
    };
  }

  private writeLocal<T>(key: string, value: T, ttlMs: number): void {
    const now = Date.now();
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      // Evict expired first, otherwise oldest accessed
      let oldestKey: string | null = null;
      let oldestTime = Infinity;
      for (const [k, entry] of this.store.entries()) {
        if (entry.expiresAt <= now) {
          this.store.delete(k);
          oldestKey = null;
          break;
        }
        if (entry.lastAccessedAt < oldestTime) {
          oldestTime = entry.lastAccessedAt;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: now + ttlMs,
      lastAccessedAt: now,
    });
  }

  /**
   * Minimal timeout-bounded Redis RESP client (never throws, opens circuit for 30s if Redis offline).
   */
  private async redisCommand(args: string[]): Promise<unknown> {
    if (!this.isRedisConfigured()) return null;

    return new Promise((resolve) => {
      const socket = new net.Socket();
      let settled = false;
      let buffer = Buffer.alloc(0);

      const finish = (val: unknown, failed = false) => {
        if (settled) return;
        settled = true;
        if (failed) {
          this.redisCircuitOpenUntil = Date.now() + 30_000;
        }
        socket.destroy();
        resolve(val);
      };

      socket.setTimeout(180);
      socket.on('timeout', () => finish(null, true));
      socket.on('error', () => finish(null, true));

      const commands: string[][] = [];
      if (this.redisPassword) commands.push(['AUTH', this.redisPassword]);
      if (this.redisDb > 0) commands.push(['SELECT', String(this.redisDb)]);
      commands.push(args);
      const expectedReplies = commands.length;

      socket.connect(this.redisPort, this.redisHost, () => {
        const wire = commands.map((cmd) => this.encodeResp(cmd)).join('');
        socket.write(wire);
      });

      socket.on('data', (chunk: Buffer | string) => {
        const piece = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        buffer = Buffer.concat([buffer, piece]);
        const decoded = this.parseRespStream(buffer);
        if (decoded.length >= expectedReplies) {
          finish(decoded[decoded.length - 1], false);
        }
      });
    });
  }

  private encodeResp(parts: string[]): string {
    let out = `*${parts.length}\r\n`;
    for (const p of parts) {
      const byteLen = Buffer.byteLength(p, 'utf8');
      out += `$${byteLen}\r\n${p}\r\n`;
    }
    return out;
  }

  private parseRespStream(buf: Buffer): unknown[] {
    const results: unknown[] = [];
    let offset = 0;

    const parseOne = (): { ok: boolean; val?: unknown; next: number } => {
      if (offset >= buf.length) return { ok: false, next: offset };
      const prefix = String.fromCharCode(buf[offset]!);
      const lineEnd = buf.indexOf('\r\n', offset);
      if (lineEnd === -1) return { ok: false, next: offset };
      const line = buf.subarray(offset + 1, lineEnd).toString('utf8');

      if (prefix === '+' || prefix === '-' || prefix === ':') {
        return {
          ok: true,
          val: prefix === ':' ? Number(line) : prefix === '-' ? null : line,
          next: lineEnd + 2,
        };
      }

      if (prefix === '$') {
        const len = Number(line);
        if (len === -1) return { ok: true, val: null, next: lineEnd + 2 };
        const dataStart = lineEnd + 2;
        const dataEnd = dataStart + len;
        if (buf.length < dataEnd + 2) return { ok: false, next: offset };
        return { ok: true, val: buf.subarray(dataStart, dataEnd).toString('utf8'), next: dataEnd + 2 };
      }

      if (prefix === '*') {
        const count = Number(line);
        if (count === -1) return { ok: true, val: null, next: lineEnd + 2 };
        let cur = lineEnd + 2;
        const arr: unknown[] = [];
        const savedOffset = offset;
        offset = cur;
        for (let i = 0; i < count; i++) {
          const item = parseOne();
          if (!item.ok) {
            offset = savedOffset;
            return { ok: false, next: savedOffset };
          }
          arr.push(item.val);
          offset = item.next;
        }
        return { ok: true, val: arr, next: offset };
      }

      return { ok: false, next: offset };
    };

    while (offset < buf.length) {
      const res = parseOne();
      if (!res.ok) break;
      results.push(res.val);
      offset = res.next;
    }
    return results;
  }
}
