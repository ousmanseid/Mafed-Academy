import { z } from 'zod';

export const ProposeFeeVersionSchema = z.object({
  academicYearId: z.string().uuid(),
  name: z.string().min(3).max(120),
  currency: z.literal('ETB'),
  periodCount: z.number().int().min(1).max(12).default(10), // BR-026 default 10 periods, configurable D-46
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z
    .array(
      z.object({
        gradeId: z.string().uuid().optional(),
        category: z.enum(['Application', 'Enrollment', 'Educational', 'Reinforcement', 'Other']),
        amountEtb: z.number().positive('Fee amount must be greater than zero'),
        isRecurringPeriodized: z.boolean(),
      }),
    )
    .min(1, 'Fee version must contain at least one fee item'),
});
export type ProposeFeeVersionDto = z.infer<typeof ProposeFeeVersionSchema>;

export const ApproveFeeVersionSchema = z.object({
  feeVersionId: z.string().uuid(),
  decision: z.enum(['Approved', 'Returned']),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  decisionNotes: z.string().optional(),
});
export type ApproveFeeVersionDto = z.infer<typeof ApproveFeeVersionSchema>;

export const InitiatePaymentSchema = z.object({
  idempotencyKey: z.string().min(16, 'Idempotency key required (PR-03, TC-043)'),
  amountEtb: z.number().positive('Payment amount must be greater than zero'),
  provider: z.enum(['telebirr', 'cbe_birr', 'bank_transfer']),
  studentId: z.string().uuid().optional(),
  applicationId: z.string().uuid().optional(),
  evidenceFileId: z.string().uuid().optional(), // For manual bank slips
});
export type InitiatePaymentDto = z.infer<typeof InitiatePaymentSchema>;

export const AllocatePaymentSchema = z.object({
  paymentId: z.string().uuid(),
  allocations: z
    .array(
      z.object({
        obligationId: z.string().uuid(),
        amountEtb: z.number().positive(),
      }),
    )
    .min(1, 'At least one allocation item is required'),
});
export type AllocatePaymentDto = z.infer<typeof AllocatePaymentSchema>;

export const CreateAnnouncementSchema = z.object({
  title: z.string().min(3).max(200),
  body: z.string().min(5),
  audienceScope: z.enum(['Public', 'AllAuthenticated', 'Role', 'Grade', 'Section']),
  audienceFilter: z.record(z.string(), z.unknown()).optional(),
  scheduledPublishAt: z.string().datetime().optional(),
});
export type CreateAnnouncementDto = z.infer<typeof CreateAnnouncementSchema>;

export const CreateInstitutionalRequestSchema = z.object({
  studentId: z.string().uuid().optional(),
  category: z.string().min(2).max(60),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  subject: z.string().min(3).max(160),
  body: z.string().min(10),
  attachmentFileIds: z.array(z.string().uuid()).optional(),
});
export type CreateInstitutionalRequestDto = z.infer<typeof CreateInstitutionalRequestSchema>;

export const AskKelemeSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Query is too short')
    .max(1000, 'Query cannot exceed 1000 characters (SC-34, TC-089)'),
  conversationId: z.string().uuid().optional(),
  studentContextId: z.string().uuid().optional(), // If parent or teacher querying in student scope
});
export type AskKelemeDto = z.infer<typeof AskKelemeSchema>;
