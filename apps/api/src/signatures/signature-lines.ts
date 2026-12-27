import type { PrismaService } from '../database/prisma.service.js';

/** One signature place on a printed document. `image` only when that person approved this record and has a signature. */
export interface SignatureLine {
  role: 'Head of Grade' | 'Registrar' | 'School Director' | 'Finance Officer' | 'Finance Office';
  signed: boolean;
  name: string | null;
  signedAt: string | null;
  image: string | null;
  note?: string;
}
type Approval = { userId: string | null | undefined; at: Date | null | undefined; note?: string } | null | undefined;
export type RoleApproval = [SignatureLine['role'], Approval];

/**
 * Names and signatures of the people who approved. A record shows the signature in use when it was approved; for an
 * approval from before the person had one, their first. A removed signature is shown nowhere.
 */
export async function signatureLines(prisma: PrismaService, groups: RoleApproval[][]): Promise<SignatureLine[][]> {
  const ids = [...new Set(groups.flat().flatMap(([, a]) => (a?.userId && a.at ? [a.userId] : [])))];
  const people = ids.length
    ? await prisma.userAccount.findMany({
        where: { id: { in: ids } },
        take: ids.length,
        select: {
          id: true,
          person: { select: { firstName: true, middleName: true, lastName: true } },
          signatures: { where: { removedAt: null }, orderBy: { createdAt: 'asc' }, take: 50, select: { createdAt: true, imagePng: true } },
        },
      })
    : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  return groups.map((group) =>
    group.map(([role, a]) => {
      const who = a?.userId && a.at ? byId.get(a.userId) : undefined;
      if (!who || !a?.at) return { role, signed: false, name: null, signedAt: null, image: null, ...(a?.note ? { note: a.note } : {}) };
      const at = a.at;
      const used = who.signatures.filter((s) => s.createdAt <= at).at(-1) ?? who.signatures[0];
      return {
        role,
        signed: true,
        name: [who.person.firstName, who.person.middleName, who.person.lastName].filter(Boolean).join(' '),
        signedAt: at.toISOString(),
        image: used ? `data:image/png;base64,${Buffer.from(used.imagePng).toString('base64')}` : null,
        ...(a.note ? { note: a.note } : {}),
      };
    }),
  );
}

type Publication = { sectionId: string | null; publishedAt: Date; publishedByUserId: string; correctionRequestId: string | null };
export interface ResultScope {
  academicYearId: string;
  gradeId: string;
  /** Null: every section of the grade. */
  sectionId: string | null;
}

/**
 * Who approved the published results of a grade and year: the Head of Grade's mark approval, the Registrar's
 * publication and the Director's sign-off. Each counts only when it covers every published semester.
 */
async function resultApprovals(prisma: PrismaService, scopes: ResultScope[]): Promise<Array<{ semesters: number[]; approvals: RoleApproval[] }>> {
  if (scopes.length === 0) return [];
  const registers = await prisma.academicResultRegister.findMany({
    where: { OR: scopes.map(({ academicYearId, gradeId }) => ({ academicYearId, gradeId })) },
    take: scopes.length,
    select: {
      id: true,
      academicYearId: true,
      gradeId: true,
      examinations: {
        take: 50,
        select: {
          id: true,
          termId: true,
          resultPublications: { where: { isCurrent: true }, take: 200, select: { sectionId: true, publishedAt: true, publishedByUserId: true, correctionRequestId: true } },
        },
      },
    },
  });
  const examIds = registers.flatMap((r) => r.examinations.map((e) => e.id));
  const termIds = [...new Set(registers.flatMap((r) => r.examinations.map((e) => e.termId)))];
  const sections = scopes.map((s) => s.sectionId);
  const [terms, headApprovals, signed] = await Promise.all([
    prisma.term.findMany({ where: { id: { in: termIds } }, take: termIds.length || 1, select: { id: true, sequenceNo: true } }),
    // The latest approval by a Head of Grade per examination and section.
    prisma.markApproval.findMany({
      where: {
        approvalStage: 'HeadOfGrade',
        decision: 'Approved',
        markSubmission: { examinationId: { in: examIds }, status: 'Published', ...(sections.includes(null) ? {} : { sectionId: { in: sections as string[] } }) },
      },
      orderBy: { createdAt: 'desc' },
      take: 5000,
      select: { approverUserId: true, createdAt: true, markSubmission: { select: { examinationId: true, sectionId: true } } },
    }),
    prisma.recordSignature.findMany({
      where: { kind: 'Results', subjectId: { in: registers.map((r) => r.id) } },
      orderBy: { signedAt: 'desc' },
      take: 1000,
      select: { subjectId: true, part: true, signedByUserId: true, signedAt: true },
    }),
  ]);
  const semesterOf = new Map(terms.map((t) => [t.id, t.sequenceNo]));

  return scopes.map((scope) => {
    const register = registers.find((r) => r.academicYearId === scope.academicYearId && r.gradeId === scope.gradeId);
    const published = (register?.examinations ?? []).flatMap((e) =>
      (e.resultPublications as Publication[])
        .filter((p) => !scope.sectionId || !p.sectionId || p.sectionId === scope.sectionId)
        .map((p) => ({ ...p, examinationId: e.id, semester: semesterOf.get(e.termId) ?? 0 })),
    );
    if (published.length === 0) return { semesters: [], approvals: [] };
    /** The latest of the approvals when every publication has one. */
    const covering = (find: (p: (typeof published)[number]) => { userId: string; at: Date } | undefined): Approval => {
      const found = published.map(find);
      if (found.some((a) => !a)) return null;
      return found.reduce((x, y) => (y!.at > x!.at ? y : x))!;
    };
    const head = covering((p) => {
      const a = headApprovals.find((x) => x.markSubmission.examinationId === p.examinationId && (p.sectionId ?? scope.sectionId ?? x.markSubmission.sectionId) === x.markSubmission.sectionId);
      return a && { userId: a.approverUserId, at: a.createdAt };
    });
    const director = covering((p) => {
      const s = signed.find((x) => x.subjectId === register!.id && x.part === p.semester);
      return s && s.signedAt >= p.publishedAt ? { userId: s.signedByUserId, at: s.signedAt } : undefined;
    });
    const corrected = published.some((p) => p.correctionRequestId && head?.at && p.publishedAt > head.at);
    const roles: RoleApproval[] = [
      ['Head of Grade', head && corrected ? { ...head, note: 'Approved before a later mark correction' } : head],
      ['Registrar', covering((p) => ({ userId: p.publishedByUserId, at: p.publishedAt }))],
      ['School Director', director],
    ];
    return { semesters: [...new Set(published.map((p) => p.semester))].sort(), approvals: roles };
  });
}

/** `semesters`: the published ones, which are all that the signatures cover. */
export interface ResultSignatures {
  semesters: number[];
  lines: SignatureLine[];
}
export async function resultSignatures(prisma: PrismaService, scopes: ResultScope[]): Promise<ResultSignatures[]> {
  const found = await resultApprovals(prisma, scopes);
  const lines = await signatureLines(prisma, found.map((f) => f.approvals));
  return found.map((f, i) => ({ semesters: f.semesters, lines: lines[i]! }));
}
