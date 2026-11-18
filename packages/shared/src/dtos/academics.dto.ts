import { z } from 'zod';

export const CreateGradeSchema = z.object({
  gradeNumber: z.number().int().min(9).max(12, 'Grades must be between 9 and 12 (TC-024)'),
  name: z.string().min(2),
  requiresStream: z.boolean(),
});
export type CreateGradeDto = z.infer<typeof CreateGradeSchema>;

export const CreateTimetableSlotSchema = z
  .object({
    timetableId: z.string().uuid(),
    sectionId: z.string().uuid(),
    subjectId: z.string().uuid(),
    teacherEmployeeId: z.string().uuid(),
    classroomId: z.string().uuid(),
    dayOfWeek: z.number().int().min(1).max(7),
    periodNo: z.number().int().min(1).max(12),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
  })
  .refine((data) => data.startTime < data.endTime, {
    message: 'Start time must precede end time',
    path: ['endTime'],
  });
export type CreateTimetableSlotDto = z.infer<typeof CreateTimetableSlotSchema>;

export const RecordAttendanceSchema = z.object({
  sectionId: z.string().uuid(),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodNo: z.number().int().min(1).max(12).optional(),
  entries: z
    .array(
      z.object({
        studentEnrollmentId: z.string().uuid(),
        status: z.enum([
          'Present',
          'AbsentUnexcused',
          'AbsentExcused',
          'Late',
          'PartialDay',
          'PendingReview',
        ]),
        notes: z.string().optional(),
      }),
    )
    .min(1, 'At least one student attendance record must be provided'),
});
export type RecordAttendanceDto = z.infer<typeof RecordAttendanceSchema>;

export const SubmitAbsenceExplanationSchema = z.object({
  attendanceRecordId: z.string().uuid(),
  explanationText: z.string().min(5, 'Detailed explanation is required'),
  evidenceFileId: z.string().uuid().optional(),
});
export type SubmitAbsenceExplanationDto = z.infer<typeof SubmitAbsenceExplanationSchema>;

export const CorrectAttendanceSchema = z.object({
  attendanceRecordId: z.string().uuid(),
  correctedStatus: z.enum([
    'Present',
    'AbsentUnexcused',
    'AbsentExcused',
    'Late',
    'PartialDay',
    'PendingReview',
  ]),
  reason: z.string().min(10, 'Mandatory audit explanation required for attendance correction (TC-030)'),
});
export type CorrectAttendanceDto = z.infer<typeof CorrectAttendanceSchema>;

export const CreateAssignmentSchema = z.object({
  teacherAssignmentId: z.string().uuid(),
  termId: z.string().uuid(),
  title: z.string().min(3).max(200),
  instructions: z.string().min(5),
  maxScore: z.number().positive('Max score must be greater than zero'),
  dueAt: z.string().datetime(),
  allowLate: z.boolean().default(false),
});
export type CreateAssignmentDto = z.infer<typeof CreateAssignmentSchema>;

export const SubmitAssignmentSchema = z.object({
  assignmentId: z.string().uuid(),
  notes: z.string().optional(),
  fileIds: z.array(z.string().uuid()).min(1, 'At least one submission file is required'),
});
export type SubmitAssignmentDto = z.infer<typeof SubmitAssignmentSchema>;
