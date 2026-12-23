import { describe, expect, it, vi } from 'vitest';
import {
  MessagingPolicyService,
  OFFICE_ROLES,
  STUDENT_OFFICE_ROLES,
  type MessagingProfile,
} from '../../src/messaging/messaging-policy.service.js';

/**
 * Contacts of a student or guardian. The query once selected the staff member's middle name without grouping by
 * it, which PostgreSQL refuses, so both roles got a 500 for every contact list and every new conversation.
 */

const ME = '11111111-1111-4111-8111-111111111111';
const PERSON = '22222222-2222-4222-8222-222222222222';
const TEACHER = '33333333-3333-4333-8333-333333333333';
const CHILD = '44444444-4444-4444-8444-444444444444';
const OTHER_CHILD = '55555555-5555-4555-8555-555555555555';

const profile = (kind: 'student' | 'guardian'): MessagingProfile => ({
  userId: ME,
  personId: PERSON,
  roles: [kind === 'student' ? 'ACT-11' : 'ACT-12'],
  kind,
});

function setup(rows: unknown[] = []) {
  const prisma: any = { $queryRaw: vi.fn().mockResolvedValue(rows) };
  return { prisma, policy: new MessagingPolicyService(prisma), query: () => prisma.$queryRaw.mock.calls[0][0] as { sql: string; values: unknown[] } };
}

describe.each(['student', 'guardian'] as const)('contacts of a %s', (kind) => {
  it.each([
    ['the contact list', {}],
    ['a search', { q: 'Abebe' }],
    ['the check before a new conversation', { userIds: [TEACHER] }],
  ])('groups by every name column it shows: %s', async (_what, opts) => {
    const { policy, query } = setup();
    await policy.contacts(profile(kind), opts);
    const { sql } = query();
    const groupBy = /GROUP BY ([^\n]+)/.exec(sql)![1]!;
    const shown = /SELECT ua\.id::text AS user_id, (trim\(concat_ws\(.*?\)\)) AS name/.exec(sql)![1]!;
    for (const column of shown.match(/p\.\w+/g)!) expect(groupBy.split(/,\s*/)).toContain(column);
    expect(groupBy).toBe('ua.id, p.first_name, p.middle_name, p.last_name, c.id, c.name');
  });

  it('reaches only the assigned teachers, the Head of Grade and the allowed offices', async () => {
    const { policy, query } = setup();
    await policy.contacts(profile(kind));
    const { sql, values } = query();
    expect(values.filter(Array.isArray)).toEqual([kind === 'student' ? STUDENT_OFFICE_ROLES : OFFICE_ROLES]);
    expect(sql).toContain('ta.section_id = c.section_id AND ta.is_active');
    expect(sql).toContain("a.grade_id = c.grade_id AND a.appointment_type = 'HeadOfGrade' AND a.status = 'Active'");
    if (kind === 'guardian') expect(sql).toContain("l.verification_status = 'Verified' AND l.is_active");
  });

  it('refuses anyone the rules do not return', async () => {
    const { policy } = setup([]);
    await expect(policy.assertCanContact(profile(kind), TEACHER)).rejects.toMatchObject({ subCode: 'MESSAGING_NOT_ALLOWED' });
  });
});

it('a student may start a conversation only with the Registrar office', () => {
  expect(STUDENT_OFFICE_ROLES).toEqual(['ACT-04']);
});

it('a guardian cannot write about a child the rules do not return', async () => {
  const { policy } = setup([
    { user_id: TEACHER, name: 'T', label: 'Teacher', kind: 'staff', student_context_id: CHILD, student_context_name: 'C' },
  ]);
  await expect(policy.assertCanContact(profile('guardian'), TEACHER, OTHER_CHILD)).rejects.toMatchObject({ subCode: 'MESSAGING_NOT_ALLOWED' });
  await expect(policy.assertCanContact(profile('guardian'), TEACHER, CHILD)).resolves.toMatchObject({ studentContextId: CHILD });
});
