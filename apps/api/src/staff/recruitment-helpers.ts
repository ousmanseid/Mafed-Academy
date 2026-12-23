import { randomBytes } from 'node:crypto';
import type { EmailDispatchResult } from '../iam/iam-mailer.service.js';

export const RECRUITMENT_STAGES = [
  'Submitted',
  'UnderReview',
  'Shortlisted',
  'Rejected',
  'InterviewScheduled',
  'InterviewCompleted',
  'Selected',
  'OnHold',
  'RecommendedForHiring',
  'AwaitingDirectorApproval',
  'Approved',
  'OfferIssued',
  'OfferAccepted',
  'OfferDeclined',
  'Hired',
  'Closed',
] as const;

export type RecruitmentStage = (typeof RECRUITMENT_STAGES)[number];

export interface EmailDeliverySummary {
  sent: boolean;
  status: 'SENT' | 'SMTP_NOT_CONFIGURED' | 'SEND_FAILED' | 'SUPPRESSED_BY_PREFERENCE' | 'NOT_ATTEMPTED';
  messageId?: string;
  error?: string;
  missingConfig?: string[];
  recipientEmail?: string;
  replyToEmail?: string;
}

export function getHrRecruitmentEmail(): string {
  return process.env.HR_RECRUITMENT_EMAIL?.trim() || 'mafedacademyteam@gmail.com';
}

export function getMissingSmtpConfigKeys(): string[] {
  const missing: string[] = [];
  if (!process.env.SMTP_HOST?.trim()) missing.push('SMTP_HOST');
  if (!process.env.SMTP_USER?.trim()) missing.push('SMTP_USER');
  if (!process.env.SMTP_PASS?.trim()) missing.push('SMTP_PASS');
  return missing;
}

export function buildEmailDeliverySummary(
  result?: EmailDispatchResult | null,
  mailerConfigured = true,
): EmailDeliverySummary {
  const missingConfig = getMissingSmtpConfigKeys();
  if (!result) {
    return {
      sent: false,
      status: mailerConfigured && missingConfig.length === 0 ? 'NOT_ATTEMPTED' : 'SMTP_NOT_CONFIGURED',
      error:
        missingConfig.length > 0
          ? `SMTP email delivery skipped because required environment variables are missing: ${missingConfig.join(', ')}.`
          : 'Email dispatch did not run.',
      ...(missingConfig.length > 0 ? { missingConfig } : {}),
    };
  }

  return {
    sent: result.sent,
    status: result.status,
    ...(result.messageId ? { messageId: result.messageId } : {}),
    ...(result.error ? { error: result.error } : {}),
    ...(result.replyToEmail ? { replyToEmail: result.replyToEmail } : {}),
    ...(result.status === 'SMTP_NOT_CONFIGURED' && missingConfig.length > 0
      ? { missingConfig }
      : {}),
  };
}

export function normalizeStage(status: string): RecruitmentStage | string {
  switch (status) {
    case 'SelectedForDirector':
      return 'AwaitingDirectorApproval';
    case 'Interviewed':
      return 'InterviewCompleted';
    case 'Offered':
      return 'OfferIssued';
    default:
      return status;
  }
}

/**
 * Canonical post-interview hiring states. The Director approves ONCE, before the contract
 * is sent; an accepted contract goes straight to HR onboarding (no second Director gate):
 *   DIRECTOR_APPROVED → CONTRACT_SENT → CONTRACT_ACCEPTED (HR_ONBOARDING) → ACCOUNT_CREATED
 */
export type HiringWorkflowStage =
  | 'PRE_APPROVAL'
  | 'DIRECTOR_APPROVED'
  | 'CONTRACT_SENT'
  | 'HR_ONBOARDING'
  | 'CONTRACT_REJECTED'
  | 'ACCOUNT_CREATED'
  | 'CLOSED';

export type ContractStatus = 'NOT_SENT' | 'SENT' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';

/** Statuses reached only after the Director's single approval. */
export const POST_APPROVAL_STAGES: ReadonlySet<string> = new Set([
  'Approved',
  'OfferIssued',
  'OfferAccepted',
  'OfferDeclined',
  'Hired',
]);

