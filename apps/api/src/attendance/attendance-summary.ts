export type AttendanceTotals = Partial<Record<string, number>>;

/** Share of the recorded sessions that were not absences: the same rule as the teacher pages use. A late student attended. */
export function summarizeAttendance(totals: AttendanceTotals | null | undefined) {
  const of = (status: string) => Number(totals?.[status] ?? 0);
  const total = Object.values(totals ?? {}).reduce<number>((sum, n) => sum + Number(n ?? 0), 0);
  const excused = of('AbsentExcused');
  const absent = of('AbsentUnexcused');
  return {
    total,
    present: of('Present'),
    late: of('Late'),
    absent,
    excused,
    rate: total > 0 ? Math.round(((total - absent - excused) / total) * 1000) / 10 : 0,
  };
}

export function countByStatus(rows: Array<{ status: string }>): AttendanceTotals {
  const totals: Record<string, number> = {};
  for (const row of rows) totals[row.status] = (totals[row.status] ?? 0) + 1;
  return totals;
}
