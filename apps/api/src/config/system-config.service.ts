import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '@prisma/client';

/**
 * Enterprise Dynamic System Configuration Service
 * Source Authority: BR-034, D-21..D-67, OPEN_DECISIONS.md
 *
 * Mandate:
 * Zero hardcoded institutional policies, pass marks, fees, or operational thresholds.
 * All settings are loaded dynamically from `system_config` table and cached in memory.
 */
@Injectable()
export class SystemConfigService {
  private readonly logger = new Logger(SystemConfigService.name);
  private readonly cache = new Map<string, unknown>();
  private lastFetchedAt = 0;
  private refreshInFlight: Promise<void> | null = null;
  private pendingRead: { keys: Set<string>; result: Promise<Map<string, unknown>> } | null = null;
  private readonly ttlMs = 60 * 1000; // 1-minute in-memory cache

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves a typed configuration value
   */
  async get<T>(key: string, defaultValue: T): Promise<T> {
    await this.refreshCacheIfExpired();

    if (this.cache.has(key)) {
      return this.cache.get(key) as T;
    }

    try {
      const values = await this.readUncached(key);
      if (!values.has(key)) {
        return defaultValue;
      }

      this.cache.set(key, values.get(key));
      return values.get(key) as T;
    } catch {
      return defaultValue;
    }
  }

  /** Reads keys that are not in the cache; keys asked for together share one query. */
  private readUncached(key: string): Promise<Map<string, unknown>> {
    if (!this.pendingRead) {
      const keys = new Set<string>();
      const result = Promise.resolve().then(async () => {
        this.pendingRead = null;
        const rows = await this.prisma.systemConfig.findMany({ where: { key: { in: [...keys] } }, take: keys.size });
        return new Map<string, unknown>(rows.map((r) => [r.key, r.valueJson]));
      });
      this.pendingRead = { keys, result };
    }
    this.pendingRead.keys.add(key);
    return this.pendingRead.result;
  }

  async getNumber(key: string, defaultValue = 0): Promise<number> {
    const val = await this.get<unknown>(key, defaultValue);
    const num = Number(val);
    return isNaN(num) ? defaultValue : num;
  }

  async getBoolean(key: string, defaultValue = false): Promise<boolean> {
    const val = await this.get<unknown>(key, defaultValue);
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return val.toLowerCase() === 'true';
    return defaultValue;
  }

  async getString(key: string, defaultValue = ''): Promise<string> {
    const val = await this.get<unknown>(key, defaultValue);
    return typeof val === 'string' ? val : String(val ?? defaultValue);
  }

  /**
   * Updates an institutional configuration value (Super Admin governance)
   */
  async set(
    key: string,
    value: unknown,
    updatedByPersonId?: string,
    description?: string,
  ): Promise<void> {
    await this.prisma.systemConfig.upsert({
      where: { key },
      update: {
        valueJson: value as Prisma.InputJsonValue,
        updatedByUserId: updatedByPersonId ?? null,
        updatedAt: new Date(),
      },
      create: {
        key,
        category: 'General',
        valueJson: value as Prisma.InputJsonValue,
        updatedByUserId: updatedByPersonId ?? null,
      },
    });

    this.cache.set(key, value);
    this.lastFetchedAt = Date.now();
    this.logger.log(
      `System configuration updated: [${key}]${description ? ` — ${description}` : ''}`,
    );
  }

  /**
   * Clears in-memory cache
   */
  clearCache(): void {
    this.cache.clear();
    this.lastFetchedAt = 0;
  }

  private async refreshCacheIfExpired(): Promise<void> {
    const now = Date.now();
    if (now - this.lastFetchedAt <= this.ttlMs) return;
    if (this.refreshInFlight) return this.refreshInFlight;

    this.refreshInFlight = (async () => {
      try {
        const configs = await this.prisma.systemConfig.findMany();
        for (const item of configs) {
          this.cache.set(item.key, item.valueJson);
        }
        this.lastFetchedAt = Date.now();
      } catch {
        // Fall back to stale cache or database query
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }
}
