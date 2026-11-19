import { describe, it, expect, beforeEach } from 'vitest';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('GradeScaleService (MOD-08, BR-004, TC-031)', () => {
  let service: GradeScaleService;

  beforeEach(() => {
    service = new GradeScaleService();
  });

  describe('evaluateScore (TC-031)', () => {
    it('should correctly evaluate boundary scores to letter grades and GPA points', () => {
      const aPlus = service.evaluateScore(96);
      expect(aPlus.letterGrade).toBe('A+');
      expect(aPlus.gpaPoint).toBe(4.0);
      expect(aPlus.isPassing).toBe(true);

      const a = service.evaluateScore(88.5);
      expect(a.letterGrade).toBe('A');
      expect(a.gpaPoint).toBe(4.0);
      expect(a.isPassing).toBe(true);

      const bPlus = service.evaluateScore(82);
      expect(bPlus.letterGrade).toBe('B+');
      expect(bPlus.gpaPoint).toBe(3.5);
      expect(bPlus.isPassing).toBe(true);

      const b = service.evaluateScore(77);
      expect(b.letterGrade).toBe('B');
      expect(b.gpaPoint).toBe(3.0);
      expect(b.isPassing).toBe(true);

      const cPlus = service.evaluateScore(72);
      expect(cPlus.letterGrade).toBe('C+');
      expect(cPlus.gpaPoint).toBe(2.5);
      expect(cPlus.isPassing).toBe(true);

      const c = service.evaluateScore(64);
      expect(c.letterGrade).toBe('C');
      expect(c.gpaPoint).toBe(2.0);
      expect(c.isPassing).toBe(true);

      const d = service.evaluateScore(52);
      expect(d.letterGrade).toBe('D');
      expect(d.gpaPoint).toBe(1.0);
      expect(d.isPassing).toBe(true);

      const f = service.evaluateScore(42);
      expect(f.letterGrade).toBe('F');
      expect(f.gpaPoint).toBe(0.0);
      expect(f.isPassing).toBe(false);
    });

    it('should reject scores below 0 or above 100', () => {
      expect(() => service.evaluateScore(-5)).toThrow(SmisDomainError);
      expect(() => service.evaluateScore(105)).toThrow(SmisDomainError);
    });
  });

  describe('calculateTermGpa', () => {
    it('should compute weighted term GPA and promotion eligibility', () => {
      const subjects = [
        { subjectId: 'sub-1', score: 85 }, // A (4.0)
        { subjectId: 'sub-2', score: 78 }, // B (3.0)
        { subjectId: 'sub-3', score: 65 }, // C (2.0)
        { subjectId: 'sub-4', score: 55 }, // D (1.0)
      ];

      const result = service.calculateTermGpa(subjects);

      expect(result.totalSubjects).toBe(4);
      expect(result.passedSubjects).toBe(4);
      expect(result.failedSubjects).toBe(0);
      expect(result.gpa).toBe(2.5); // (4.0 + 3.0 + 2.0 + 1.0) / 4 = 2.5
      expect(result.isPromotedEligible).toBe(true);
    });

    it('should flag student as not eligible for promotion when multiple subjects fail', () => {
      const subjects = [
        { subjectId: 'sub-1', score: 40 }, // F
        { subjectId: 'sub-2', score: 45 }, // F
        { subjectId: 'sub-3', score: 70 }, // C+
      ];

      const result = service.calculateTermGpa(subjects);

      expect(result.failedSubjects).toBe(2);
      expect(result.isPromotedEligible).toBe(false);
    });

    it('should reject empty subject list', () => {
      expect(() => service.calculateTermGpa([])).toThrow(SmisDomainError);
    });
  });
});
