import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface IssueContractDto {
  employeeId: string;
  contractType: 'Permanent' | 'FixedTerm' | 'Probation';
  startDate: string | Date;
  endDate?: string | Date;
  salaryEtb: number;
  documentFileId?: string;
}

/**
 * Enterprise Staff Employment Contract Lifecycle & Versioning Service
 * Source Authority: MOD-06, BR-016
 *
 * Rules:
 * - Contracts are versioned per employee (versionNo auto-increments)
 * - Only one active contract per employee at a time (previous becomes Superseded)
 * - Salary must be positive (> 0 ETB)
 * - For FixedTerm and Probation contracts, endDate is required and must exceed startDate
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class EmploymentContractService {
  private readonly logger = new Logger(EmploymentContractService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Issue new contract or revision for an employee (BR-016)
   */
  async issueContract(dto: IssueContractDto, actorUserId: string) {
    if (dto.salaryEtb <= 0) {
      throw Errors.validation('Salary must be a positive amount in ETB.');
    }

    const startDate = new Date(dto.startDate);
    const endDate = dto.endDate ? new Date(dto.endDate) : undefined;

    if (['FixedTerm', 'Probation'].includes(dto.contractType)) {
      if (!endDate) {
        throw Errors.validation(
          `End date is mandatory for '${dto.contractType}' contracts.`,
        );
      }
      if (startDate >= endDate) {
        throw Errors.validation('Contract start date must precede end date.');
      }
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      include: { person: true },
    });

    if (!employee) {
      throw Errors.notFound(`Employee ${dto.employeeId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      // Find latest version
      const latestContract = await tx.employmentContract.findFirst({
        where: { employeeId: dto.employeeId },
        orderBy: { versionNo: 'desc' },
      });

      const nextVersion = (latestContract?.versionNo || 0) + 1;

      // Supersede previous active contracts
      await tx.employmentContract.updateMany({
        where: { employeeId: dto.employeeId, status: 'Active' },
        data: { status: 'Superseded' },
      });

      const newContract = await tx.employmentContract.create({
        data: {
          employeeId: dto.employeeId,
          versionNo: nextVersion,
          contractType: dto.contractType,
          startDate,
          endDate,
          salaryEtb: dto.salaryEtb,
          documentFileId: dto.documentFileId || null,
          status: 'Active',
        },
      });

      // Write Audit Log (SC-21)
      await this.audit.log(
        {
          entityType: 'EmploymentContract',
          entityId: newContract.id,
          action: 'CREATE',
          actorUserId,
          afterState: {
            employeeId: dto.employeeId,
            versionNo: nextVersion,
            contractType: dto.contractType,
            salaryEtb: dto.salaryEtb,
          },
        },
        tx,
      );

      this.logger.log(
        `Issued ${dto.contractType} contract v${nextVersion} for employee ${employee.employeeCode}`,
      );

      return newContract;
    });
  }

  /**
   * Terminate active contract
   */
  async terminateContract(contractId: string, actorUserId: string, reason: string) {
    if (!reason || reason.trim().length < 10) {
      throw Errors.validation(
        'A documented institutional reason (minimum 10 characters) is required to terminate an employment contract.',
      );
    }

    const contract = await this.prisma.employmentContract.findUnique({
      where: { id: contractId },
    });

    if (!contract) {
      throw Errors.notFound(`Contract ${contractId} not found.`);
    }

    const updated = await this.prisma.employmentContract.update({
      where: { id: contractId },
      data: { status: 'Terminated' },
    });

    await this.audit.log({
      entityType: 'EmploymentContract',
      entityId: contractId,
      action: 'REVOKE',
      actorUserId,
      beforeState: { status: contract.status },
      afterState: { status: 'Terminated', reason },
    });

    this.logger.log(`Contract ${contractId} terminated: ${reason}`);
    return updated;
  }

  /**
   * Get active contract for employee
   */
  async getActiveContract(employeeId: string) {
    return await this.prisma.employmentContract.findFirst({
      where: { employeeId, status: 'Active' },
    });
  }

  /** Aggregate payroll summary without loading all contract/employee/person rows into Node. */
  async getContractSummary(): Promise<{
    monthlyPayrollEtb: number;
    permanentCount: number;
    fixedTermCount: number;
    totalActiveContracts: number;
  }> {
    if (typeof (this.prisma.employmentContract as any).groupBy === 'function') {
      const groups = await this.prisma.employmentContract.groupBy({
        by: ['contractType'],
        where: { status: 'Active' },
        _sum: { salaryEtb: true },
        _count: { _all: true },
      });
      let monthlyPayrollEtb = 0;
      let permanentCount = 0;
      let fixedTermCount = 0;
      let totalActiveContracts = 0;
      for (const g of groups) {
        const cnt = g._count?._all ?? 0;
        totalActiveContracts += cnt;
        monthlyPayrollEtb += Number(g._sum?.salaryEtb ?? 0);
        if (g.contractType === 'Permanent') permanentCount += cnt;
        else fixedTermCount += cnt;
      }
      return { monthlyPayrollEtb, permanentCount, fixedTermCount, totalActiveContracts };
    }
    const res = await this.listContracts({ status: 'Active' });
    return res.summary;
  }

  /**
   * List all employment contracts with confidential payroll summary (TC-055: HR / Director / Admin only)
   */
  async listContracts(filters?: { status?: string; search?: string }) {
    const search = filters?.search?.trim().toLowerCase();
    const [contracts, departments] = await Promise.all([
      this.prisma.employmentContract.findMany({
        where: filters?.status && filters.status !== 'ALL' ? { status: filters.status } : undefined,
        include: {
          employee: {
            include: { person: true },
          },
        },
        orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
    ]);

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));

    const mapped = contracts.map((c) => {
      const fullName =
        `${c.employee.person.firstName} ${c.employee.person.middleName} ${c.employee.person.lastName}`
          .replace(/\s+/g, ' ')
          .trim();
      return {
        id: c.id,
        employeeId: c.employeeId,
        employeeCode: c.employee.employeeCode,
        employeeName: fullName,
        departmentName: c.employee.departmentId
          ? deptMap.get(c.employee.departmentId) || 'Academic Department'
          : 'Unassigned',
        jobTitle: c.employee.jobTitle,
        versionNo: c.versionNo,
        contractType: c.contractType,
        startDate: c.startDate,
        endDate: c.endDate,
        salaryEtb: Number(c.salaryEtb),
        status: c.status,
        hireDate: c.employee.hireDate,
        createdAt: c.createdAt,
      };
    });

    const filtered = search
      ? mapped.filter(
          (item) =>
            item.employeeName.toLowerCase().includes(search) ||
            item.employeeCode.toLowerCase().includes(search) ||
            item.departmentName.toLowerCase().includes(search),
        )
      : mapped;

    const activeOnly = mapped.filter((m) => m.status === 'Active');
    const monthlyPayrollEtb = activeOnly.reduce((sum, item) => sum + item.salaryEtb, 0);
    const permanentCount = activeOnly.filter((m) => m.contractType === 'Permanent').length;
    const fixedTermCount = activeOnly.filter((m) => m.contractType !== 'Permanent').length;

    return {
      contracts: filtered,
      summary: {
        monthlyPayrollEtb,
        permanentCount,
        fixedTermCount,
        totalActiveContracts: activeOnly.length,
      },
    };
  }
}
