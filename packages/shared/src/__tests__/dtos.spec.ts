import { describe, expect, it } from 'vitest';
import { PasswordSchema } from '../dtos/auth.dto.js';
import { AdmissionDecisionSchema, StreamPreferenceSchema } from '../dtos/admissions.dto.js';
import { CreateGradeSchema } from '../dtos/academics.dto.js';

describe('Shared Zod DTO Contracts (SC-20, PKG-1)', () => {
  describe('Password Policy (TC-081, D-52)', () => {
    it('accepts strong passwords meeting all requirements', () => {
      const valid = 'Str0ng!Test#Pass2026';
      expect(PasswordSchema.safeParse(valid).success).toBe(true);
    });

    it('rejects passwords missing uppercase, numbers or special characters', () => {
      expect(PasswordSchema.safeParse('alllowercase1!').success).toBe(false);
      expect(PasswordSchema.safeParse('ALLUPPERCASE1!').success).toBe(false);
      expect(PasswordSchema.safeParse('NoSpecialChar123').success).toBe(false);
      expect(PasswordSchema.safeParse('NoNumbers!Pass').success).toBe(false);
      expect(PasswordSchema.safeParse('Short1!').success).toBe(false); // < 12 chars
      expect(PasswordSchema.safeParse('TenChar1!A').success).toBe(false); // < 12 chars
    });
  });

  describe('Admission Decision Mandatory Reason on Rejection (UAT-01)', () => {
    it('requires institutional reason when outcome is Rejected', () => {
      const rejectedWithoutReason = AdmissionDecisionSchema.safeParse({
        applicationId: '123e4567-e89b-12d3-a456-426614174000',
        outcome: 'Rejected',
      });
      expect(rejectedWithoutReason.success).toBe(false);

      const rejectedWithShortReason = AdmissionDecisionSchema.safeParse({
        applicationId: '123e4567-e89b-12d3-a456-426614174000',
        outcome: 'Rejected',
        reason: 'No space', // < 10 chars
      });
      expect(rejectedWithShortReason.success).toBe(false);

      const rejectedWithValidReason = AdmissionDecisionSchema.safeParse({
        applicationId: '123e4567-e89b-12d3-a456-426614174000',
        outcome: 'Rejected',
        reason: 'Seat capacity full for Grade 9 General Secondary program',
      });
      expect(rejectedWithValidReason.success).toBe(true);
    });

    it('permits Accepted without reason', () => {
      const accepted = AdmissionDecisionSchema.safeParse({
        applicationId: '123e4567-e89b-12d3-a456-426614174000',
        outcome: 'Accepted',
      });
      expect(accepted.success).toBe(true);
    });
  });

  describe('Grade bounds (TC-024)', () => {
    it('only accepts grades between 1 and 12', () => {
      expect(CreateGradeSchema.safeParse({ gradeNumber: 1, name: 'Grade 1', requiresStream: false }).success).toBe(true);
      expect(CreateGradeSchema.safeParse({ gradeNumber: 12, name: 'Grade 12', requiresStream: true }).success).toBe(true);
      expect(CreateGradeSchema.safeParse({ gradeNumber: 0, name: 'Grade 0', requiresStream: false }).success).toBe(false);
      expect(CreateGradeSchema.safeParse({ gradeNumber: 13, name: 'Grade 13', requiresStream: true }).success).toBe(false);
    });
  });

  describe('Stream Preference Uniqueness (BR-011)', () => {
    it('rejects identical first and second choice streams', () => {
      const sameStream = '123e4567-e89b-12d3-a456-426614174000';
      const result = StreamPreferenceSchema.safeParse({
        studentId: '123e4567-e89b-12d3-a456-426614174001',
        targetAcademicYearId: '123e4567-e89b-12d3-a456-426614174002',
        firstChoiceStreamId: sameStream,
        secondChoiceStreamId: sameStream,
      });
      expect(result.success).toBe(false);
    });
  });
});
