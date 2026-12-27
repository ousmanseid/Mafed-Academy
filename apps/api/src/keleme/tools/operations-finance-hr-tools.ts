import { DOCUMENT_FEE_INVOICE, NOT_DOCUMENT_FEES } from '../../finance/document-fee.js';
import { ActorCode } from '@mafed/shared';
import { z } from 'zod';
import type { PrismaService } from '../../database/prisma.service.js';
import type { InstitutionalMetricsService } from '../../reports/institutional-metrics.service.js';
import type { SystemHealthService } from '../../health/system-health.service.js';
import type { InstitutionalRequestService } from '../../communications/institutional-request.service.js';
import type { KelemeCacheService } from '../keleme-cache.service.js';
import {
  ALL_STAFF_WITH_EMPLOYEES,
  type KelemeRegisteredTool,
} from '../keleme-tools.types.js';
import {
  callerRoleSet,
  formatPersonName,
  isoDate,
  resolveAuthorizedStudent,
  round2,
  toNumber,
} from './tool-helpers.js';

export interface OperationsToolDeps {
  prisma: PrismaService;
  metricsService?: InstitutionalMetricsService;
  systemHealth?: SystemHealthService;
  requestService?: InstitutionalRequestService;
  cache?: KelemeCacheService;
}

export function buildOperationsFinanceHrTools(deps: OperationsToolDeps): KelemeRegisteredTool<any>[] {
  const { prisma, metricsService, systemHealth, requestService, cache } = deps;

  return [
    {
      name: 'get_public_admissions_status',
      description: 'Check open admission campaigns, application dates, grade seat capacities, approved new-applicant registration fee (if configured), and required documents.',
      category: 'admissions',
      mode: 'read',
      allowedActors: 'PUBLIC_AND_ALL',
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: [
        'admission open',
        'admissions open',
        'currently open',
        'apply',
        'campaign',
        'application fee',
        'registration fee',
        'seat capacity',
        'required documents',
        'documents required',
        'bole bulbula',
        'campus',
        'contact',
      ],
      execute: async () => {
        const now = new Date();
        const [activeCampaign, grades, activeFeeVersion] = await Promise.all([
          prisma.admissionCampaign.findFirst({
            where: { status: 'Active' },
            include: { seatCapacities: { select: { gradeId: true, approvedSeats: true, reservedSeats: true } } },
            orderBy: { createdAt: 'desc' },
          }),
          prisma.grade.findMany({
            where: { isActive: true },
            select: { id: true, name: true, gradeNumber: true },
            orderBy: { gradeNumber: 'asc' },
            take: 50,
          }),
          prisma.feeVersion.findFirst({
            where: {
              status: { in: ['Approved', 'Active'] },
              effectiveFrom: { lte: now },
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
            },
            include: { feeItems: { where: { category: { in: ['Application', 'Registration'] } } } },
            orderBy: { versionNo: 'desc' },
          }),
        ]);

        const gradeMap = new Map(grades.map((g) => [g.id, g.name]));
        const capacities = (activeCampaign?.seatCapacities ?? []).map((c) => ({
          grade: gradeMap.get(c.gradeId) ?? c.gradeId,
          approvedSeats: c.approvedSeats,
          reservedSeats: c.reservedSeats,
          remainingSeats: Math.max(0, c.approvedSeats - c.reservedSeats),
        }));

        const appFees = (activeFeeVersion?.feeItems ?? []).map((f) => ({
          description: f.description || f.category,
          amountEtb: toNumber(f.amountEtb),
          grade: f.gradeId ? gradeMap.get(f.gradeId) ?? 'Specific Grade' : 'All Applicant Grades',
        }));

        return {
          ok: true,
          sourceLabel: 'Public Admissions & Approved Application Tariff API',
          office: 'Admissions Office',
          observedAt: now.toISOString(),
          scope: activeCampaign ? activeCampaign.name : 'Admissions Overview',
          summary: [
            activeCampaign
              ? `Admissions are OPEN for '${activeCampaign.name}' (${isoDate(activeCampaign.opensAt)} to ${isoDate(activeCampaign.closesAt)}).`
              : 'No active admission campaign is currently open.',
            appFees.length > 0
              ? `Approved application fee (NEW applicants only): ${appFees.map((f) => `${f.amountEtb} ETB (${f.grade})`).join(', ')} from tariff v${activeFeeVersion?.versionNo}.`
              : activeCampaign?.applicationFeeRequired
                ? 'Application fee is marked required, pending an effective Director-approved Application tariff.'
                : 'No active Application fee tariff is currently configured.',
            'New Grade 9 applicants need Grade 8 Ministry result only; Grade 10+ transfer applicants need Grade 8 Ministry result + Grade 9 records.',
          ].join(' '),
          data: {
            isOpen: Boolean(activeCampaign),
            campaign: activeCampaign
              ? {
                name: activeCampaign.name,
                opensAt: isoDate(activeCampaign.opensAt),
                closesAt: isoDate(activeCampaign.closesAt),
                allowGrade9Transfer: activeCampaign.allowGrade9Transfer,
                applicationFeeRequired: activeCampaign.applicationFeeRequired,
              }
              : null,
            seatCapacities: capacities,
            approvedApplicationFees: appFees,
            contactEmail: 'mafedacademyteam@gmail.com',
            campus: 'Bole Bulbula, Addis Ababa, Ethiopia',
          },
        };
      },
    },

    {
      name: 'track_my_admission_application',
      description: 'Check admission application status, missing/verified documents, payment requirement, and offer status with strict ownership verification.',
      category: 'admissions',
      mode: 'read',
      allowedActors: 'PUBLIC_AND_ALL',
      inputSchema: z.object({
        applicationNumber: z.string().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          applicationNumber: { type: 'string', description: 'Application number (staff lookup or verification match).' },
        },
      },
      triggerKeywords: ['my application', 'application status', 'can i submit without paying', 'missing document', 'admission offer', 'applicant', 'APP-'],
      execute: async (args, caller) => {
        const roles = callerRoleSet(caller);
        const isStaffAdmissions =
          roles.has(ActorCode.ACT_01) ||
          roles.has(ActorCode.ACT_02) ||
          roles.has(ActorCode.ACT_03) ||
          roles.has(ActorCode.ACT_04) ||
          roles.has(ActorCode.ACT_05);

        if (caller.isAnonymous && !roles.has(ActorCode.ACT_13)) {
          return {
            ok: false,
            sourceLabel: 'Applicant Tracking API',
            office: 'Admissions Office',
            observedAt: new Date().toISOString(),
            scope: 'Public Visitor',
            summary:
              'Application records are private. Please sign in to the Applicant Portal (or use /admissions/status with your application code and registered email) so Keleme can verify your ownership.',
            deniedReason: 'ANONYMOUS_OWNERSHIP_REQUIRED',
          };
        }

        let application: any = null;
        if (isStaffAdmissions && args.applicationNumber?.trim()) {
          application = await prisma.application.findUnique({
            where: { applicationNumber: args.applicationNumber.trim() },
            include: { applicationDocuments: true, admissionDecisions: { orderBy: { decidedAt: 'desc' }, take: 1 }, offers: { orderBy: { createdAt: 'desc' }, take: 1 } },
          });
        } else {
          // Non-staff: STRICTLY derive ownership from signed-in userId / email / verified guardian link — never guess!
          const ownershipOr: any[] = [];
          if (caller.userId) {
            ownershipOr.push({ applicantUserId: caller.userId }, { submittedByUserId: caller.userId });
          }
          if (caller.email) {
            ownershipOr.push({ applicantEmail: { equals: caller.email, mode: 'insensitive' } });
          }
          if (caller.personId && roles.has(ActorCode.ACT_12)) {
            const g = await prisma.guardian.findUnique({ where: { personId: caller.personId }, select: { id: true } });
            if (g) ownershipOr.push({ guardianId: g.id });
          }
          if (ownershipOr.length === 0) {
            return {
              ok: false,
              sourceLabel: 'Applicant Tracking API',
              office: 'Admissions Office',
              observedAt: new Date().toISOString(),
              scope: 'Denied',
              summary: 'Unable to verify ownership of an admission application from your current session.',
              deniedReason: 'OWNERSHIP_UNVERIFIED',
            };
          }

          application = await prisma.application.findFirst({
            where: {
              OR: ownershipOr,
              ...(args.applicationNumber?.trim() ? { applicationNumber: args.applicationNumber.trim() } : {}),
            },
            include: {
              applicationDocuments: true,
              admissionDecisions: { orderBy: { decidedAt: 'desc' }, take: 1 },
              offers: { orderBy: { createdAt: 'desc' }, take: 1 },
            },
            orderBy: { updatedAt: 'desc' },
          });
        }

        if (!application) {
          return {
            ok: true,
            sourceLabel: 'Applicant Tracking API',
            office: 'Admissions Office',
            observedAt: new Date().toISOString(),
            scope: 'Applicant Ownership Checked',
            summary: isStaffAdmissions
              ? `No application found matching '${args.applicationNumber || ''}'.`
              : 'No admission application linked to your signed-in account was found (unowned application numbers cannot be inspected).',
            data: null,
          };
        }

        const appInvoices = await prisma.invoice.findMany({
          where: { applicationId: application.id, status: { not: 'Cancelled' } },
          include: { payments: { select: { status: true, amount: true, provider: true, verifiedAt: true } } },
          take: 25,
        });

        const totalBilled = round2(appInvoices.reduce((s, inv) => s + toNumber(inv.totalAmountEtb), 0));
        const verifiedPaid = round2(
          appInvoices.reduce(
            (s, inv) =>
              s +
              inv.payments
                .filter((p) => ['Verified', 'Allocated', 'Receipted'].includes(p.status))
                .reduce((ps, p) => ps + toNumber(p.amount), 0),
            0,
          ),
        );
        const outstandingFee = round2(Math.max(0, totalBilled - verifiedPaid));
        const docsSummary = (application.applicationDocuments ?? []).map((d: any) => ({
          documentType: d.documentType,
          verificationStatus: d.verificationStatus,
        }));
        const unverifiedDocs = docsSummary.filter((d: any) => d.verificationStatus !== 'Verified');

        return {
          ok: true,
          sourceLabel: 'Admissions Application Status & Payment Verification API',
          office: 'Admissions & Registrar Office',
          observedAt: new Date().toISOString(),
          scope: `Application ${application.applicationNumber}`,
          summary: [
            `Application ${application.applicationNumber} (${application.pathway}, Grade ${application.gradeLevel || ''}): Status=${application.status}, Finance=${application.financeStatus || 'Pending'}, Registrar=${application.registrarStatus || 'NotReady'}.`,
            outstandingFee > 0
              ? `Application fee balance remaining: ${outstandingFee} ETB (final submission requires server-verified payment; payment alone does not approve admission).`
              : totalBilled > 0
                ? 'Application fee payment is verified.'
                : 'No unpaid application invoice is attached.',
            `Documents: ${docsSummary.length} uploaded (${unverifiedDocs.length} pending/rejected).`,
            application.offers?.[0] ? `Offer status: ${application.offers[0].status}.` : '',
          ]
            .filter(Boolean)
            .join(' '),
          data: {
            applicationNumber: application.applicationNumber,
            status: application.status,
            pathway: application.pathway,
            financeStatus: application.financeStatus,
            registrarStatus: application.registrarStatus,
            documents: docsSummary,
            applicationFeeTotalEtb: totalBilled,
            applicationFeePaidVerifiedEtb: verifiedPaid,
            applicationFeeOutstandingEtb: outstandingFee,
            latestDecision: application.admissionDecisions?.[0] ?? null,
            latestOffer: application.offers?.[0] ?? null,
          },
        };
      },
    },

    {
      name: 'list_admissions_queue_and_stats',
      description: 'Analyze admission application counts by stage, pending document screenings, and campaign seat fill statistics for Admissions, Registrar, Director, Admin.',
      category: 'analytics',
      mode: 'read',
      allowedActors: [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01],
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['admission statistic', 'applications need review', 'document review', 'seat fill', 'waiting admission', 'applicants count'],
      execute: async () => {
        const [grouped, campaigns, pendingDocsCount] = await Promise.all([
          prisma.application.groupBy({
            by: ['status'],
            _count: { _all: true },
          }),
          prisma.admissionCampaign.findMany({
            where: { status: { not: 'Archived' } },
            include: { seatCapacities: { select: { approvedSeats: true, reservedSeats: true } } },
            orderBy: { createdAt: 'desc' },
            take: 3,
          }),
          prisma.applicationDocument.count({ where: { verificationStatus: 'Pending' } }),
        ]);

        const byStatus: Record<string, number> = {};
        let total = 0;
        for (const g of grouped) {
          const cnt = g._count._all;
          byStatus[g.status] = cnt;
          total += cnt;
        }

        const totalSeats = campaigns[0]?.seatCapacities?.reduce((s, c) => s + c.approvedSeats, 0) ?? 0;
        const reservedSeats = campaigns[0]?.seatCapacities?.reduce((s, c) => s + c.reservedSeats, 0) ?? 0;

        return {
          ok: true,
          sourceLabel: 'Admissions Pipeline & Campaign Analytics API',
          office: 'Admissions Office',
          observedAt: new Date().toISOString(),
          scope: campaigns[0] ? campaigns[0].name : 'All Admission Campaigns',
          summary: `Total applications: ${total} (Submitted=${byStatus.Submitted ?? 0}, UnderReview=${byStatus.UnderReview ?? 0}, NeedsCorrection=${byStatus.NeedsCorrection ?? 0}, Approved=${byStatus.ApprovedByAdmissions ?? 0}, PaymentVerified=${byStatus.PaymentVerified ?? 0}, Enrolled=${byStatus.Enrolled ?? 0}). Pending documents: ${pendingDocsCount}. Reserved seats: ${reservedSeats}/${totalSeats}.`,
          data: {
            totalApplications: total,
            countsByStatus: byStatus,
            pendingDocumentReviews: pendingDocsCount,
            seatSummary: { reservedSeats, totalApprovedSeats: totalSeats },
          },
        };
      },
    },

    {
      name: 'get_my_financial_ledger',
      description:
        'Retrieve signed-in student or verified child invoices, fee items, due dates, tariff versions, verified payments, receipts, outstanding balance, and anomalous registration fee checks.',
      category: 'finance',
      mode: 'read',
      allowedActors: [ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_01],
      inputSchema: z.object({
        childOrStudentId: z.string().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          childOrStudentId: { type: 'string', description: 'Optional verified child student ID or staff lookup student ID.' },
        },
      },
      triggerKeywords: [
        'how much do i owe',
        'my fee',
        'my balance',
        'outstanding',
        'did my payment arrive',
        'why do i see a fee',
        'my invoice',
        'my receipt',
        'monthly obligation',
        'tuition',
        'chapa',
      ],
      execute: async (args, caller) => {
        const target = await resolveAuthorizedStudent(prisma, caller, args.childOrStudentId, 'financial');
        if (!target.ok || !target.studentId) {
          return {
            ok: false,
            sourceLabel: 'Student Finance Ledger API',
            office: 'Finance & Bursar Office',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: target.error || 'Access denied.',
            deniedReason: target.error,
          };
        }

        const enrollments = await prisma.studentEnrollment.findMany({
          where: { studentId: target.studentId },
          orderBy: { enrolledAt: 'desc' },
          select: { id: true, status: true, academicYearId: true, pathway: true },
          take: 25,
        });
        const enrollmentIds = enrollments.map((e) => e.id);
        const hasActiveEnrollment = enrollments.some((e) => ['Active', 'Repeating', 'Completed'].includes(e.status));

        const [invoices, studentPayments] = await Promise.all([
          enrollmentIds.length > 0
            ? prisma.invoice.findMany({
              where: { studentEnrollmentId: { in: enrollmentIds }, status: { not: 'Cancelled' } },
              include: {
                feeVersion: { select: { name: true, versionNo: true, status: true } },
                invoiceItems: { include: { feeItem: { select: { category: true, description: true, dueDate: true } } } },
                monthlyObligations: { orderBy: { periodNo: 'asc' } },
                payments: {
                  include: { receipt: { select: { receiptNumber: true, issuedAt: true, amountEtb: true } } },
                  orderBy: { createdAt: 'desc' },
                },
              },
              orderBy: { issuedAt: 'desc' },
              take: 50,
            })
            : Promise.resolve([]),
          prisma.payment.findMany({
            where: { studentId: target.studentId },
            include: { receipt: { select: { receiptNumber: true, issuedAt: true, amountEtb: true } } },
            orderBy: { createdAt: 'desc' },
            take: 15,
          }),
        ]);

        let totalInvoicedEtb = 0;
        let totalVerifiedPaidEtb = 0;
        const flaggedAnomalies: Array<{ invoiceNumber: string; issue: string }> = [];

        const formattedInvoices = invoices.map((inv) => {
          const invTotal = toNumber(inv.totalAmountEtb);
          const verifiedPaid = round2(
            inv.payments
              .filter((p) => ['Verified', 'Allocated', 'Receipted'].includes(p.status))
              .reduce((s, p) => s + toNumber(p.amount), 0),
          );
          const pendingPayments = inv.payments.filter((p) => ['Initiated', 'Pending'].includes(p.status));

          totalInvoicedEtb += invTotal;
          totalVerifiedPaidEtb += verifiedPaid;

          const items = inv.invoiceItems.map((it) => {
            const cat = it.feeItem?.category || 'Fee';
            if (hasActiveEnrollment && ['Application', 'Registration'].includes(cat)) {
              flaggedAnomalies.push({
                invoiceNumber: inv.invoiceNumber,
                issue: `New-applicant ${cat} fee (${toNumber(it.amountEtb)} ETB) appears on an already-enrolled student invoice — must be flagged for Finance review per owner rule.`,
              });
            }
            return {
              description: it.description || it.feeItem?.description || cat,
              category: cat,
              amountEtb: toNumber(it.amountEtb),
              dueDate: it.feeItem?.dueDate ? isoDate(it.feeItem.dueDate) : null,
            };
          });

          const unpaidObligations = inv.monthlyObligations.filter((o) => o.status !== 'Paid');
          const nextDue = unpaidObligations[0]?.dueDate ? isoDate(unpaidObligations[0].dueDate) : items.find((i) => i.dueDate)?.dueDate || null;

          return {
            invoiceNumber: inv.invoiceNumber,
            status: inv.status,
            tariff: inv.feeVersion ? `${inv.feeVersion.name} (v${inv.feeVersion.versionNo})` : 'Official Tariff',
            totalAmountEtb: invTotal,
            verifiedPaidEtb: verifiedPaid,
            remainingBalanceEtb: round2(Math.max(0, invTotal - verifiedPaid)),
            nextDueDate: nextDue,
            items,
            pendingProviderPaymentsCount: pendingPayments.length,
            receiptNumbers: inv.payments.map((p) => p.receipt?.receiptNumber).filter(Boolean),
          };
        });

        totalInvoicedEtb = round2(totalInvoicedEtb);
        totalVerifiedPaidEtb = round2(totalVerifiedPaidEtb);
        const outstandingBalanceEtb = round2(Math.max(0, totalInvoicedEtb - totalVerifiedPaidEtb));

        const recentPayments = studentPayments.map((p) => ({
          provider: p.provider,
          method: p.paymentMethod || p.provider,
          amountEtb: toNumber(p.amount),
          status: p.status,
          verifiedAt: p.verifiedAt ? isoDate(p.verifiedAt) : null,
          receiptNumber: p.receipt?.receiptNumber ?? null,
        }));

        return {
          ok: true,
          sourceLabel: 'Authoritative Finance Ledger & Invoice API (ETB)',
          office: 'Finance & Bursar Office',
          observedAt: new Date().toISOString(),
          scope: target.scope || target.studentCode || 'Student Finance',
          summary: [
            `Student ${target.studentCode}: Total Invoiced=${totalInvoicedEtb} ETB, Verified Paid=${totalVerifiedPaidEtb} ETB, Outstanding Balance=${outstandingBalanceEtb} ETB across ${formattedInvoices.length} active invoice(s).`,
            flaggedAnomalies.length > 0
              ? `FINANCE ANOMALY DETECTED: ${flaggedAnomalies.map((a) => `${a.invoiceNumber}: ${a.issue}`).join(' ')}`
              : '',
          ]
            .filter(Boolean)
            .join(' '),
          data: {
            studentCode: target.studentCode,
            currency: 'ETB',
            totalInvoicedEtb,
            totalVerifiedPaidEtb,
            outstandingBalanceEtb,
            flaggedAnomalies,
            invoices: formattedInvoices,
            recentPayments,
          },
        };
      },
    },

    {
      name: 'get_finance_tariffs_and_summary',
      description: 'Inspect Proposed fee tariffs awaiting Director approval, active effective tariffs, future-dated tariffs, refunds, and collection arrears totals.',
      category: 'finance',
      mode: 'read',
      allowedActors: [
        ActorCode.ACT_07,
        ActorCode.ACT_03,
        ActorCode.ACT_02,
        ActorCode.ACT_01,
        ActorCode.ACT_15,
        ActorCode.ACT_11,
        ActorCode.ACT_12,
        ActorCode.ACT_13,
      ],
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: [
        'tariff',
        'awaiting approval',
        'fee version',
        'active fee',
        'approved fee',
        'outstanding fee summary',
        'collection',
        'refund',
        'quarantine',
      ],
      execute: async (_args, caller) => {
        const roles = callerRoleSet(caller);
        const isFinanceOrLeadership =
          roles.has(ActorCode.ACT_07) ||
          roles.has(ActorCode.ACT_03) ||
          roles.has(ActorCode.ACT_02) ||
          roles.has(ActorCode.ACT_01) ||
          roles.has(ActorCode.ACT_15);

        const now = new Date();
        const versions = await prisma.feeVersion.findMany({
          where: isFinanceOrLeadership
            ? NOT_DOCUMENT_FEES
            : {
              status: { in: ['Approved', 'Active'] },
              effectiveFrom: { lte: now },
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
            },
          include: { feeItems: true },
          orderBy: { versionNo: 'desc' },
          take: 12,
        });

        const proposedTariffs = versions
          .filter((v) => v.status === 'Proposed')
          .map((v) => ({
            id: v.id,
            name: v.name,
            versionNo: v.versionNo,
            effectiveFrom: isoDate(v.effectiveFrom),
            itemCount: v.feeItems.length,
            totalItemsAmountEtb: round2(v.feeItems.reduce((s, i) => s + toNumber(i.amountEtb), 0)),
          }));

        const activeTariffs = versions
          .filter((v) => ['Approved', 'Active'].includes(v.status) && new Date(v.effectiveFrom) <= now && (!v.effectiveTo || new Date(v.effectiveTo) >= now))
          .map((v) => ({
            name: v.name,
            versionNo: v.versionNo,
            effectiveFrom: isoDate(v.effectiveFrom),
            effectiveTo: v.effectiveTo ? isoDate(v.effectiveTo) : null,
            items: v.feeItems.map((i) => ({
              category: i.category,
              description: i.description,
              amountEtb: toNumber(i.amountEtb),
              dueDate: i.dueDate ? isoDate(i.dueDate) : null,
            })),
          }));

        if (!isFinanceOrLeadership) {
          return {
            ok: true,
            sourceLabel: 'Approved Effective Fee Schedule API',
            office: 'Finance & Bursar Office',
            observedAt: now.toISOString(),
            scope: 'Active Approved Tariffs',
            summary:
              activeTariffs.length > 0
                ? `Active effective fee tariff: ${activeTariffs[0]!.name} (v${activeTariffs[0]!.versionNo}, effective ${activeTariffs[0]!.effectiveFrom}) with ${activeTariffs[0]!.items.length} fee items.`
                : 'No currently effective approved fee tariff is active in the database.',
            data: { activeTariffs },
          };
        }

        const [invoiceAgg, paidAgg, refundsPending, applicantInvoiceCount, studentInvoiceCount] = await Promise.all([
          prisma.invoice.aggregate({ where: { status: { not: 'Cancelled' }, transferRequestId: null, documentRequestId: null }, _sum: { totalAmountEtb: true }, _count: { _all: true } }),
          prisma.payment.aggregate({ where: { status: { in: ['Verified', 'Allocated', 'Receipted'] }, NOT: { invoice: DOCUMENT_FEE_INVOICE } }, _sum: { amount: true }, _count: { _all: true } }),
          prisma.refund.count({ where: { status: 'Pending' } }),
          prisma.invoice.count({ where: { applicationId: { not: null }, status: { not: 'Cancelled' } } }),
          prisma.invoice.count({ where: { studentEnrollmentId: { not: null }, transferRequestId: null, documentRequestId: null, status: { not: 'Cancelled' } } }),
        ]);

        const totalInvoicedEtb = round2(toNumber(invoiceAgg._sum.totalAmountEtb));
        const totalCollectedEtb = round2(toNumber(paidAgg._sum.amount));
        const totalOutstandingEtb = round2(Math.max(0, totalInvoicedEtb - totalCollectedEtb));

        return {
          ok: true,
          sourceLabel: 'Finance Tariffs, Approvals & Collection Summary API',
          office: 'Finance & Director Approval Workflow',
          observedAt: now.toISOString(),
          scope: 'Institutional Finance Overview',
          summary: [
            `Tariffs awaiting Director approval (Proposed): ${proposedTariffs.length}${proposedTariffs.length > 0 ? ` (${proposedTariffs.map((t) => `${t.name} v${t.versionNo}`).join(', ')})` : ''}.`,
            `Active effective tariffs: ${activeTariffs.length}.`,
            `Ledger totals: Invoiced=${totalInvoicedEtb} ETB across ${invoiceAgg._count._all} invoices (Student=${studentInvoiceCount}, Applicant=${applicantInvoiceCount}), Verified Collected=${totalCollectedEtb} ETB, Outstanding Arrears=${totalOutstandingEtb} ETB. Pending refunds=${refundsPending}.`,
          ].join(' '),
          data: {
            proposedTariffsAwaitingApproval: proposedTariffs,
            activeTariffs,
            ledgerSummary: {
              currency: 'ETB',
              totalInvoicedEtb,
              totalCollectedEtb,
              totalOutstandingEtb,
              invoiceCount: invoiceAgg._count._all,
              studentInvoiceCount,
              applicantInvoiceCount,
              pendingRefundRequests: refundsPending,
            },
          },
        };
      },
    },

    {
      name: 'get_hr_recruitment_and_staff_summary',
      description: 'Inspect open vacancies, candidate statuses (Director approval, OfferSent, ContractAccepted awaiting teacher onboarding), pending leave requests, and unassigned onboarded teachers.',
      category: 'hr',
      mode: 'read',
      allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_15],
      inputSchema: z.object({
        candidateQuery: z.string().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          candidateQuery: { type: 'string', description: 'Optional candidate name or application code filter.' },
        },
      },
      triggerKeywords: ['did the candidate accept', 'candidate', 'recruitment', 'vacancy', 'hiring', 'contract accepted', 'teacher onboarding', 'leave request', 'hr overview'],
      execute: async (args, caller) => {
        const roles = callerRoleSet(caller);
        const isBoardOnly = roles.has(ActorCode.ACT_15) && !roles.has(ActorCode.ACT_06) && !roles.has(ActorCode.ACT_03);

        const [openVacancies, appsByStatus, acceptedApps, awaitingDirector, pendingLeaves, activeTeachers] = await Promise.all([
          prisma.vacancy.count({ where: { status: { in: ['Open', 'Published', 'Reviewing'] } } }),
          prisma.recruitmentApplication.groupBy({ by: ['status'], _count: { _all: true } }),
          prisma.recruitmentApplication.findMany({
            where: { status: 'OfferAccepted', hiredEmployeeId: null },
            include: {
              vacancy: { select: { title: true } },
              candidate: { include: { person: { select: { firstName: true, middleName: true, lastName: true } } } },
            },
            orderBy: { offerRespondedAt: 'desc' },
            take: 15,
          }),
          prisma.recruitmentApplication.findMany({
            where: { status: { in: ['SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring'] } },
            include: {
              vacancy: { select: { title: true } },
              candidate: { include: { person: { select: { firstName: true, middleName: true, lastName: true } } } },
            },
            orderBy: { submittedAt: 'desc' },
            take: 15,
          }),
          prisma.leaveRequest.count({ where: { status: 'Submitted' } }),
          prisma.employee.count({ where: { employmentStatus: 'Active' } }),
        ]);

        const stageCounts: Record<string, number> = {};
        for (const s of appsByStatus) {
          stageCounts[s.status] = s._count._all;
        }

        let matchedCandidate: any = null;
        if (!isBoardOnly && args.candidateQuery?.trim()) {
          const q = args.candidateQuery.trim();
          const found = await prisma.recruitmentApplication.findFirst({
            where: {
              OR: [
                { applicationCode: { contains: q, mode: 'insensitive' } },
                { candidate: { person: { firstName: { contains: q, mode: 'insensitive' } } } },
                { candidate: { person: { lastName: { contains: q, mode: 'insensitive' } } } },
              ],
            },
            include: {
              vacancy: { select: { title: true } },
              candidate: { include: { person: { select: { firstName: true, middleName: true, lastName: true } } } },
            },
          });
          if (found) {
            matchedCandidate = {
              applicationCode: found.applicationCode,
              candidateName: formatPersonName(found.candidate?.person),
              vacancyTitle: found.vacancy?.title,
              status: found.status,
              offerRespondedAt: found.offerRespondedAt ? isoDate(found.offerRespondedAt) : null,
              readyForHrTeacherOnboarding: found.status === 'OfferAccepted' && !found.hiredEmployeeId,
            };
          }
        }

        return {
          ok: true,
          sourceLabel: 'HR Recruitment, Contracts & Staffing API',
          office: 'Human Resources Office',
          observedAt: new Date().toISOString(),
          scope: isBoardOnly ? 'Board Aggregate Staffing Summary (No PII)' : 'HR Recruitment & Workforce Operations',
          summary: [
            `Open vacancies: ${openVacancies}; Active employees: ${activeTeachers}; Pending leave requests: ${pendingLeaves}.`,
            `Awaiting Director hiring approval: ${awaitingDirector.length}. Accepted contracts ready for HR teacher onboarding (NO second Director approval needed): ${acceptedApps.length}.`,
            matchedCandidate ? `Candidate match (${matchedCandidate.candidateName} / ${matchedCandidate.applicationCode}): Status=${matchedCandidate.status}.` : '',
          ]
            .filter(Boolean)
            .join(' '),
          data: {
            openVacanciesCount: openVacancies,
            activeEmployeesCount: activeTeachers,
            pendingLeaveRequestsCount: pendingLeaves,
            pipelineByStatus: stageCounts,
            awaitingDirectorApprovalCount: awaitingDirector.length,
            acceptedContractsAwaitingHrOnboarding: isBoardOnly
              ? { count: acceptedApps.length }
              : acceptedApps.map((a) => ({
                applicationCode: a.applicationCode,
                candidateName: formatPersonName(a.candidate?.person),
                vacancyTitle: a.vacancy?.title,
                acceptedAt: isoDate(a.offerRespondedAt),
              })),
            matchedCandidate,
          },
        };
      },
    },

    {
      name: 'get_my_hr_employment_status',
      description: 'Retrieve signed-in employee own active contract summary, active appointments, and leave request statuses.',
      category: 'hr',
      mode: 'read',
      allowedActors: ALL_STAFF_WITH_EMPLOYEES,
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['my contract', 'my leave', 'my employment', 'leave status', 'employee record'],
      execute: async (_args, caller) => {
        if (!caller.personId && !caller.employeeId) {
          return {
            ok: false,
            sourceLabel: 'Employee Self-Service API',
            office: 'Human Resources Office',
            observedAt: new Date().toISOString(),
            scope: 'Employee',
            summary: 'No employee identity attached to your session.',
          };
        }
        const now = new Date();
        const emp = await prisma.employee.findFirst({
          where: caller.employeeId ? { id: caller.employeeId } : { personId: caller.personId! },
          include: {
            employmentContracts: { orderBy: { versionNo: 'desc' }, take: 3, select: { versionNo: true, contractType: true, status: true, startDate: true, endDate: true } },
            leaveRequests: { orderBy: { createdAt: 'desc' }, take: 5, select: { leaveType: true, status: true, startDate: true, endDate: true } },
            appointments: { where: { status: 'Active', startDate: { lte: now }, endDate: { gte: now } }, select: { appointmentType: true, startDate: true, endDate: true } },
          },
        });
        if (!emp) {
          return {
            ok: true,
            sourceLabel: 'Employee Self-Service API',
            office: 'Human Resources Office',
            observedAt: now.toISOString(),
            scope: 'Account',
            summary: 'No employee record is attached to this login account.',
            data: null,
          };
        }

        return {
          ok: true,
          sourceLabel: 'Employee Self-Service HR API',
          office: 'Human Resources Office',
          observedAt: now.toISOString(),
          scope: `Employee ${emp.employeeCode}`,
          summary: `Employee ${emp.employeeCode} (${emp.jobTitle}, Status: ${emp.employmentStatus}): Active contract=${emp.employmentContracts[0]?.contractType || 'None'} (${emp.employmentContracts[0]?.status || 'N/A'}), Active leadership appointments=${emp.appointments.length}, Recent leave requests=${emp.leaveRequests.length}.`,
          data: {
            employeeCode: emp.employeeCode,
            jobTitle: emp.jobTitle,
            employmentStatus: emp.employmentStatus,
            contracts: emp.employmentContracts,
            activeAppointments: emp.appointments,
            recentLeaves: emp.leaveRequests,
          },
        };
      },
    },

    {
      name: 'get_my_notifications_and_announcements',
      description: 'Read published announcements and persisted user notifications (with unread count).',
      category: 'administration',
      mode: 'read',
      allowedActors: 'PUBLIC_AND_ALL',
      inputSchema: z.object({
        unreadOnly: z.boolean().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          unreadOnly: { type: 'boolean', description: 'When true, list unread personal notifications only.' },
        },
      },
      triggerKeywords: ['notification', 'announcement', 'unread message', 'notice', 'circular', 'alert'],
      execute: async (args, caller) => {
        const scopes = caller.isAnonymous ? ['Public'] : ['Public', 'AllAuthenticated'];
        const [announcements, notifications, unreadCount] = await Promise.all([
          prisma.announcement.findMany({
            where: { status: 'Published', audienceScope: { in: scopes } },
            orderBy: { publishedAt: 'desc' },
            take: 8,
            select: { title: true, audienceScope: true, publishedAt: true, bodySanitized: true },
          }),
          caller.userId && !caller.isAnonymous
            ? prisma.notification.findMany({
              where: { recipientUserId: caller.userId, ...(args.unreadOnly ? { readAt: null } : {}) },
              orderBy: { createdAt: 'desc' },
              take: 10,
              select: { id: true, category: true, title: true, body: true, readAt: true, createdAt: true },
            })
            : Promise.resolve([]),
          caller.userId && !caller.isAnonymous
            ? prisma.notification.count({ where: { recipientUserId: caller.userId, readAt: null } })
            : Promise.resolve(0),
        ]);

        return {
          ok: true,
          sourceLabel: 'Notifications & Announcements API',
          office: 'Communications Office',
          observedAt: new Date().toISOString(),
          scope: caller.isAnonymous ? 'Public Announcements' : 'Authenticated User Notifications & Announcements',
          summary: `Published announcements (${announcements.length}); ${caller.isAnonymous ? 'Sign in for personal notifications.' : `Your unread notifications: ${unreadCount} (${notifications.length} shown).`}`,
          data: {
            unreadNotificationsCount: unreadCount,
            notifications: notifications.map((n) => ({
              id: n.id,
              category: n.category,
              title: n.title,
              isRead: Boolean(n.readAt),
              createdAt: isoDate(n.createdAt),
            })),
            announcements: announcements.map((a) => ({
              title: a.title,
              publishedAt: isoDate(a.publishedAt),
              excerpt: a.bodySanitized.slice(0, 200),
            })),
          },
        };
      },
    },

    {
      name: 'get_institutional_requests_and_tickets',
      description: 'Inspect signed-in user support requests & IT tickets, or authorized queue counts for IT Support / Admin / Registrar / Finance.',
      category: 'administration',
      mode: 'read',
      allowedActors: 'ALL_AUTHENTICATED',
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['support ticket', 'it ticket', 'my request', 'inquiry', 'complaint', 'helpdesk'],
      execute: async (_args, caller) => {
        if (!caller.userId) {
          return { ok: false, sourceLabel: 'Support & Requests API', office: 'Support Desk', observedAt: new Date().toISOString(), scope: 'Denied', summary: 'Authentication required.' };
        }
        const roles = callerRoleSet(caller);
        const isItHandler = roles.has(ActorCode.ACT_14) || roles.has(ActorCode.ACT_01);
        const isRequestHandler = roles.has(ActorCode.ACT_01) || roles.has(ActorCode.ACT_02) || roles.has(ActorCode.ACT_03) || roles.has(ActorCode.ACT_04) || roles.has(ActorCode.ACT_07);

        const [myRequests, myTickets, openItQueue, openReqQueue] = await Promise.all([
          prisma.institutionalRequest.findMany({
            where: { submittedByUserId: caller.userId },
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: { ticketNumber: true, category: true, priority: true, status: true, createdAt: true },
          }),
          prisma.supportTicket.findMany({
            where: { requesterUserId: caller.userId },
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: { ticketCode: true, category: true, status: true, summary: true, createdAt: true },
          }),
          isItHandler ? prisma.supportTicket.count({ where: { status: { in: ['Open', 'InProgress', 'EscalatedToSuperAdmin'] } } }) : Promise.resolve(null),
          isRequestHandler ? prisma.institutionalRequest.count({ where: { status: { in: ['Submitted', 'Assigned', 'InProgress'] } } }) : Promise.resolve(null),
        ]);

        return {
          ok: true,
          sourceLabel: 'Institutional Requests & IT Support Queue API',
          office: 'Support & Administration',
          observedAt: new Date().toISOString(),
          scope: isItHandler || isRequestHandler ? 'Authorized Handler & Personal Requests' : 'Personal Requests Only',
          summary: [
            `Your submitted institutional requests: ${myRequests.length}; your IT support tickets: ${myTickets.length}.`,
            openItQueue !== null ? `Open IT Support queue tickets: ${openItQueue}.` : '',
            openReqQueue !== null ? `Open Institutional request queue: ${openReqQueue}.` : '',
          ]
            .filter(Boolean)
            .join(' '),
          data: { myRequests, myTickets, openItQueueCount: openItQueue, openInstitutionalQueueCount: openReqQueue },
        };
      },
    },

    {
      name: 'get_executive_analytics_and_board_overview',
      description: 'Run institutional executive overview & School Board governance analytics (enrollments, staffing, attendance %, ETB collections, pending executive approvals, governance meetings). No individual PII.',
      category: 'analytics',
      mode: 'read',
      allowedActors: [ActorCode.ACT_03, ActorCode.ACT_15, ActorCode.ACT_01, ActorCode.ACT_02],
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['executive', 'board pack', 'institutional performance', 'school overview', 'analytics', 'director overview', 'approvals waiting', 'governance decision', 'appeals'],
      execute: async (_args, caller) => {
        const [overview, pendingHiring, pendingTariffs, pendingAppeals, openMeetings, latestBoardPack] = await Promise.all([
          metricsService ? metricsService.getExecutiveOverview().catch(() => null) : Promise.resolve(null),
          prisma.recruitmentApplication.count({ where: { status: { in: ['SelectedForDirector', 'AwaitingDirectorApproval', 'RecommendedForHiring'] } } }),
          prisma.feeVersion.count({ where: { status: 'Proposed' } }),
          prisma.restrictionReview.count({ where: { outcome: 'Pending' } }),
          prisma.governanceMeeting.count({ where: { status: { not: 'Closed' } } }),
          prisma.reportSnapshot.findFirst({ where: { reportCode: 'REP-GOV-01' }, orderBy: { generatedAt: 'desc' }, select: { id: true, generatedAt: true } }),
        ]);

        return {
          ok: true,
          sourceLabel: 'Executive KPIs & School Board Governance API',
          office: 'Director & School Board',
          observedAt: new Date().toISOString(),
          scope: `${caller.actorCode} Executive Scope (No Individual PII)`,
          summary: [
            overview
              ? `Students enrolled=${overview.students.totalEnrolled}, Active staff=${overview.staffing.totalEmployees}, Attendance rate=${overview.attendance.averageAttendanceRatePercent}%, Collection rate=${overview.finance.collectionRatePercent}% (Collected ${overview.finance.totalCollectedEtb} / ${overview.finance.totalInvoicedEtb} ETB).`
              : 'Institutional executive metrics aggregated.',
            `Pending executive approvals: Hiring=${pendingHiring}, Fee Tariffs=${pendingTariffs}, Appeals=${pendingAppeals}. Open governance meetings=${openMeetings}.`,
          ].join(' '),
          data: {
            executiveMetrics: overview
              ? {
                academicYear: overview.academicYear,
                students: overview.students,
                staffing: overview.staffing,
                attendance: overview.attendance,
                finance: overview.finance,
                resultsSummary: overview.resultsSummary,
              }
              : null,
            pendingExecutiveApprovals: {
              hiringDecisions: pendingHiring,
              proposedFeeTariffs: pendingTariffs,
              restrictionAppeals: pendingAppeals,
            },
            governance: {
              activeMeetingsCount: openMeetings,
              latestBoardPackGeneratedAt: latestBoardPack?.generatedAt ?? null,
            },
          },
        };
      },
    },

    {
      name: 'get_system_health_and_audit_summary',
      description: 'Read safe technical health checks, DB connectivity, outbox backlog, cache telemetry, workstation status, and recent audit event category counts. Never exposes credentials or secrets.',
      category: 'system',
      mode: 'read',
      allowedActors: [ActorCode.ACT_01, ActorCode.ACT_14],
      inputSchema: z.object({}).default({}),
      jsonSchema: { type: 'object', properties: {} },
      triggerKeywords: ['system health', 'service healthy', 'telemetry', 'backup', 'audit trail', 'audit log', 'outbox', 'workstation', 'locked account', 'keleme health'],
      execute: async () => {
        const now = new Date();
        const [readiness, lockedUsers, openTickets, auditByCat, workstationsOnline, workstationsTotal] = await Promise.all([
          systemHealth ? systemHealth.getReadiness().catch(() => null) : Promise.resolve(null),
          prisma.userAccount.count({ where: { OR: [{ status: 'Locked' }, { lockedUntil: { gt: now } }] } }),
          prisma.supportTicket.count({ where: { status: { in: ['Open', 'InProgress', 'EscalatedToSuperAdmin'] } } }),
          prisma.auditLog.groupBy({ by: ['eventCategory'], _count: { _all: true }, orderBy: { eventCategory: 'asc' } }),
          prisma.itWorkstation.count({ where: { status: 'Online' } }),
          prisma.itWorkstation.count(),
        ]);

        const auditSummary: Record<string, number> = {};
        let totalAudit = 0;
        for (const a of auditByCat) {
          const count = typeof a._count === 'object' && a._count ? (a._count._all ?? 0) : 0;
          auditSummary[a.eventCategory] = count;
          totalAudit += count;
        }

        const cacheStats = cache?.getStats() ?? null;

        return {
          ok: true,
          sourceLabel: 'System Health, Audit & Technical Telemetry API',
          office: 'IT Support & Super Admin Infrastructure',
          observedAt: now.toISOString(),
          scope: 'Technical Administration & Audit (Zero Secrets)',
          summary: [
            readiness
              ? `Readiness=${readiness.status}, Database=${readiness.checks.database.status} (${readiness.checks.database.latencyMs}ms), Outbox pending=${readiness.checks.outboxQueue.pendingCount}, Dead-letters=${readiness.checks.outboxQueue.deadLetterCount}, DR compliance=${readiness.checks.disasterRecovery.isRehearsalCompliant}.`
              : 'Health probe executed.',
            `Locked accounts=${lockedUsers}, Open IT tickets=${openTickets}, Workstations online=${workstationsOnline}/${workstationsTotal}, Total audit rows=${totalAudit}.`,
          ].join(' '),
          data: {
            readiness,
            securityCounters: { lockedAccountsCount: lockedUsers, openItTicketsCount: openTickets },
            workstations: { online: workstationsOnline, total: workstationsTotal },
            auditCountsByCategory: auditSummary,
            kelemeCache: cacheStats,
          },
        };
      },
    },

    {
      name: 'mark_notifications_read',
      description: 'Mark all unread persisted notifications belonging ONLY to the signed-in user as read.',
      category: 'administration',
      mode: 'write',
      requiresConfirmation: false,
      allowedActors: 'ALL_AUTHENTICATED',
      inputSchema: z.object({
        confirmed: z.boolean().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          confirmed: { type: 'boolean', description: 'Must be true when user explicitly asked to mark notifications read.' },
        },
      },
      triggerKeywords: ['mark my notifications read', 'clear unread notifications', 'mark notifications as read'],
      execute: async (args, caller) => {
        if (!caller.userId || caller.isAnonymous) {
          return {
            ok: false,
            sourceLabel: 'User Notifications API',
            office: 'Communications',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: 'Authentication is required to update notifications.',
          };
        }
        if (!args.confirmed) {
          const unread = await prisma.notification.count({ where: { recipientUserId: caller.userId, readAt: null } });
          return {
            ok: true,
            confirmationRequired: true,
            sourceLabel: 'User Notifications API (Confirmation Check)',
            office: 'Communications',
            observedAt: new Date().toISOString(),
            scope: `User Notifications (${unread} unread)`,
            summary: `Please confirm: you have ${unread} unread notification(s). Reply "Confirm marking my notifications read" to proceed.`,
            data: { unreadCount: unread },
          };
        }
        const updated = await prisma.notification.updateMany({
          where: { recipientUserId: caller.userId, readAt: null },
          data: { readAt: new Date() },
        });
        return {
          ok: true,
          sourceLabel: 'User Notifications API (Updated)',
          office: 'Communications',
          observedAt: new Date().toISOString(),
          scope: 'Own Account Notifications',
          summary: `Marked ${updated.count} notification(s) as read for your account.`,
          data: { markedReadCount: updated.count },
        };
      },
    },

    {
      name: 'create_support_ticket_or_request',
      description: 'Submit an official institutional inquiry/support request ONLY after explicit confirmation (`confirmed: true`). Routes through InstitutionalRequestService.',
      category: 'administration',
      mode: 'write',
      requiresConfirmation: true,
      allowedActors: 'ALL_AUTHENTICATED',
      inputSchema: z.object({
        category: z.enum(['AcademicInquiry', 'FeeClarification', 'DocumentIssue', 'Complaint']),
        message: z.string().min(10).max(1000),
        priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
        confirmed: z.boolean().optional(),
      }),
      jsonSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['AcademicInquiry', 'FeeClarification', 'DocumentIssue', 'Complaint'], description: 'Institutional request category.' },
          message: { type: 'string', description: 'Detailed description (at least 10 characters).' },
          priority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], description: 'Priority level (default MEDIUM).' },
          confirmed: { type: 'boolean', description: 'Explicit user confirmation before creating ticket.' },
        },
        required: ['category', 'message'],
      },
      triggerKeywords: ['submit support request', 'open ticket', 'create support ticket', 'file complaint'],
      execute: async (args, caller) => {
        if (!caller.userId || caller.isAnonymous) {
          return {
            ok: false,
            sourceLabel: 'Institutional Request API',
            office: 'Support Office',
            observedAt: new Date().toISOString(),
            scope: 'Denied',
            summary: 'Authentication is required to submit a support request.',
          };
        }
        if (!args.confirmed) {
          return {
            ok: true,
            confirmationRequired: true,
            sourceLabel: 'Institutional Request Preview (Awaiting Confirmation)',
            office: 'Support Office',
            observedAt: new Date().toISOString(),
            scope: 'Confirmation Required',
            summary: `Ready to submit ${args.category} request (priority ${args.priority || 'MEDIUM'}). Reply with explicit confirmation before submitting.`,
            data: { category: args.category, priority: args.priority || 'MEDIUM', messagePreview: args.message.slice(0, 120) },
          };
        }
        if (!requestService) {
          return {
            ok: false,
            sourceLabel: 'Institutional Request API',
            office: 'Support Office',
            observedAt: new Date().toISOString(),
            scope: 'Unavailable',
            summary: 'Support request creation service is unavailable right now.',
            error: 'REQUEST_SERVICE_UNAVAILABLE',
          };
        }
        const created = await requestService.submitRequest(
          {
            category: args.category,
            priority: args.priority || 'MEDIUM',
            initialMessage: args.message,
            studentId: caller.studentId,
          },
          caller.userId,
        );
        return {
          ok: true,
          sourceLabel: 'Institutional Request API (Created)',
          office: 'Support & Communications Office',
          observedAt: new Date().toISOString(),
          scope: `Request ${created.ticketNumber}`,
          summary: `Official request created: ${created.ticketNumber} (Category: ${created.category}, Priority: ${created.priority}).`,
          data: { ticketNumber: created.ticketNumber, category: created.category, status: created.status },
        };
      },
    },
  ];
}
