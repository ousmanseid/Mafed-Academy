import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaService } from './prisma.service.js';

/** Finds apps/api/prisma/migrations from either src/ (tests) or dist/ / out/ builds. */
export function findMigrationsDir(startDir: string): string | null {
  let dir = startDir;
  for (let i = 0; i < 6; i++) {
    const candidate = resolve(dir, 'prisma', 'migrations');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** Migration folders shipped with this build that the database has not recorded as finished. */
export function computePendingMigrations(shipped: string[], applied: string[]): string[] {
  const done = new Set(applied);
  return shipped.filter((name) => !done.has(name)).sort();
}

/**
 * Logs, once at startup, any migration shipped with this build that the connected database has not
 * applied. Running new code against an older schema makes only the features that touch the new
 * columns fail (for example sending an employment contract), which is otherwise hard to diagnose.
 * Read-only: it never applies migrations itself.
 */
@Injectable()
export class SchemaDriftCheckService implements OnApplicationBootstrap {
  private readonly logger = new Logger('SchemaDriftCheck');
  pendingMigrations: string[] = [];

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || process.env.SKIP_SCHEMA_DRIFT_CHECK === 'true') return;
    try {
      const dir = findMigrationsDir(dirname(fileURLToPath(import.meta.url)));
      if (!dir) return;
      const shipped = readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^\d{8,}_/.test(d.name))
        .map((d) => d.name);
      const rows = await this.prisma.$queryRaw<Array<{ migration_name: string }>>`
        SELECT migration_name FROM "_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
      this.pendingMigrations = computePendingMigrations(
        shipped,
        rows.map((r) => r.migration_name),
      );
      if (this.pendingMigrations.length > 0) {
        this.logger.error(
          `DATABASE SCHEMA IS BEHIND THIS BUILD: ${this.pendingMigrations.length} migration(s) not applied: ` +
            `${this.pendingMigrations.join(', ')}. Features that use them will fail with ` +
            `DATABASE_SCHEMA_OUTDATED until you run \`pnpm --filter @mafed/api exec prisma migrate deploy\` ` +
            'against this DATABASE_URL/DIRECT_URL.',
        );
      } else {
        this.logger.log(`Database schema is up to date (${shipped.length} migrations applied).`);
      }
    } catch (err) {
      this.logger.warn(`Could not verify applied migrations: ${(err as Error)?.message || err}`);
    }
  }
}
