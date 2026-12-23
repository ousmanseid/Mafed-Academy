import { vi } from 'vitest';

/**
 * Adds what MarkVerificationService needs to a hand-built Prisma mock:
 * - the reviewer's scoped appointment lookup (user → person → Active appointment over the
 *   subject's department / the section's grade), granted to every reviewer here; and
 * - the guarded status transition (`markSubmission.updateMany` with a `status: { in }` guard),
 *   which moves the mocked submission returned by `markSubmission.findUnique` to its new status.
 * Suites that test scope denials build their own appointment mock instead.
 */
export function withScopedReviewMocks<T extends Record<string, any>>(prisma: T): T {
  const p: any = prisma;
  p.userAccount = p.userAccount ?? {};
  p.userAccount.findUnique =
    p.userAccount.findUnique ?? vi.fn(async ({ where }: any) => ({ id: where.id, personId: `person-${where.id}` }));
  p.appointment = p.appointment ?? {};
  p.appointment.findFirst = vi.fn(async ({ where }: any) => ({ id: `appt-${where.appointmentType}` }));
  // The reviewer's Active appointment covers the department / grade of the sheet being reviewed.
  const scope: Record<string, string> = {};
  p.appointment.findMany = vi.fn(async ({ where }: any) => [
    {
      id: `appt-${where.appointmentType}`,
      get departmentId() {
        return scope.departmentId;
      },
      get gradeId() {
        return scope.gradeId;
      },
    },
  ]);

  const withScope = (model: string, field: string, fallback: string) => {
    p[model] = p[model] ?? {};
    const original = p[model].findUnique;
    p[model].findUnique = vi.fn(async (args: any) => {
      const row = original ? await original(args) : null;
      scope[field] = row?.[field] ?? fallback;
      return { ...(row ?? {}), [field]: scope[field] };
    });
  };
  withScope('subject', 'departmentId', 'dept-1');
  withScope('section', 'gradeId', 'grade-1');

  p.markSubmission = p.markSubmission ?? {};
  p.markSubmission.updateMany = vi.fn(async ({ where, data }: any) => {
    const current = await p.markSubmission.findUnique({ where: { id: where.id } });
    const allowed = where?.status?.in as string[] | undefined;
    if (!current || (allowed && !allowed.includes(current.status))) return { count: 0 };
    p.markSubmission.findUnique.mockResolvedValue({ ...current, ...data });
    return { count: 1 };
  });
  return prisma;
}
