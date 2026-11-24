import { Injectable } from '@nestjs/common';
import { Errors } from '@mafed/shared';

export interface PeriodSlotDefinition {
  periodNo: number;
  name: string;
  startTime: string; // 'HH:mm'
  endTime: string;   // 'HH:mm'
  isBreak?: boolean;
}

const DEFAULT_PERIODS: PeriodSlotDefinition[] = [
  { periodNo: 1, name: 'Period 1', startTime: '08:30', endTime: '09:15', isBreak: false },
  { periodNo: 2, name: 'Period 2', startTime: '09:20', endTime: '10:05', isBreak: false },
  { periodNo: 3, name: 'Morning Break', startTime: '10:05', endTime: '10:30', isBreak: true },
  { periodNo: 4, name: 'Period 3', startTime: '10:30', endTime: '11:15', isBreak: false },
  { periodNo: 5, name: 'Period 4', startTime: '11:20', endTime: '12:05', isBreak: false },
  { periodNo: 6, name: 'Lunch Break', startTime: '12:05', endTime: '13:00', isBreak: true },
  { periodNo: 7, name: 'Period 5', startTime: '13:00', endTime: '13:45', isBreak: false },
  { periodNo: 8, name: 'Period 6', startTime: '13:50', endTime: '14:35', isBreak: false },
];

/**
 * Enterprise Timetable Period Slot Configuration Service
 * Source Authority: MOD-04, BR-004
 *
 * Rules:
 * - Period slot timing validation: startTime < endTime
 * - Period numbers must be consecutive and unique
 * - Breaks cannot be scheduled for teaching subjects
 */
@Injectable()
export class TimetablePeriodService {
  private periods: PeriodSlotDefinition[] = [...DEFAULT_PERIODS];

  /**
   * Get all active period slots
   */
  getStandardPeriods(): PeriodSlotDefinition[] {
    return [...this.periods];
  }

  /**
   * Get only teaching periods (excluding breaks)
   */
  getTeachingPeriods(): PeriodSlotDefinition[] {
    return this.periods.filter((p) => !p.isBreak);
  }

  /**
   * Get period definition by period number
   */
  getPeriodByNumber(periodNo: number): PeriodSlotDefinition {
    const period = this.periods.find((p) => p.periodNo === periodNo);
    if (!period) {
      throw Errors.notFound(`Period slot ${periodNo} is not configured.`);
    }
    return period;
  }

  /**
   * Validate period time order
   */
  validatePeriodTiming(startTime: string, endTime: string): void {
    const startParts = startTime.split(':');
    const endParts = endTime.split(':');
    const startH = Number(startParts[0]);
    const startM = Number(startParts[1]);
    const endH = Number(endParts[0]);
    const endM = Number(endParts[1]);

    if (
      isNaN(startH) ||
      isNaN(startM) ||
      isNaN(endH) ||
      isNaN(endM) ||
      startH < 0 ||
      startH > 23 ||
      endH < 0 ||
      endH > 23
    ) {
      throw Errors.validation('Invalid time format. Use HH:mm format.');
    }

    const startTotal = startH * 60 + startM;
    const endTotal = endH * 60 + endM;

    if (startTotal >= endTotal) {
      throw Errors.validation(
        `Period start time (${startTime}) must strictly precede end time (${endTime}).`,
      );
    }
  }
}
