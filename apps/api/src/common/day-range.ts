import { Errors } from '@mafed/shared';

/** The school runs on Addis Ababa time, which has no daylight saving. */
const SCHOOL_UTC_OFFSET = '+03:00';
const DAY_MS = 86_400_000;

function startOfSchoolDay(value: string | undefined, name: string): Date | null {
  if (!value) return null;
  const start = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00${SCHOOL_UTC_OFFSET}`) : null;
  if (!start || Number.isNaN(start.getTime())) throw Errors.validation(`'${name}' must be a date (YYYY-MM-DD).`);
  return start;
}

/** The moments covered by the optional school days `from`..`to` (both inclusive); undefined when neither is given. */
export function schoolDayRange(from?: string, to?: string): { gte?: Date; lt?: Date } | undefined {
  const gte = startOfSchoolDay(from, 'from');
  const last = startOfSchoolDay(to, 'to');
  if (gte && last && gte > last) throw Errors.validation("'from' must be on or before 'to'.");
  if (!gte && !last) return undefined;
  return { ...(gte ? { gte } : {}), ...(last ? { lt: new Date(last.getTime() + DAY_MS) } : {}) };
}
