import { Injectable, Logger } from '@nestjs/common';
import { Errors } from '@mafed/shared';

export interface GradeBand {
  letterGrade: string;
  minPercentage: number;
  maxPercentage: number;
  gpaPoint: number;
  isPassing: boolean;
  descriptor: string;
}

export interface GradeEvaluationResult {
  score: number;
  letterGrade: string;
  gpaPoint: number;
  isPassing: boolean;
  descriptor: string;
}

export interface SubjectScoreInput {
  subjectId: string;
  score: number;
  creditWeight?: number;
}

export interface TermGpaCalculationResult {
  totalSubjects: number;
  passedSubjects: number;
  failedSubjects: number;
  gpa: number;
  averageScore: number;
  isPromotedEligible: boolean;
  details: Array<{
    subjectId: string;
    score: number;
    letterGrade: string;
    gpaPoint: number;
    isPassing: boolean;
  }>;
}

/**
 * Enterprise Academic Grade Scale & GPA Calculation Service
 * Source Authority: MOD-08, BR-004, TC-031
 *
 * Implements standard Ethiopian secondary academic grading policy:
 * - A+: 95.00..100.00 (4.0)
 * - A:  85.00..<95.00 (4.0)
 * - B+: 80.00..<85.00 (3.5)
 * - B:  75.00..<80.00 (3.0)
 * - C+: 70.00..<75.00 (2.5)
 * - C:  60.00..<70.00 (2.0)
 * - D:  50.00..<60.00 (1.0)
 * - F:  0.00..<50.00  (0.0)
 * Passing threshold: >= 50.00%
 */
@Injectable()
export class GradeScaleService {
  private readonly logger = new Logger(GradeScaleService.name);

  public static readonly STANDARD_PASSING_THRESHOLD = 50.0;

  // Institutional default grade scale table
  private readonly gradeBands: GradeBand[] = [
    {
      letterGrade: 'A+',
      minPercentage: 95.0,
      maxPercentage: 100.0,
      gpaPoint: 4.0,
      isPassing: true,
      descriptor: 'Excellent with Highest Distinction',
    },
    {
      letterGrade: 'A',
      minPercentage: 85.0,
      maxPercentage: 94.99,
      gpaPoint: 4.0,
      isPassing: true,
      descriptor: 'Excellent',
    },
    {
      letterGrade: 'B+',
      minPercentage: 80.0,
      maxPercentage: 84.99,
      gpaPoint: 3.5,
      isPassing: true,
      descriptor: 'Very Good',
    },
    {
      letterGrade: 'B',
      minPercentage: 75.0,
      maxPercentage: 79.99,
      gpaPoint: 3.0,
      isPassing: true,
      descriptor: 'Good',
    },
    {
      letterGrade: 'C+',
      minPercentage: 70.0,
      maxPercentage: 74.99,
      gpaPoint: 2.5,
      isPassing: true,
      descriptor: 'Above Average',
    },
    {
      letterGrade: 'C',
      minPercentage: 60.0,
      maxPercentage: 69.99,
      gpaPoint: 2.0,
      isPassing: true,
      descriptor: 'Satisfactory',
    },
    {
      letterGrade: 'D',
      minPercentage: 50.0,
      maxPercentage: 59.99,
      gpaPoint: 1.0,
      isPassing: true,
      descriptor: 'Passing (Marginal)',
    },
    {
      letterGrade: 'F',
      minPercentage: 0.0,
      maxPercentage: 49.99,
      gpaPoint: 0.0,
      isPassing: false,
      descriptor: 'Failing',
    },
  ];

  /**
   * Retrieve active standard grade bands
   */
  getGradeBands(): GradeBand[] {
    return [...this.gradeBands];
  }

  /**
   * Calculate letter grade, GPA point, and pass/fail for a numerical score (TC-031)
   */
  evaluateScore(score: number): GradeEvaluationResult {
    if (score < 0 || score > 100) {
      throw Errors.validation(`Score ${score} is invalid. Academic scores must be within 0.00 and 100.00.`);
    }

    const roundedScore = Math.round(score * 100) / 100;

    for (const band of this.gradeBands) {
      if (roundedScore >= band.minPercentage && roundedScore <= band.maxPercentage) {
        return {
          score: roundedScore,
          letterGrade: band.letterGrade,
          gpaPoint: band.gpaPoint,
          isPassing: band.isPassing,
          descriptor: band.descriptor,
        };
      }
    }

    // Default fallback for edge rounding
    if (roundedScore >= 95.0) {
      return {
        score: roundedScore,
        letterGrade: 'A+',
        gpaPoint: 4.0,
        isPassing: true,
        descriptor: 'Excellent with Highest Distinction',
      };
    }

    return {
      score: roundedScore,
      letterGrade: 'F',
      gpaPoint: 0.0,
      isPassing: false,
      descriptor: 'Failing',
    };
  }

  /**
   * Calculate term GPA and pass statistics across multiple subjects
   */
  calculateTermGpa(subjects: SubjectScoreInput[]): TermGpaCalculationResult {
    if (!subjects || subjects.length === 0) {
      throw Errors.validation('Cannot calculate GPA with empty subject list.');
    }

    let totalGpaPoints = 0;
    let totalScoreSum = 0;
    let totalWeights = 0;
    let passedCount = 0;
    let failedCount = 0;

    const details = subjects.map((sub) => {
      const evaluation = this.evaluateScore(sub.score);
      const weight = sub.creditWeight ?? 1.0;

      totalGpaPoints += evaluation.gpaPoint * weight;
      totalScoreSum += evaluation.score * weight;
      totalWeights += weight;

      if (evaluation.isPassing) {
        passedCount++;
      } else {
        failedCount++;
      }

      return {
        subjectId: sub.subjectId,
        score: evaluation.score,
        letterGrade: evaluation.letterGrade,
        gpaPoint: evaluation.gpaPoint,
        isPassing: evaluation.isPassing,
      };
    });

    const gpa = totalWeights > 0 ? Math.round((totalGpaPoints / totalWeights) * 100) / 100 : 0;
    const averageScore = totalWeights > 0 ? Math.round((totalScoreSum / totalWeights) * 100) / 100 : 0;

    // Promotion criteria: no more than 1 failing subject and GPA >= 2.0 (Grade C average)
    const isPromotedEligible = failedCount <= 1 && gpa >= 2.0;

    return {
      totalSubjects: subjects.length,
      passedSubjects: passedCount,
      failedSubjects: failedCount,
      gpa,
      averageScore,
      isPromotedEligible,
      details,
    };
  }
}
