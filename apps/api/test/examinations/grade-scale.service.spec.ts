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

    it('should evaluate unified promotion eligibility using Math >= 50% and Overall >= 50% (English does not gate separately)', () => {
      const failedOverall = service.calculateNumericalSummary([
        { subjectId: 'math', subjectCode: 'MATH', subjectName: 'Mathematics', score: 65 },
        { subjectId: 'eng', subjectCode: 'ENG', subjectName: 'English', score: 70 },
        { subjectId: 'phys', subjectCode: 'PHYS', subjectName: 'Physics', score: 20 },
        { subjectId: 'chem', subjectCode: 'CHEM', subjectName: 'Chemistry', score: 25 },
      ]);

      expect(failedOverall.averagePercentage).toBe(45);
      expect(failedOverall.isPromotedEligible).toBe(false);

      const failedMath = service.calculateNumericalSummary([
        { subjectId: 'math', subjectCode: 'MATH', subjectName: 'Mathematics', score: 45 },
        { subjectId: 'eng', subjectCode: 'ENG', subjectName: 'English', score: 65 },
        { subjectId: 'phys', subjectCode: 'PHYS', subjectName: 'Physics', score: 70 },
      ]);

      expect(failedMath.averagePercentage).toBe(60);
      expect(failedMath.isPromotedEligible).toBe(false);

      const passedDespiteEnglish = service.calculateNumericalSummary([
        { subjectId: 'math', subjectCode: 'MATH', subjectName: 'Mathematics', score: 65 },
        { subjectId: 'eng', subjectCode: 'ENG', subjectName: 'English', score: 45 },
        { subjectId: 'phys', subjectCode: 'PHYS', subjectName: 'Physics', score: 70 },
      ]);

      expect(passedDespiteEnglish.averagePercentage).toBe(60);
      expect(passedDespiteEnglish.isPromotedEligible).toBe(true);
    });

    it('should reject empty subject list', () => {
      expect(() => service.calculateNumericalSummary([])).toThrow(SmisDomainError);
    });
  });
});
