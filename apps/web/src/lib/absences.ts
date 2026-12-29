interface AbsenceRow {
  id: string;
  attendanceDate: string;
  status: string;
  explanationSubmitted?: boolean;
  explanationStatus?: string | null;
}

/** Absences the school holds no open or accepted explanation for: day (YYYY-MM-DD) → record ids. */
export function unexplainedAbsences(rows: AbsenceRow[]): Map<string, string[]> {
  const byDay = new Map<string, string[]>();
  for (const row of rows) {
    if (row.status !== 'AbsentUnexcused' && row.status !== 'AbsentExcused') continue;
    if (row.explanationSubmitted && row.explanationStatus !== 'Rejected') continue;
    const day = row.attendanceDate.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), row.id]);
  }
  return byDay;
}
