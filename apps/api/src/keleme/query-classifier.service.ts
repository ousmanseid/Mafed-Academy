import { Injectable, Logger } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';

export type QueryClassification = 'Public' | 'RoleSpecific' | 'Personal';

export interface QueryClassificationResult {
  classification: QueryClassification;
  targetAudience: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  intent: string;
  extractedKeywords: string[];
  isAuthorizedForCaller: boolean;
  rejectionReason?: string;
}

@Injectable()
export class QueryClassifierService {
  private readonly logger = new Logger(QueryClassifierService.name);

  // Keyword lexicons for classification
  private readonly personalKeywords = [
    'my grade',
    'my mark',
    'my score',
    'my child',
    'my son',
    'my daughter',
    'my fee',
    'my receipt',
    'my attendance',
    'my timetable',
    'my salary',
    'student id',
    'std-',
    'rct-',
    'report card',
  ];

  private readonly roleSpecificKeywords = [
    'curriculum review',
    'moderation',
    'lock assessment',
    'faculty leave',
    'payroll',
    'budget allocation',
    'audit log',
    'disciplinary hearing',
    'reconciliation',
    'cbe transaction',
    'telebirr webhook',
    'backup',
  ];

  /**
   * Classify caller query into Public, RoleSpecific, or Personal
   */
  classifyQuery(
    prompt: string,
    callerActorCode?: ActorCode | string,
    callerUserId?: string
  ): QueryClassificationResult {
    const cleanPrompt = prompt.toLowerCase().trim();
    const words = cleanPrompt.split(/\W+/).filter((w) => w.length > 2);

    // 1. Check for Personal Inquiries
    const hasPersonalKeywords = this.personalKeywords.some((k) => cleanPrompt.includes(k));
    if (hasPersonalKeywords) {
      // Must be authenticated to query personal records
      if (!callerActorCode || !callerUserId) {
        return {
          classification: 'Personal',
          targetAudience: 'Public',
          intent: 'Personal record inquiry',
          extractedKeywords: words,
          isAuthorizedForCaller: false,
          rejectionReason: 'Personal academic and financial records require active portal authentication.',
        };
      }

      const targetAudience =
        callerActorCode === ActorCode.ACT_11 || callerActorCode === 'ACT-11'
          ? 'Student'
          : callerActorCode === ActorCode.ACT_12 || callerActorCode === 'ACT-12'
          ? 'Parent'
          : 'Staff';

      return {
        classification: 'Personal',
        targetAudience,
        intent: 'Personal authenticated record lookup',
        extractedKeywords: words,
        isAuthorizedForCaller: true,
      };
    }

    // 2. Check for Role-Specific Inquiries
    const hasRoleSpecificKeywords = this.roleSpecificKeywords.some((k) => cleanPrompt.includes(k));
    if (hasRoleSpecificKeywords) {
      const isStaffOrLeadership =
        callerActorCode &&
        [
          ActorCode.ACT_01,
          ActorCode.ACT_02,
          ActorCode.ACT_03,
          ActorCode.ACT_04,
          ActorCode.ACT_06,
          ActorCode.ACT_07,
          ActorCode.ACT_08,
          ActorCode.ACT_09,
          ActorCode.ACT_10,
          ActorCode.ACT_14,
          ActorCode.ACT_15,
          ActorCode.ACT_16,
        ].includes(callerActorCode as any);

      if (!isStaffOrLeadership) {
        return {
          classification: 'RoleSpecific',
          targetAudience: 'Staff',
          intent: 'Privileged institutional operational inquiry',
          extractedKeywords: words,
          isAuthorizedForCaller: false,
          rejectionReason: 'Operational and faculty governance policies require staff credentials.',
        };
      }

      return {
        classification: 'RoleSpecific',
        targetAudience: 'Staff',
        intent: 'Institutional operational policy lookup',
        extractedKeywords: words,
        isAuthorizedForCaller: true,
      };
    }

    // 3. Default to Public Knowledge Inquiry
    return {
      classification: 'Public',
      targetAudience: 'Public',
      intent: 'General school and public knowledge lookup',
      extractedKeywords: words,
      isAuthorizedForCaller: true,
    };
  }
}
