import { Injectable } from '@nestjs/common';
import { Errors } from '@mafed/shared';
import { DEFAULT_PASSING_THRESHOLD, isAbovePromotionThreshold, isMathSubject } from './academic-calculation.js';

export interface NumericalScaleThreshold {
  minPercentage: number;
  maxPercentage: number;
  isPassing: boolean;
  label: string;
  descriptor: string;
}

export interface NumericalEvaluationResult {
  score: number;
  maxScore: number;
  percentage: number;
  passingMark: number;
  isPassing: boolean;
  performanceLabel: string;
  descriptor: string;
  letterGrade: null;
}

export interface SubjectScoreInput {
  subjectId: string;
  subjectCode?: string;
  subjectName?: string;
  score: number;
  maxScore?: number;
  passingMark?: number;
}

export interface TermNumericalSummaryResult {
  totalSubjects: number;
  passedSubjects: number;
  failedSubjects: number;
  totalScore: number;
  maxTotalScore: number;
  averageScore: number;
  averagePercentage: number;
  isPromotedEligible: boolean;
  details: Array<{
    subjectId: string;
    score: number;
    maxScore: number;
    percentage: number;
    isPassing: boolean;
    performanceLabel: string;
  }>;
}

/**
 * Enterprise Numerical Academic Evaluation & Ranking Service
 *
 * MAFED Academy strictly evaluates students using numerical scores,
 * weighted totals, percentages, passing thresholds, and rankings.
 * Letter grades and 4.0 GPA conversions are disabled across the platform.
 */
@Injectable()
export class GradeScaleService {
  private readonly numericalBands: NumericalScaleThreshold[] = [
    {
      minPercentage: 90,
      maxPercentage: 100,
      isPassing: true,
      label: 'Distinction',
      descriptor: 'Excellent Academic Performance (90% - 100%)',
    },
    {
      minPercentage: 75,
      maxPercentage: 89.99,
      isPassing: true,
      label: 'Very Good',
      descriptor: 'Very Good Academic Performance (75% - 89.99%)',
    },
    {
      minPercentage: 50,
      maxPercentage: 74.99,
      isPassing: true,
      label: 'Pass',
      descriptor: 'Meets Passing Threshold (50% - 74.99%)',
    },
    {
      minPercentage: 0,
      maxPercentage: 49.99,
      isPassing: false,
      label: 'Below Pass Threshold',
      descriptor: 'Requires Academic Support (< 50%)',
    },
  ];

  getNumericalBands(): NumericalScaleThreshold[] {
    return this.numericalBands;
  }

  getGradeBands(): NumericalScaleThreshold[] {
    return this.numericalBands;
  }

  /**
   * Evaluates a numerical score against optional configurable maxScore and passingMark.
   * Returns strictly numerical results (letterGrade is always null).
   */
  evaluateScore(
    score: number,
    passingMark = DEFAULT_PASSING_THRESHOLD,
    maxScore = 100,
  ): NumericalEvaluationResult {
    if (!Number.isFinite(maxScore) || maxScore <= 0) {
      throw Errors.validation('Subject maximum score must be greater than zero.');
    }
    if (!Number.isFinite(score) || score < 0 || score > maxScore) {
      throw Errors.validation(
        `Invalid academic score: ${score}. Score must be between 0 and ${maxScore}.`,
      );
    }

    const roundedScore = Math.round(score * 100) / 100;
    const percentage = Math.round((roundedScore / maxScore) * 10000) / 100;
    const isPassing = roundedScore >= passingMark;

    const band =
      this.numericalBands.find(
        (b) => percentage >= b.minPercentage && percentage <= b.maxPercentage,
      ) ?? this.numericalBands[3]!;

    return {
      score: roundedScore,
      maxScore,
      percentage,
      passingMark,
      isPassing,
      performanceLabel: isPassing ? band.label : 'Below Pass Threshold',
      descriptor: band.descriptor,
      letterGrade: null,
    };
  }

  /**
   * Computes numerical totals, percentage average, pass/fail counts, and institutional pass eligibility:
   * the official promotion rule (overall above 50 and Mathematics above 50) applied to this one set of marks.
   */
  calculateNumericalSummary(
    subjectScores: SubjectScoreInput[],
    defaultPassingThreshold = DEFAULT_PASSING_THRESHOLD,
  ): TermNumericalSummaryResult {
    if (!subjectScores || subjectScores.length === 0) {
      throw Errors.validation('Cannot calculate term average: no subject scores provided.');
    }

    let totalScore = 0;
    let maxTotalScore = 0;
    let percentageSum = 0;
    let passedSubjects = 0;
    let failedSubjects = 0;
    let mathPass = true;

    const details: TermNumericalSummaryResult['details'] = [];

    for (const item of subjectScores) {
      const maxScore = item.maxScore && item.maxScore > 0 ? item.maxScore : 100;
      const passingMark =
        item.passingMark !== undefined ? item.passingMark : (defaultPassingThreshold / 100) * maxScore;
      const evalResult = this.evaluateScore(item.score, passingMark, maxScore);

      totalScore += evalResult.score;
      maxTotalScore += maxScore;
      percentageSum += evalResult.percentage;

      if (evalResult.isPassing) {
        passedSubjects++;
      } else {
        failedSubjects++;
      }
      if (isMathSubject({ subjectId: item.subjectId, code: item.subjectCode, name: item.subjectName }) && !isAbovePromotionThreshold(evalResult.percentage)) {
        mathPass = false;
      }

      details.push({
        subjectId: item.subjectId,
        score: evalResult.score,
        maxScore,
        percentage: evalResult.percentage,
        isPassing: evalResult.isPassing,
        performanceLabel: evalResult.performanceLabel,
      });
    }

    const totalSubjects = subjectScores.length;
    const averagePercentage = Math.round((percentageSum / totalSubjects) * 100) / 100;
    const roundedTotal = Math.round(totalScore * 100) / 100;
    const roundedMax = Math.round(maxTotalScore * 100) / 100;

    return {
      totalSubjects,
      passedSubjects,
      failedSubjects,
      totalScore: roundedTotal,
      maxTotalScore: roundedMax,
      averageScore: averagePercentage,
      averagePercentage,
      isPromotedEligible: mathPass && isAbovePromotionThreshold(averagePercentage),
      details,
    };
  }
}
