import { describe, it, expect, beforeEach } from 'vitest';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('GradeScaleService (MOD-08, BR-004, TC-031)', () => {
  let service: GradeScaleService;

  beforeEach(() => {
    service = new GradeScaleService();
  });

  describe('evaluateScore (Numerical Only - NO Letter Grades or 4.0 GPA)', () => {
    it('should evaluate numerical scores into percentages, passing status, and performance labels with letterGrade null', () => {
      const distinction = service.evaluateScore(96);
      expect(distinction.score).toBe(96);
      expect(distinction.percentage).toBe(96);
      expect(distinction.letterGrade).toBeNull();
      expect(distinction.performanceLabel).toBe('Distinction');
      expect(distinction.isPassing).toBe(true);

      const veryGood = service.evaluateScore(88.5);
      expect(veryGood.letterGrade).toBeNull();
      expect(veryGood.performanceLabel).toBe('Very Good');
      expect(veryGood.isPassing).toBe(true);

      const pass = service.evaluateScore(52);
      expect(pass.letterGrade).toBeNull();
      expect(pass.performanceLabel).toBe('Pass');
      expect(pass.isPassing).toBe(true);

      const belowPass = service.evaluateScore(42);
      expect(belowPass.letterGrade).toBeNull();
      expect(belowPass.performanceLabel).toBe('Below Pass Threshold');
      expect(belowPass.isPassing).toBe(false);
    });

    it('should reject scores below 0 or above maxScore', () => {
      expect(() => service.evaluateScore(-5)).toThrow(SmisDomainError);
      expect(() => service.evaluateScore(105)).toThrow(SmisDomainError);
    });
  });

  describe('calculateNumericalSummary', () => {
    it('should compute numerical totals, percentage average, and promotion eligibility', () => {
      const subjects = [
        { subjectId: 'sub-1', score: 85 },
        { subjectId: 'sub-2', score: 78 },
        { subjectId: 'sub-3', score: 65 },
        { subjectId: 'sub-4', score: 55 },
      ];

      const result = service.calculateNumericalSummary(subjects);

      expect(result.totalSubjects).toBe(4);
      expect(result.passedSubjects).toBe(4);
      expect(result.failedSubjects).toBe(0);
      expect(result.totalScore).toBe(283);
      expect(result.maxTotalScore).toBe(400);
      expect(result.averagePercentage).toBe(70.75);
      expect(result.isPromotedEligible).toBe(true);
    });

    it('should flag student as not eligible for promotion when multiple subjects fail', () => {
      const subjects = [
        { subjectId: 'sub-1', score: 40 },
        { subjectId: 'sub-2', score: 45 },
        { subjectId: 'sub-3', score: 70 },
      ];

      const result = service.calculateNumericalSummary(subjects);

      expect(result.failedSubjects).toBe(2);
      expect(result.isPromotedEligible).toBe(false);
    });

    it('should reject empty subject list', () => {
      expect(() => service.calculateNumericalSummary([])).toThrow(SmisDomainError);
    });
  });
});
