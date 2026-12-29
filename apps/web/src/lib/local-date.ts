/** Values for date and date-time inputs. These inputs work in local time; toISOString() gives UTC, three hours off here. */
const two = (n: number) => String(n).padStart(2, '0');

export function dateInputValue(date: Date = new Date()): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function dateTimeInputValue(date: Date): string {
  return `${dateInputValue(date)}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function daysFromNow(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

/** The next 15 July: about when the school year ends. */
export function nextSchoolYearEnd(now: Date = new Date()): string {
  const thisYear = new Date(now.getFullYear(), 6, 15);
  return dateInputValue(thisYear > now ? thisYear : new Date(now.getFullYear() + 1, 6, 15));
}
