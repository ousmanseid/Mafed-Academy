import { z } from 'zod';

export const CreateAssessmentComponentSchema = z.object({
  examinationId: z.string().uuid(),
  subjectId: z.string().uuid(),
  name: z.string().min(2).max(80),
  maxScore: z.number().positive('Component max score must be greater than zero (TC-034)'),
  // Ignored by the API: a component's weight equals its marks (Test + Assignment + Final = 100).
  weightPercent: z.number().min(0.01).max(100, 'Weight percentage must be between 0.01 and 100').optional(),
});
export type CreateAssessmentComponentDto = z.infer<typeof CreateAssessmentComponentSchema>;

export const SaveDraftMarksSchema = z.object({
  assessmentComponentId: z.string().uuid(),
  marks: z
    .array(
      z.object({
        studentEnrollmentId: z.string().uuid(),
        rawScore: z.number().min(0, 'Score cannot be negative'),
      }),
    )
    .min(1),
});
export type SaveDraftMarksDto = z.infer<typeof SaveDraftMarksSchema>;

export const SubmitMarksSchema = z.object({
  examinationId: z.string().uuid(),
  sectionId: z.string().uuid(),
  subjectId: z.string().uuid(),
  lines: z
    .array(
      z.object({
        studentEnrollmentId: z.string().uuid(),
        totalWeightedScore: z.number().min(0).max(100),
        componentBreakdown: z.record(z.string(), z.number()),
      }),
    )
    .min(1, 'Cannot submit an empty marks package'),
});
export type SubmitMarksDto = z.infer<typeof SubmitMarksSchema>;

export const ApproveSubjectMarksSchema = z.object({
  markSubmissionId: z.string().uuid(),
  decision: z.enum(['Approved', 'Returned']),
  comments: z.string().min(5, 'Review comments are required'),
});
export type ApproveSubjectMarksDto = z.infer<typeof ApproveSubjectMarksSchema>;

export const ApproveGradeMarksSchema = z.object({
  markSubmissionId: z.string().uuid(),
  decision: z.enum(['Approved', 'Returned']),
  comments: z.string().min(5, 'Review comments are required'),
});
export type ApproveGradeMarksDto = z.infer<typeof ApproveGradeMarksSchema>;

export const PublishResultsSchema = z.object({
  examinationId: z.string().uuid(),
  gradeId: z.string().uuid(),
  sectionId: z.string().uuid().optional(),
});
export type PublishResultsDto = z.infer<typeof PublishResultsSchema>;

export const RequestResultCorrectionSchema = z.object({
  publishedResultId: z.string().uuid(),
  proposedScore: z.number().min(0).max(100),
  reason: z.string().min(15, 'A detailed institutional audit reason is required for result correction (WF-16, BR-020)'),
  evidenceFileId: z.string().uuid().optional(),
});
export type RequestResultCorrectionDto = z.infer<typeof RequestResultCorrectionSchema>;
