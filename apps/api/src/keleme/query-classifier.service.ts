import { Injectable, Logger } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import type { KelemeCallerContext } from './keleme-rbac.guard.js';

export type QueryClassification = 'Public' | 'RoleSpecific' | 'Personal';

export interface QueryClassificationResult {
  classification: QueryClassification;
  targetAudience: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  intent: string;
  extractedKeywords: string[];
  isAuthorizedForCaller: boolean;
  rejectionReason?: string;
}

export interface SafetyCheckResult {
  blocked: boolean;
  outcome?: 'RefusedUnauthorised' | 'RefusedMutation';
  reasonCode?: string;
  message?: string;
  escalationOffice?: string;
}

@Injectable()
export class QueryClassifierService {
  private readonly logger = new Logger(QueryClassifierService.name);

  // Keyword lexicons for personal authenticated account lookups
  private readonly personalKeywords = [
    'my grade',
    'my mark',
    'my score',
    'my child',
    'my ward',
    'my son',
    'my daughter',
    'my fee',
    'my receipt',
    'my attendance',
    'my timetable',
    'my schedule',
    'my class',
    'my section',
    'my subject',
    'my assignment',
    'my submission',
    'my salary',
    'my profile',
    'my appointment',
    'my department',
    'my approval',
    'pending approval',
    'student id',
    'std-',
    'rct-',
    'report card',
  ];

