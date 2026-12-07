import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import baseline from './query-pattern-baseline.json' with { type: 'json' };
import { compareToBaseline, countDbAwaitsInLoops, countUnboundedFindMany } from './source-scan.js';
import { GuardianManagementService } from '../../src/parents/guardian-management.service.js';
import { ItSupportService } from '../../src/it-support/it-support.service.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');

const explain = (kind: string, rows: Array<{ file: string; baseline: number; now: number }>, fix: string) =>
  rows.map((r) => `  ${r.file}: ${r.baseline} -> ${r.now}`).join('\n') + `\n${kind}: ${fix}`;

describe('query-pattern ratchet (prevents slow-as-data-grows regressions)', () => {
  it('no file gains findMany calls without `take` (unbounded list queries)', () => {
    const r = compareToBaseline(countUnboundedFindMany(SRC), baseline.unboundedFindMany);
    expect(
      r.increased,
      explain(
        'Unbounded findMany added',
        r.increased,
        'add `take` + pagination, or, if the where clause bounds it (one section/student), raise the count in query-pattern-baseline.json with a reason.',
      ),
    ).toEqual([]);
  });

  it('no file gains awaited Prisma calls inside loops (N+1)', () => {
    const r = compareToBaseline(countDbAwaitsInLoops(SRC), baseline.dbAwaitsInLoops);
    expect(
      r.increased,
      explain(
        'Query inside a loop added',
        r.increased,
        'fetch with one `where: { id: { in: ids } }` / groupBy before the loop, or batch with createMany; raise the baseline only for bounded write batches.',
      ),
    ).toEqual([]);
  });

  it('scanner detects the patterns it guards against', () => {
    const fake = { 'a.ts': 1 };
    expect(compareToBaseline({ 'a.ts': 2 }, fake).increased).toEqual([{ file: 'a.ts', baseline: 1, now: 2 }]);
    expect(compareToBaseline({}, fake).decreased).toEqual([{ file: 'a.ts', baseline: 1, now: 0 }]);
  });
});

describe('registrar guardian list loads only the columns it renders', () => {
  it('uses projections instead of whole person/student/enrollment rows', async () => {
    const calls: Record<string, any> = {};
    const capture = (name: string, rows: unknown[] = []) =>
      vi.fn(async (args: any) => {
        calls[name] = args;
        return rows;
      });
    const prisma: any = {
      // Search/paging run in SQL; one page row makes the service load full rows for it.
      $queryRaw: vi.fn(async () => [{ id: 'row-1', total: 1 }]),
      guardian: { findMany: capture('guardian') },
      parentStudentLink: { findMany: capture('link') },
      grade: { findMany: capture('grade') },
      section: { findMany: capture('section') },
      academicYear: { findMany: capture('year') },
      userAccount: { findMany: capture('user') },
      auditLog: { findMany: capture('audit') },
      documentFile: { findMany: capture('file') },
    };
    const svc = Object.create(GuardianManagementService.prototype);
    svc.prisma = prisma;
    await svc.listRegistrarGuardiansAndLinks({});

    expect(calls.guardian.include).toBeUndefined();
    expect(calls.guardian.select.person.select).toMatchObject({ firstName: true, primaryEmail: true });
    const student = calls.link.include.student;
    expect(student.include).toBeUndefined();
    expect(student.select.person).toEqual({ select: { firstName: true, middleName: true, lastName: true } });
    expect(student.select.enrollments.take).toBe(1);
    for (const lookup of ['grade', 'section', 'year']) expect(calls[lookup]).toEqual({ select: { id: true, name: true } });
    // Activation-email lookups are bounded to the listed guardians (10 per guardian on the page).
    expect(calls.audit.take).toBe(10);
    expect(calls.audit.where.targetId.in).toEqual(['row-1']);
  });
});

describe('IT Support recoverable-account list loads only the columns it returns', () => {
  it('never loads whole person/user rows (password hashes) for every account', async () => {
    const findMany = vi.fn(async () => [
      {
        id: 'u1', username: 'perf.parent1', email: null, status: 'Active', failedLoginCount: 2, mustChangePassword: false, isProtected: false,
        person: { firstName: 'Parent1', lastName: 'Perf', primaryEmail: 'p1@perf.local' },
        userRoles: [{ role: { code: 'ACT-12', name: 'Parent' } }],
      },
    ]);
    const svc = Object.create(ItSupportService.prototype);
    svc.prisma = { userAccount: { findMany } };
    const rows = await svc.listRecoverableAccounts();
    const args = (findMany.mock.calls[0] as any[])[0];
    expect(args.include).toBeUndefined();
    expect(args.select.passwordHash).toBeUndefined();
    expect(args.select.person).toEqual({ select: { firstName: true, lastName: true, primaryEmail: true } });
    expect(rows[0]).toEqual({
      id: 'u1', username: 'perf.parent1', fullName: 'Parent1 Perf', email: 'p1@perf.local', status: 'Active', roleCodes: ['ACT-12'],
      roleName: 'Parent', failedLoginAttempts: 2, mustChangePassword: false, isPrivilegedProtected: false,
    });
  });
});