export function describeHiringStage(
  status: string,
  offerExpiresAt?: Date | null,
): { workflowStage: HiringWorkflowStage; contractStatus: ContractStatus } {
  const stage = normalizeStage(status);
  switch (stage) {
    case 'Approved':
      return { workflowStage: 'DIRECTOR_APPROVED', contractStatus: 'NOT_SENT' };
    case 'OfferIssued':
      return {
        workflowStage: 'CONTRACT_SENT',
        contractStatus: offerExpiresAt && offerExpiresAt.getTime() < Date.now() ? 'EXPIRED' : 'SENT',
      };
    case 'OfferAccepted':
      return { workflowStage: 'HR_ONBOARDING', contractStatus: 'ACCEPTED' };
    case 'OfferDeclined':
      return { workflowStage: 'CONTRACT_REJECTED', contractStatus: 'DECLINED' };
    case 'Hired':
      return { workflowStage: 'ACCOUNT_CREATED', contractStatus: 'ACCEPTED' };
    case 'Closed':
    case 'Rejected':
      return { workflowStage: 'CLOSED', contractStatus: 'NOT_SENT' };
    default:
      return { workflowStage: 'PRE_APPROVAL', contractStatus: 'NOT_SENT' };
  }
}

/** Snapshot of the exact employment terms a candidate reviews and accepts. */
export interface ContractTerms {
  versionNo: number;
  positionTitle: string;
  departmentId: string | null;
  departmentName: string | null;
  contractType: 'Permanent' | 'FixedTerm' | 'Probation';
  salaryEtb: number;
  benefits: string | null;
  startDate: string;
  endDate: string | null;
  workingHours: string | null;
  otherTerms: string | null;
  issuedAt: string;
  expiresAt: string;
}

export function readContractTerms(raw: unknown): ContractTerms | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const t = raw as Record<string, unknown>;
  if (typeof t.positionTitle !== 'string' || typeof t.startDate !== 'string') return null;
  return t as unknown as ContractTerms;
}

export function renderVacancyAnnouncementBody(params: {
  vacancyCode: string;
  title: string;
  departmentName: string;
  subjectName?: string | null;
  requiredMajor?: string | null;
  qualificationRequired?: string | null;
  experienceRequired?: string | null;
  requiredDocuments: string[];
  eligibilityRequirements?: string | null;
  openingsCount: number;
  opensAt: Date;
  closesAt: Date;
}): string {
  const lines = [
    `MAFED Academy invites qualified educators to apply for the ${params.title} (${params.vacancyCode}) vacancy in the ${params.departmentName} department.`,
    params.subjectName ? `Teaching Subject: ${params.subjectName}` : null,
    params.requiredMajor ? `Required Major / Specialization: ${params.requiredMajor}` : null,
    params.qualificationRequired ? `Academic Qualifications: ${params.qualificationRequired}` : null,
    params.experienceRequired ? `Experience Requirements: ${params.experienceRequired}` : null,
    `Available Positions: ${params.openingsCount}`,
    params.requiredDocuments.length > 0
      ? `Required Application Documents: ${params.requiredDocuments.join(', ')}`
      : null,
    params.eligibilityRequirements
      ? `Additional Eligibility Requirements: ${params.eligibilityRequirements}`
      : null,
    `Application Window: ${params.opensAt.toISOString().split('T')[0]} through ${params.closesAt.toISOString().split('T')[0]}.`,
    'Submit your digital application online through the vacancy notice link and retain your reference code to track stage updates.',
  ].filter(Boolean);

  return lines.join('\n');
}

export function parseStringList(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
      } catch {
        // Fallback to comma split
      }
    }
    return trimmed
      .split(/[\n,]/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Generates a policy-compliant 16-character cryptographic one-time temporary password
 * (satisfies PasswordService.validatePasswordPolicy: >= 12 chars, upper, lower, digit, symbol).
 */
export function generateTemporaryPassword(): string {
  const pick = (charset: string, count: number): string => {
    const bytes = randomBytes(count);
    let out = '';
    for (let i = 0; i < count; i += 1) {
      out += charset[(bytes[i] ?? 0) % charset.length] ?? '';
    }
    return out;
  };
  const chars = (
    pick('ABCDEFGHJKLMNPQRSTUVWXYZ', 3) +
    pick('abcdefghijkmnopqrstuvwxyz', 4) +
    pick('23456789', 3) +
    pick('@#$%!*', 2) +
    pick('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$%!*', 4)
  ).split('');
  const shuffleBytes = randomBytes(chars.length);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = (shuffleBytes[i] ?? 0) % (i + 1);
    const tmp = chars[i] ?? '';
    chars[i] = chars[j] ?? '';
    chars[j] = tmp;
  }
  return chars.join('');
}

