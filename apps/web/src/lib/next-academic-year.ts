/** The academic year after the last one, with the same dates one year later. Without any year: this September. */
export function nextAcademicYear(years: ReadonlyArray<{ startDate: string; endDate: string }>, today = new Date()) {
  const last = [...years].sort((a, b) => (a.startDate < b.startDate ? 1 : -1))[0];
  const later = (date: string) => {
    const [y, m, d] = date.slice(0, 10).split('-').map(Number) as [number, number, number];
    // 29 February becomes the 28th in a common year.
    const day = Math.min(d, new Date(Date.UTC(y + 1, m, 0)).getUTCDate());
    return `${y + 1}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };
  const start = last ? later(last.startDate) : `${today.getFullYear()}-09-01`;
  const end = last ? later(last.endDate) : `${today.getFullYear() + 1}-06-30`;
  const [a, b] = [start.slice(0, 4), end.slice(0, 4)];
  return { code: `${a}-${b}`, name: `${a}/${b} Academic Year`, start, end };
}