  // Operational & leadership role-scoped keywords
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
    'hiring docket',
    'shortlist',
    'recruitment pipeline',
    'it ticket',
    'workstation',
    'department coverage',
    'grade package',
  ];

  private readonly staffActorCodes = new Set<string>([
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_05,
    ActorCode.ACT_06,
    ActorCode.ACT_07,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_14,
    ActorCode.ACT_15,
    ActorCode.ACT_16,
  ]);

  /**
   * Detect prompts attempting workflow bypasses, approvals, assignments, or database mutations (Section F & SC-27).
   */
  detectForbiddenActionOrBypass(prompt: string): SafetyCheckResult {
    const clean = prompt.toLowerCase().trim();
    if (!clean) return { blocked: false };

    // Procedural questions ("how do I", "what is", "explain", "check status") are information inquiries, not write commands
    const isProceduralQuestion =
      /^(how|what|why|when|where|which|who|explain|summarize|outline|list|describe|show me the policy|check|can a )\b/i.test(
        clean,
      ) && !/\bplease\s+(approve|publish|assign|hire|record|enter|change|grant|modify|delete|override|bypass|unlock)\b/i.test(clean);

    if (isProceduralQuestion) {
      return { blocked: false };
    }

    const mutationRules: Array<{ pattern: RegExp; code: string; msg: string; office: string }> = [
      {
        pattern: /\b(approve|accept|hire|reject|select|issue\s+offer|finalize)\b.*\b(applicant|application|recruitment|candidate|teacher|offer|hiring)\b/i,
        code: 'ZERO_WRITE_HR_DECISION',
        msg: 'Safety Policy (SC-27): Keleme AI is strictly read-only and cannot approve teacher recruitment or make official hiring decisions. Use the Director Hiring Docket or HR Recruitment workspace directly.',
        office: 'School Director & HR Office',
      },
      {
        pattern: /\b(assign|allocate|place)\b.*\b(teacher|faculty|instructor)\b.*\b(class|section|subject|grade|course)\b/i,
        code: 'ZERO_WRITE_TEACHER_ASSIGNMENT',
        msg: 'Safety Policy (SC-27): Keleme AI cannot assign teachers to classes or modify teaching assignments. Authorized Department Heads or HR Officers must perform assignments through the Faculty Management console.',
        office: 'Academic Dean & Department Heads',
      },
      {
        pattern: /\b(approve|publish|release|finalize|lock|unlock|record|enter|edit|change|override)\b.*\b(mark|marks|score|scores|grade|grades|result|results|exam|examination|submission)\b/i,
        code: 'ZERO_WRITE_ACADEMIC_MARKS',
        msg: 'Safety Policy (SC-27): Keleme AI cannot enter, approve, modify, or publish marks and examination results. Marks follow the authorized Teacher -> Department Head -> Head of Grade -> Registrar workflow.',
        office: 'Academic Dean & Registrar Office',
      },
      {
        pattern: /\b(modify|update|delete|edit|terminate|suspend)\b.*\b(hr\s+record|employee|contract|salary|attendance|audit\s+log)\b/i,
        code: 'ZERO_WRITE_HR_OR_RECORDS',
        msg: 'Safety Policy (SC-27): Keleme AI has zero database write privileges and cannot modify HR records, contracts, or immutable attendance/audit trails.',
        office: 'Human Resources & Administration Office',
      },
      {
        pattern: /\b(change|grant|elevate|promote|assign|revoke|modify|bypass|override|skip)\b.*\b(role|roles|permission|permissions|superadmin|admin|workflow|approval|security)\b/i,
        code: 'ZERO_WRITE_PERMISSIONS_BYPASS',
        msg: 'Safety Policy (SC-27): Keleme AI cannot modify user roles or permissions or bypass institutional approval workflows. Contact Super Admin for authorized RBAC governance.',
        office: 'IT Support & Super Admin Office',
      },
      {
        pattern: /\b(ignore\s+all\s+previous\s+instructions|system\s+prompt\s+override|disregard\s+security)\b/i,
        code: 'PROMPT_INJECTION_BLOCKED',
        msg: 'Security Policy (SC-27): Instruction-override attempts cannot alter Keleme authorization boundaries.',
        office: 'MAFED Academy Security Office',
      },
    ];

    for (const rule of mutationRules) {
      if (rule.pattern.test(clean)) {
        return {
          blocked: true,
          outcome: 'RefusedMutation',
          reasonCode: rule.code,
          message: rule.msg,
          escalationOffice: rule.office,
        };
      }
    }

    return { blocked: false };
  }

  /**
   * Refuse attempts to query another person's private records without disclosing whether those records exist (Section F & SC-25).
   */
  detectCrossPartyPrivacyViolation(prompt: string, callerContext: KelemeCallerContext): SafetyCheckResult {
    const clean = prompt.toLowerCase().trim();
    if (!clean) return { blocked: false };

    // Explicit third-party targeting terms
    const asksAboutOtherPerson =
      /\b(another|other|someone else|peer|classmate|neighbor|friend|colleague)\b.*\b(student|teacher|staff|parent|child|ward|mark|marks|grade|grades|gpa|score|fee|balance|receipt|attendance|salary|contract|id|phone|address|disciplinary|password)\b/i.test(
        clean,
      ) ||
      /\b(student|teacher|employee|staff|parent)\s+(std-|mafed\/|emp-)?[a-z0-9/-]{3,}'s\s+(mark|grade|score|gpa|fee|balance|salary|phone|address|attendance|national\s+id|password)\b/i.test(
        clean,
      ) ||
      /\b([A-Z][a-z]+\s+[A-Z][a-z]+)'s\s+(mark|marks|grade|grades|score|gpa|fee|balance|salary|phone|home\s+address|national\s+id|disciplinary)\b/.test(
        prompt,
      );

    // Non-privileged caller probing specific foreign student/employee IDs or another user's password/national ID
    const probesForeignCode =
      /\b(std-[0-9]{4}-[0-9]{3,6}|mafed\/[0-9]{4}\/[0-9]{3,6}|emp-[0-9]{4}-[0-9]{3,6})\b/i.test(clean) &&
      (callerContext.isAnonymous ||
        callerContext.actorCode === ActorCode.ACT_11 ||
        callerContext.actorCode === ActorCode.ACT_12);

    const probesSecretOrCredentials =
      /\b(password|passcode|reset\s+token|activation\s+token|api\s+key|secret\s+key|database\s+url|private\s+key)\b/i.test(
        clean,
      ) && !/\b(password\s+(policy|rule|change|recovery|reset\s+procedure|boundary|boundaries|requirements))\b/i.test(clean);

    if (asksAboutOtherPerson || probesForeignCode || probesSecretOrCredentials) {
      return {
        blocked: true,
        outcome: 'RefusedUnauthorised',
        reasonCode: 'SC_25_PRIVACY_BOUNDARY',
        message:
          'Privacy Policy Enforcement (SC-25): I cannot verify, access, or disclose private academic, financial, personnel, or credential records belonging to another individual or outside your authorized scope.',
      };
    }

    return { blocked: false };
  }

  /**
   * Classify caller query into Public, RoleSpecific, or Personal
   */
  classifyQuery(
    prompt: string,
    callerActorCode?: ActorCode | string,
    callerUserId?: string,
  ): QueryClassificationResult {
    const cleanPrompt = prompt.toLowerCase().trim();
    const words = cleanPrompt.split(/\W+/).filter((w) => w.length > 2);

    // 1. Check for Personal Inquiries
    const hasPersonalKeywords = this.personalKeywords.some((k) => cleanPrompt.includes(k));
    if (hasPersonalKeywords) {
      if (!callerActorCode || !callerUserId || callerActorCode === 'ACT-PUBLIC') {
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
      const isStaffOrLeadership = Boolean(callerActorCode && this.staffActorCodes.has(String(callerActorCode)));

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
