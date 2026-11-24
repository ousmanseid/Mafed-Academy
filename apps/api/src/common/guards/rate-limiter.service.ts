import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Errors } from '@mafed/shared';

export interface RateLimitResult {
  isAllowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

/**
 * Enterprise In-Memory Sliding Window Rate Limiter
 * Source Authority: SC-02, TC-083, CON-B
 */
@Injectable()
export class RateLimiterService {
  private readonly hits = new Map<string, number[]>();
  private readonly failedLogins = new Map<string, { count: number; lockedUntil?: Date }>();

  private readonly globalMax: number;
  private readonly authMax: number;
  private readonly windowSeconds: number;
  private readonly lockoutMinutes = 15;

  constructor(config: ConfigService) {
    this.globalMax = config.get<number>('RATE_LIMIT_GLOBAL_MAX', 100);
    this.authMax = config.get<number>('RATE_LIMIT_AUTH_MAX', 5);
    this.windowSeconds = config.get<number>('RATE_LIMIT_WINDOW_SECONDS', 60);
  }

  /**
   * Tracks and evaluates rate limit for an identifier (e.g. IP or IP+route)
   */
  checkLimit(key: string, customLimit?: number, customWindowSeconds?: number): RateLimitResult {
    const limit = customLimit ?? this.globalMax;
    const windowSec = customWindowSeconds ?? this.windowSeconds;
    const now = Date.now();
    const windowStart = now - windowSec * 1000;

    let timestamps = this.hits.get(key) || [];
    // Discard timestamps outside window
    timestamps = timestamps.filter((t) => t > windowStart);

    if (timestamps.length >= limit) {
      const oldestHit = timestamps[0] ?? now;
      const resetSeconds = Math.max(1, Math.ceil((oldestHit + windowSec * 1000 - now) / 1000));
      return {
        isAllowed: false,
        limit,
        remaining: 0,
        resetSeconds,
      };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);

    const remaining = Math.max(0, limit - timestamps.length);
    return {
      isAllowed: true,
      limit,
      remaining,
      resetSeconds: windowSec,
    };
  }

  /**
   * Records a failed login attempt for an identifier (username or IP) (BR-032, TC-083)
   */
  recordFailedLogin(identifier: string): { isLocked: boolean; attemptsRemaining: number } {
    const now = new Date();
    const entry = this.failedLogins.get(identifier) || { count: 0 };

    // Reset if previous lock has passed
    if (entry.lockedUntil && entry.lockedUntil < now) {
      entry.count = 0;
      entry.lockedUntil = undefined;
    }

    entry.count += 1;

    if (entry.count >= this.authMax) {
      entry.lockedUntil = new Date(now.getTime() + this.lockoutMinutes * 60 * 1000);
      this.failedLogins.set(identifier, entry);
      return { isLocked: true, attemptsRemaining: 0 };
    }

    this.failedLogins.set(identifier, entry);
    return { isLocked: false, attemptsRemaining: this.authMax - entry.count };
  }

  /**
   * Checks if an account/IP is currently locked due to failed attempts
   */
  isAccountLocked(identifier: string): boolean {
    const entry = this.failedLogins.get(identifier);
    if (!entry || !entry.lockedUntil) return false;
    if (entry.lockedUntil < new Date()) {
      this.failedLogins.delete(identifier);
      return false;
    }
    return true;
  }

  /**
   * Clears failed login counter upon successful authentication
   */
  resetFailedLogins(identifier: string): void {
    this.failedLogins.delete(identifier);
  }
}
