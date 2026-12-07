/**
 * Retries an atomic insert when it loses a race for a generated unique value (for example a
 * sequential application number computed as count + 1 before the insert). Only Prisma P2002
 * violations on the named generated fields are retried; any other error, or a collision on a
 * field the caller supplied, is rethrown unchanged. `run` must be all-or-nothing (a transaction).
 */
export async function retryOnUniqueCollision<T>(
  run: () => Promise<T>,
  options: {
    fields: readonly string[];
    regenerate: () => Promise<void>;
    maxAttempts?: number;
    /** Upper bound of the random pause before attempt n is n * backoffMs (spreads racing losers). */
    backoffMs?: number;
  },
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 5;
  const backoffMs = options.backoffMs ?? 50;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (err) {
      if (attempt >= maxAttempts || !isUniqueCollisionOn(err, options.fields)) throw err;
      if (backoffMs > 0) await new Promise((r) => setTimeout(r, Math.random() * backoffMs * attempt));
      await options.regenerate();
    }
  }
}

/**
 * True for a Prisma unique-constraint violation (P2002) whose target names one of `fields`. The target
 * may be Prisma field names, mapped column names (application_number) or the constraint name
 * (application_application_number_key), so names are compared without case or separators.
 */
export function isUniqueCollisionOn(err: unknown, fields: readonly string[]): boolean {
  const e = err as { code?: unknown; meta?: { target?: unknown } } | null;
  if (!e || e.code !== 'P2002') return false;
  const target = e.meta?.target;
  const names = Array.isArray(target) ? target.map(String) : typeof target === 'string' ? [target] : [];
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  return names.some((name) => fields.some((field) => norm(name).includes(norm(field))));
}
