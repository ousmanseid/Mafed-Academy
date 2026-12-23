import { vi } from 'vitest';

/** `$executeRaw` mock: an UPDATE of several periods (saveObligationsTx) reports every row saved; other statements 1. */
export const executeRawMock = () =>
  vi.fn(async (sql: any, ..._values: unknown[]) => (isPeriodUpdate(sql) ? sql.values.length / 3 : 1));

const isPeriodUpdate = (sql: any) => typeof sql?.sql === 'string' && sql.sql.includes('UPDATE monthly_obligation');

/** The periods written by saveObligationsTx's single UPDATE, in order: which amount column, and [id, amount, status]. */
export function savedPeriods(executeRaw: { mock: { calls: any[][] } }) {
  return executeRaw.mock.calls
    .map(([sql]) => sql)
    .filter(isPeriodUpdate)
    .flatMap((sql) => {
      const field = sql.sql.includes('SET amount_due') ? 'amountDue' : 'amountAllocated';
      const rows = [];
      for (let i = 0; i < sql.values.length; i += 3) rows.push({ id: sql.values[i], [field]: sql.values[i + 1], status: sql.values[i + 2] });
      return rows;
    });
}
