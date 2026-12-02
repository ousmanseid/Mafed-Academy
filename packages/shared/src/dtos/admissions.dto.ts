import { z } from 'zod';

export const SubmitAdmissionApplicationSchema = z.object({
  idempotencyKey: z.string().min(16, 'Idempotency key is required for application submission (PR-03, TC-014)'),
  campaignId: z.string().uuid(),
  pathway: z.enum(['New', 'Transfer']),
  targetGradeId: z.string().uuid(),
  targetStreamId: z.string().uuid().optional(),
  applicant: z.object({
    firstName: z.string().trim().min(2),
    middleName: z.string().trim().min(2),
    lastName: z.string().trim().min(2),
    gender: z.enum(['MALE', 'FEMALE']),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD required'),
    primaryPhone: z.string().trim().min(9),
    primaryEmail: z.string().email().optional(),
    address: z.record(z.string(), z.unknown()),
  }),
  guardian: z.object({
    firstName: z.string().trim().min(2),
    lastName: z.string().trim().min(2),
    relationship: z.string().min(2),
    phone: z.string().trim().min(9),
    email: z.string().email().optional(),
  }),
  transferDetails: z
    .object({
      previousSchoolName: z.string().min(2),
      lastGradeCompleted: z.number().int().min(8).max(11),
      transcriptFileId: z.string().uuid(),
    })
    .optional(),
});
export type SubmitAdmissionApplicationDto = z.infer<typeof SubmitAdmissionApplicationSchema>;

export const VerifyDocumentSchema = z.object({
  applicationDocumentId: z.string().uuid(),
  decision: z.enum(['Verified', 'Rejected']),
  notes: z.string().optional(),
  flagDismissalReason: z.string().optional(), // Required if overriding rule-based advisory flags (BR-031)
});
export type VerifyDocumentDto = z.infer<typeof VerifyDocumentSchema>;

export const AdmissionDecisionSchema = z
  .object({
    applicationId: z.string().uuid(),
    outcome: z.enum(['Accepted', 'Rejected', 'WaitingList']),
    reason: z.string().optional(),
  })
  .refine(
    (data) => {
      // Rule UAT-01: Rejection requires a mandatory documented institutional reason
      if (data.outcome === 'Rejected') {
        return !!data.reason && data.reason.trim().length >= 10;
      }
      return true;
    },
    {
      message: 'A detailed institutional reason (at least 10 characters) is required when rejecting an application.',
      path: ['reason'],
    },
  );
export type AdmissionDecisionDto = z.infer<typeof AdmissionDecisionSchema>;

export const IssueOfferSchema = z.object({
  applicationId: z.string().uuid(),
  seatCapacityId: z.string().uuid(),
  expiresAt: z.string().datetime(),
});
export type IssueOfferDto = z.infer<typeof IssueOfferSchema>;

export const ConfirmOfficialEnrollmentSchema = z.object({
  applicationId: z.string().uuid(),
  academicYearId: z.string().uuid(),
  gradeId: z.string().uuid(),
  streamId: z.string().uuid().optional(),
  sectionId: z.string().uuid().optional(),
});
export type ConfirmOfficialEnrollmentDto = z.infer<typeof ConfirmOfficialEnrollmentSchema>;

export const ReturningStudentRegistrationSchema = z.object({
  studentId: z.string().uuid(),
  academicYearId: z.string().uuid(),
  targetGradeId: z.string().uuid(),
  targetStreamId: z.string().uuid().optional(),
});
export type ReturningStudentRegistrationDto = z.infer<typeof ReturningStudentRegistrationSchema>;

export const StreamPreferenceSchema = z
  .object({
    studentId: z.string().uuid(),
    targetAcademicYearId: z.string().uuid(),
    firstChoiceStreamId: z.string().uuid(),
    secondChoiceStreamId: z.string().uuid(),
  })
  .refine((data) => data.firstChoiceStreamId !== data.secondChoiceStreamId, {
    message: 'First choice and second choice streams must be distinct.',
    path: ['secondChoiceStreamId'],
  });
export type StreamPreferenceDto = z.infer<typeof StreamPreferenceSchema>;

export const ParentLinkRequestSchema = z.object({
  studentCode: z.string().trim().min(4),
  relationshipType: z.string().min(2),
  verificationDocumentFileId: z.string().uuid().optional(),
  legalDocumentFileId: z.string().uuid().optional(),
  isPrimary: z.boolean().optional(),
  remarks: z.string().optional(),
});
export type ParentLinkRequestDto = z.infer<typeof ParentLinkRequestSchema>;

export const VerifyParentLinkSchema = z.object({
  linkId: z.string().uuid(),
  decision: z.enum(['Verified', 'Rejected', 'MoreDocumentsRequested']),
  academicAccess: z.boolean().optional().default(true),
  financialAccess: z.boolean().optional().default(true),
  notificationAccess: z.boolean().optional().default(true),
  isPrimary: z.boolean().optional(),
  rejectionReason: z.string().optional(),
  remarks: z.string().optional(),
});
export type VerifyParentLinkDto = z.infer<typeof VerifyParentLinkSchema>;
