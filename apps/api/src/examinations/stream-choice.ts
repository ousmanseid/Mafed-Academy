import type { Prisma } from '@prisma/client';

/** stream_preference.status: who gave the choice. */
export const CHOSEN_BY_STUDENT = 'Submitted';
export const RECORDED_BY_REGISTRAR = 'RecordedByRegistrar';

export interface StreamChoice {
  streamId: string;
  byStudent: boolean;
}

/** The stream each student chose for the year they move into (their own choice, or the one the Registrar recorded for them). */
export async function readStreamChoices(
  db: Pick<Prisma.TransactionClient, 'streamPreference'>,
  studentIds: string[],
  targetAcademicYearIds: string[],
): Promise<Map<string, StreamChoice & { academicYearId: string }>> {
  if (studentIds.length === 0 || targetAcademicYearIds.length === 0) return new Map();
  const rows = await db.streamPreference.findMany({
    where: { studentId: { in: studentIds }, targetAcademicYearId: { in: targetAcademicYearIds } },
    select: { studentId: true, targetAcademicYearId: true, firstChoiceStreamId: true, status: true },
    orderBy: { createdAt: 'asc' },
    take: studentIds.length * targetAcademicYearIds.length,
  });
  return new Map(
    rows.map((r) => [
      r.studentId,
      { streamId: r.firstChoiceStreamId, byStudent: r.status === CHOSEN_BY_STUDENT, academicYearId: r.targetAcademicYearId },
    ]),
  );
}
