import { Injectable } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { ConsolidatedResultsService } from './consolidated-results.service.js';
import { directorReviewStages } from './director-review.js';
import { loadMarkSheetRows } from './mark-sheet-rows.js';
import { MarkVerificationService } from './mark-verification.service.js';

/** The Director's page of mark sheets a Department Head or Head of Grade may not decide themselves (IC-05). */
@Injectable()
export class DirectorMarksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: MarkVerificationService,
    private readonly consolidated: ConsolidatedResultsService,
  ) {}

  async count() {
    return { total: (await directorReviewStages(this.prisma)).size };
  }

  async list() {
    const stages = await directorReviewStages(this.prisma);
    if (stages.size === 0) return { sheets: [] };
    const rows = await loadMarkSheetRows(this.prisma, { sheetIds: [...stages.keys()] });
    return {
      sheets: rows.map((r) => ({
        id: r.id,
        insteadOf: stages.get(r.id)!,
        examinationName: r.examinationName,
        subjectName: r.subjectName,
        sectionName: r.sectionName ?? '',
        submittedByName: r.submittedByName ?? 'Teacher',
        submittedAt: new Date(r.submittedAt ?? r.createdAt).toISOString(),
        components: r.components,
        lines: r.lines,
        approvals: r.approvals,
      })),
    };
  }

  async review(dto: { markSubmissionId: string; decision: 'Approved' | 'Returned'; comments?: string }, directorUserId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(String(dto?.markSubmissionId ?? ''))) throw Errors.validation('Choose a mark sheet.');
    if (dto.decision === 'Approved') await this.assertSheetComplete(dto.markSubmissionId);
    const { submission } = await this.verification.reviewAsDirector(dto, directorUserId);
    return { id: submission.id, status: submission.status };
  }

  /** The last approval before the Registrar needs every student's marks, as it does for the Head of Grade. */
  private async assertSheetComplete(id: string) {
    const sheet = await this.prisma.markSubmission.findUnique({ where: { id }, select: { examinationId: true, sectionId: true, status: true } });
    if (sheet?.status !== 'SubjectApproved') return;
    const view = await this.consolidated.build(sheet.examinationId, { sectionId: sheet.sectionId });
    const course = view.courseSheets.find((c) => c.markSubmissionId === id);
    const problems = (course?.studentsWithIssues ?? 0) + (course?.studentsMissingFromSheet ?? 0);
    if (problems > 0) {
      throw Errors.conflict(`${problems} student(s) have missing marks on this sheet. Return it to the teacher.`, 'RESULTS_INCOMPLETE');
    }
  }
}
