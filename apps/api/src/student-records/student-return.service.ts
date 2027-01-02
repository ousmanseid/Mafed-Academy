import { Injectable, Optional } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { AuditLogService } from '../audit/audit-log.service.js';
import type { SmisSession } from '../auth/session.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { ensureReturningInvoiceTx } from '../finance/enrollment-billing.js';
import { readReturn, type ReturnTarget } from './student-return.js';

/** A former student comes back: old fees and the grade are checked, then the new year is billed before the registration. */
@Injectable()
export class StudentReturnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  check(target: ReturnTarget) {
    return readReturn(this.prisma, target);
  }

  /** Opens the return for that year and makes its invoice from the approved tariff. Asked for twice, it stays one. */
  async start(target: ReturnTarget & { streamId?: string }, session: SmisSession) {
    const now = await readReturn(this.prisma, target);
    if (now.problems.length > 0) throw Errors.conflict(now.problems.join(' '), 'RETURN_NOT_ALLOWED');
    const { student, grade } = now;
    const stream = target.streamId ? await this.prisma.stream.findUnique({ where: { id: target.streamId }, select: { name: true } }) : null;
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM student WHERE id = ${student.id}::uuid FOR UPDATE`;
        const existing = await tx.returningCase.findUnique({ where: { studentId_academicYearId: { studentId: student.id, academicYearId: target.academicYearId } } });
        if (existing && existing.status !== 'Enrolled' && existing.targetGrade !== grade.name) {
          const invoice = await tx.invoice.findFirst({ where: { returningCaseId: existing.id, status: { not: 'Cancelled' } }, select: { id: true, payments: { where: { status: { notIn: ['Failed', 'Timeout'] } }, take: 1, select: { id: true } } } });
          if (invoice?.payments.length) throw Errors.conflict(`A payment for ${existing.targetGrade} was already made. Ask Finance before you change the grade.`, 'RETURN_ALREADY_PAID');
          if (invoice) await tx.invoice.update({ where: { id: invoice.id }, data: { status: 'Cancelled' } });
        }
        const open = { targetGrade: grade.name, streamRequested: stream?.name ?? null, currentGrade: student.lastGrade ?? grade.name, promotionStatus: 'Checked' };
        const row = existing
          ? await tx.returningCase.update({
              where: { id: existing.id },
              data: existing.status === 'Enrolled' || existing.targetGrade !== grade.name ? { ...open, status: 'Awaiting Payment', financeCleared: false, financeStatus: 'Pending', registrarStatus: 'PendingFinance' } : open,
            })
          : await tx.returningCase.create({
              data: { ...open, caseCode: `RET-${new Date().getFullYear()}-${student.id.slice(0, 8).toUpperCase()}-${target.academicYearId.slice(0, 4).toUpperCase()}`, studentId: student.id, academicYearId: target.academicYearId, status: 'Awaiting Payment' },
            });
        await ensureReturningInvoiceTx(tx, { returningCaseId: row.id, studentId: student.id, academicYearId: target.academicYearId, gradeId: grade.id });
        await this.audit.log(
          { actorUserId: session.userId, actorCode: session.actorCode, action: 'RETURNING_CASE_CREATED', entityType: 'ReturningCase', entityId: row.id, afterState: { caseCode: row.caseCode, studentCode: student.studentCode, targetGrade: grade.name } },
          tx,
        );
      },
      { timeout: 20_000 },
    );
    for (const domain of ['registrar', 'finance', 'students'] as const) this.realtime?.publish({ domain, action: 'RETURNING_CASE_CREATED', targetStudentId: student.id });
    return readReturn(this.prisma, target);
  }
}

