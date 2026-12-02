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
  status: 'SENT' | 'SMTP_NOT_CONFIGURED' | 'SEND_FAILED' | 'NOT_ATTEMPTED';
  messageId?: string;
  error?: string;
  missingConfig?: string[];
  recipientEmail?: string;
  replyToEmail?: string;
}

export function getHrRecruitmentEmail(): string {
  return process.env.HR_RECRUITMENT_EMAIL?.trim() || 'mafedacademysupport@gmail.com';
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
