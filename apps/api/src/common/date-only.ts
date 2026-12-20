/**
 * Helpers for PostgreSQL DATE (`@db.Date`) columns representing Ethiopian school calendar days.
 * Prisma parses DATE values as midnight UTC (`YYYY-MM-DDT00:00:00.000Z`), so comparing directly
 * against `new Date()` cuts off an appointment at 00:00:00Z on its final active day.
 */
const ADDIS_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Addis_Ababa',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's calendar date in Addis Ababa as `YYYY-MM-DD`. */
export function addisTodayString(now: Date = new Date()): string {
  return ADDIS_DATE_FMT.format(now);
}

/** Today's calendar date in Addis Ababa represented at midnight UTC (for Prisma `@db.Date` filters). */
export function addisTodayDateOnly(now: Date = new Date()): Date {
  return new Date(`${addisTodayString(now)}T00:00:00.000Z`);
}

/** Extracts `YYYY-MM-DD` from a `Date` or ISO date string. */
export function toDateOnlyString(value: Date | string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  return new Date(value).toISOString().slice(0, 10);
}

/** True when `now`'s Addis Ababa calendar day falls inclusively within `[startDate, endDate]`. */
export function isDateOnlyRangeActive(
  startDate: Date | string | null | undefined,
  endDate: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  const today = addisTodayString(now);
  if (startDate && toDateOnlyString(startDate) > today) return false;
  if (endDate && toDateOnlyString(endDate) < today) return false;
  return true;
}