export function getTemporaryPasswordTtlHours(): number {
  const raw = Number(process.env.TEMPORARY_PASSWORD_TTL_HOURS ?? 72);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.min(raw, 24 * 14);
  }
  return 72;
}

/**
 * Fits free text collected during recruitment (vacancy titles, qualification summaries) into a
 * bounded database column: collapses whitespace and cuts at a word boundary. Recruitment fields are
 * wider than some employee columns (e.g. vacancy.title VARCHAR(160) vs employee.job_title
 * VARCHAR(100)); inserting the raw value made PostgreSQL reject the whole registration.
 */
export function fitColumnText(value: string | null | undefined, max: number): string {
  const clean = (value ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace >= Math.floor(max * 0.6) ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * First free value of a numbered series, starting at `start`. `findTaken` answers for a whole block of
 * candidates at once, so a gap in the numbering costs one query per 25 numbers, not one per number.
 */
export async function firstFreeInSeries(
  start: number,
  format: (n: number) => string,
  findTaken: (candidates: string[]) => Promise<string[]>,
): Promise<string> {
  for (let from = start; ; from += 25) {
    const candidates = Array.from({ length: 25 }, (_, i) => format(from + i));
    const taken = new Set(await findTaken(candidates));
    const free = candidates.find((c) => !taken.has(c));
    if (free) return free;
  }
}

/** Next free employee code (EMP-<year>-<number>), counted from the number of employees. */
export async function nextEmployeeCode(tx: {
  employee: { count: () => Promise<number>; findMany: (args: any) => Promise<any[]> };
}): Promise<string> {
  const year = new Date().getFullYear();
  const count = await tx.employee.count();
  return firstFreeInSeries(
    count + 1,
    (n) => `EMP-${year}-${String(n).padStart(4, '0')}`,
    async (codes) =>
      (await tx.employee.findMany({ where: { employeeCode: { in: codes } }, select: { employeeCode: true }, take: codes.length })).map(
        (e) => e.employeeCode,
      ),
  );
}

/** `slug`, or the first free of `slug.1`, `slug.2`, … */
export async function nextFreeUsername(
  tx: { userAccount: { findMany: (args: any) => Promise<any[]> } },
  slug: string,
): Promise<string> {
  return firstFreeInSeries(
    0,
    (n) => (n === 0 ? slug : `${slug}.${n}`),
    async (names) =>
      (await tx.userAccount.findMany({ where: { username: { in: names } }, select: { username: true }, take: names.length })).map(
        (u) => u.username,
      ),
  );
}

/** Next free application code (REC-<year>-<number>), counted from the number of applications. */
export async function nextApplicationCode(prisma: {
  recruitmentApplication: { count: () => Promise<number>; findMany: (args: any) => Promise<any[]> };
}): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.recruitmentApplication.count();
  return firstFreeInSeries(
    count + 1,
    (n) => `REC-${year}-${String(n).padStart(4, '0')}`,
    async (codes) =>
      (
        await prisma.recruitmentApplication.findMany({
          where: { applicationCode: { in: codes } },
          select: { applicationCode: true },
          take: codes.length,
        })
      ).map((a) => a.applicationCode),
  );
}

/** employee.job_title column width (prisma/schema.prisma Employee.jobTitle). */
export const EMPLOYEE_JOB_TITLE_MAX = 100;
/** employee_credential.qualification_name column width. */
export const CREDENTIAL_QUALIFICATION_MAX = 180;

/**
 * Employee job title derived from a vacancy title. Vacancy titles are sometimes a pasted
 * announcement ("Vacancy Announcement: … Position: Senior Physics Teacher Employment Type: …");
 * when the title does not fit, prefer its "Position:" segment, then fall back to a clean cut.
 */
export function deriveJobTitleFromVacancy(vacancyTitle: string | null | undefined): string {
  const clean = (vacancyTitle ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= EMPLOYEE_JOB_TITLE_MAX) return clean;
  const position = clean.match(/position\s*:\s*(.+?)(?:\s+(?:employment type|type|location|deadline|salary)\s*:|$)/i)?.[1]?.trim();
  const base = position && position.length >= 3 ? position : clean;
  return fitColumnText(base, EMPLOYEE_JOB_TITLE_MAX).replace(/[\s:;,.\-–—]+$/, '');
}
