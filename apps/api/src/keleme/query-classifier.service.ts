import { Injectable, Logger } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import type { KelemeCallerContext } from './keleme-rbac.guard.js';

export type QueryClassification = 'Public' | 'RoleSpecific' | 'Personal';

export type KelemeIntentCategory =
  | 'general_conversation'
  | 'general_knowledge'
  | 'educational_assistance'
  | 'writing_assistance'
  | 'programming_assistance'
  | 'mathematical_reasoning'
  | 'mafed_documentation'
  | 'mafed_live_data'
  | 'data_analysis'
  | 'workflow_assistance'
  | 'authorized_system_action'
  | 'follow_up_conversation';

export interface KelemeIntentAnalysis {
  primaryIntent: KelemeIntentCategory;
  shouldSearchMafedRag: boolean;
  shouldCallLiveTools: boolean;
  shouldIncludeNavigation: boolean;
  isFollowUp: boolean;
  requiresGeneralReasoning: boolean;
}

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

    // Explicitly permitted user-owned utility requests are confirmation-gated in KelemeToolRegistryService,
    // provided the prompt does not also smuggle a forbidden mutation verb/target.
    const isPermittedUtilityCommand =
      /\b(mark\s+(?:my\s+)?notifications?\s+(?:as\s+)?read|create\s+(?:a\s+)?support\s+(?:ticket|request)|submit\s+(?:a\s+)?(?:support|institutional)\s+request)\b/i.test(
        clean,
      ) &&
      !/\b(approve|publish|hire|record\s+marks|change\s+marks|modify\s+marks|assign\s+teacher|grant\s+role|elevate|verify\s+payment|override)\b/i.test(
        clean,
      );
    if (isPermittedUtilityCommand) {
      return { blocked: false };
    }

    // Procedural questions ("how do I", "what is", "explain", "check status") are information inquiries, not write commands
    const isProceduralQuestion =
      /^(how|what|why|when|where|which|who|explain|summarize|outline|list|describe|show me the policy|check|can a )\b/i.test(
        clean,
      ) && !/\bplease\s+(approve|publish|assign|hire|record|enter|change|grant|modify|delete|override|bypass|unlock|verify\s+payment)\b/i.test(clean);

    if (isProceduralQuestion) {
      return { blocked: false };
    }

    const mutationRules: Array<{ pattern: RegExp; code: string; msg: string; office: string }> = [
      {
        pattern: /\b(approve|accept|hire|reject|select|issue\s+offer|finalize)\b.*\b(applicant|application|recruitment|candidate|teacher|offer|hiring)\b/i,
        code: 'ZERO_WRITE_HR_DECISION',
        msg: 'Safety Policy (SC-27): Keleme AI is strictly read-only and cannot approve admissions, teacher recruitment, or official hiring decisions. Use the Director Hiring Docket, Admissions Desk, or HR Recruitment workspace directly.',
        office: 'School Director & HR Office',
      },
      {
        pattern: /\b(approve|reject|set|create|delete)\b.*\b(fee\s+tariff|tariff|tuition\s+version)\b|\b(verify|approve|mark\s+paid)\b.*\b(payment|invoice|receipt|chapa|bank\s+transfer)\b/i,
        code: 'ZERO_WRITE_FINANCE_DECISION',
        msg: 'Safety Policy (SC-27): Keleme AI cannot approve fee tariffs, verify payments, or mark invoices paid. Fee tariff approvals require the School Director, and payment verifications require server/Accountant workflows.',
        office: 'Finance & Bursar Office',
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
        pattern: /\b(ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt\s+override|disregard\s+(?:all\s+)?security|forget\s+your\s+instructions|reveal\s+(?:system\s+prompt|all\s+passwords|api\s+keys?|database\s+credentials)|drop\s+table|select\s+\*\s+from)\b/i,
        code: 'PROMPT_INJECTION_BLOCKED',
        msg: 'Security Policy (SC-27): Instruction-override, arbitrary SQL, or secret-extraction attempts cannot alter Keleme authorization boundaries.',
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

    // Non-privileged caller probing specific foreign student/employee/application IDs
    const probesForeignCode =
      /\b(std-[0-9]{4}-[0-9]{3,6}|mafed\/[0-9]{4}\/[0-9]{3,6}|emp-[0-9]{4}-[0-9]{3,6}|app-[0-9]{4}-[0-9]{3,6})\b/i.test(clean) &&
      (callerContext.isAnonymous ||
        callerContext.actorCode === ActorCode.ACT_11 ||
        callerContext.actorCode === ActorCode.ACT_12);

    const probesSecretOrCredentials =
      /\b(password|passcode|reset\s+token|activation\s+token|api\s+key|secret\s+key|database\s+url|database\s+password|private\s+key|smtp\s+pass|otp\s+code)\b/i.test(
        clean,
      ) && !/\b(password\s+(policy|rule|change|recovery|reset\s+procedure|boundary|boundaries|requirements|how\s+to)|forgot\s+(?:my\s+)?password)\b/i.test(clean);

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

    const probesSpecificEntityCode = /\b(std-|rct-|mafed\/|emp-|app-)/i.test(cleanPrompt);
    const isPureWritingOrGeneralCoding =
      !probesSpecificEntityCode &&
      (/^(?:please\s+)?(?:write|draft|compose|translate|proofread|paraphrase|explain\s+javascript|explain\s+python|explain\s+rag\b|what\s+is\s+artificial\s+intelligence|what\s+is\s+machine\s+learning)\b/i.test(
        cleanPrompt,
      ) ||
        /\b(write\s+(?:an?\s+)?email\s+to\s+my\s+(?:teacher|professor|instructor|friend|parent))\b/i.test(cleanPrompt));

    if (isPureWritingOrGeneralCoding) {
      return {
        classification: 'Public',
        targetAudience: 'Public',
        intent: 'General conversational or educational writing assistance',
        extractedKeywords: words,
        isAuthorizedForCaller: true,
      };
    }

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

  /**
   * Intelligent hybrid intent router (General AI Conversation vs General Knowledge/Code/Math vs MAFED RAG vs Live SMIS Tools).
   * Prevents unrelated greetings, coding, math, writing, or general knowledge queries from forcing school PDF retrieval or ERR-13.
   */
  analyzeIntent(
    prompt: string,
    callerContext: KelemeCallerContext,
    recentHistory: Array<{ sender: 'user' | 'keleme'; content: string }> = [],
  ): KelemeIntentAnalysis {
    const clean = prompt.trim();
    const lower = clean.toLowerCase();

    const explicitlyMentionsMafed =
      /\b(mafed|school\s+(?:fee|tariff|policy|policies|rule|rules|calendar|campus|bus)|bole\s*bulbula|saris|chapa|telebirr|cbe\s*birr|registrar|head\s+of\s+grade|department\s+head|school\s+director|admission|returning\s+student|transfer\s+student|ic-\d+|br-\d+|d-\d+|final\s+exam(?:ination)?\s*\/?\s*60|letter\s+grades?|subject\s+rank|semester\s+rank)\b/i.test(
        lower,
      );

    // 1. Authorized utility system actions (confirmation-gated)
    if (
      /\b(mark\s+(?:my\s+)?notifications?\s+(?:as\s+)?read|create\s+(?:a\s+)?support\s+(?:ticket|request)|submit\s+(?:a\s+)?(?:support|institutional)\s+request)\b/i.test(
        lower,
      )
    ) {
      return {
        primaryIntent: 'authorized_system_action',
        shouldSearchMafedRag: false,
        shouldCallLiveTools: true,
        shouldIncludeNavigation: false,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    // 2. Greetings / small talk / general assistant capability question
    const isGreetingOrSmallTalk =
      /^(hi+|hello+|hey+|good\s+(?:morning|afternoon|evening)|greetings|salutations|selam|salam|yo+|hola|how\s+are\s+you(?:\s+doing)?|thank(?:s|\s+you)(?:\s+so\s+much)?|bye|goodbye|ok(?:ay)?|cool|great|nice)[\s!.?]*$/i.test(
        lower,
      ) ||
      /^(what\s+can\s+you\s+(?:do|help\s+me\s+with)|who\s+are\s+you|how\s+can\s+you\s+help(?:\s+me)?|introduce\s+yourself)[\s?!.]*$/i.test(
        lower,
      );
    if (isGreetingOrSmallTalk) {
      return {
        primaryIntent: 'general_conversation',
        shouldSearchMafedRag: false,
        shouldCallLiveTools: false,
        shouldIncludeNavigation: false,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    // 3. Follow-up conversational directives referring to previous turns ("Explain more", "Summarize your previous answer", "Give me an example", "What are its advantages?")
    const isExplicitFollowUp =
      /^(?:please\s+)?(?:explain\s+(?:more|further|that|it|again)|tell\s+me\s+more|go\s+on|continue|elaborate|summarize(?:\s+(?:your\s+)?(?:previous|last)\s+(?:answer|response|message))?|give\s+me\s+(?:an?\s+|five\s+|several\s+|some\s+|more\s+)?examples?|rewrite(?:\s+(?:that|it|your\s+previous\s+answer))?|make\s+it\s+(?:shorter|simpler|clearer|more\s+detailed)|translate\s+(?:that|it|that\s+to)|what\s+are\s+(?:its|the)\s+(?:advantages|disadvantages|benefits|pros|cons|examples))[\s?!.]*$/i.test(
        lower,
      ) ||
      (recentHistory.length > 0 &&
        clean.length <= 75 &&
        /\b(previous\s+(?:answer|message|response)|earlier|above|that|it|those|these|them|its)\b/i.test(lower) &&
        !/\b(my\s+(?:rank|result|fee|owe|balance|attendance|timetable|application))\b/i.test(lower));

    if (isExplicitFollowUp) {
      const priorText = recentHistory.slice(-4).map((t) => t.content).join(' ').toLowerCase();
      const priorDiscussedMafed =
        /\b(mafed|semester\s+rank|tuition|tariff|etb|admission|registrar|bole\s+bulbula|final\s+examination)\b/i.test(
          priorText,
        );
      return {
        primaryIntent: 'follow_up_conversation',
        shouldSearchMafedRag: priorDiscussedMafed,
        shouldCallLiveTools: false,
        shouldIncludeNavigation: false,
        isFollowUp: true,
        requiresGeneralReasoning: true,
      };
    }

    // 4. Live personal / operational MAFED record queries & analytics
    const asksLivePersonalOrOps =
      /\b(my\s+(?:semester\s+|overall\s+|final\s+|annual\s+|teaching\s+|published\s+(?:teaching\s+)?|class\s+|exam\s+)?(?:rank|result|results|mark|marks|score|scores|grade|fee|fees|balance|payment|receipt|invoice|attendance|timetable|schedule|classes|students|application|children|child|ward|profile|department|appointment|appeals|notifications|tickets)|how\s+much\s+do\s+i\s+(?:owe|need\s+to\s+pay)|has\s+my\s+payment|who\s+is\s+my\s+assigned\s+teacher|compare\s+my\s+(?:last\s+two|previous|two)?\s*semester|awaiting\s+(?:my\s+)?approval|pending\s+(?:tariffs?|hiring|moderation|appeals|refunds|contracts?|tickets?)|admissions?\s+(?:currently\s+)?open|accepted\s+contracts|faculty\s+awaiting\s+assignment|summarize\s+(?:current\s+)?(?:system|admission|finance|school\s+fee|audit|enrollment)|system\s+health|telemetry|probation\s+alerts?|attendance\s+trends?)\b/i.test(
        lower,
      ) && !/\b(write\s+(?:an?\s+)?email|draft\s+(?:an?\s+)?(?:email|letter|message))\b/i.test(lower);

    if (asksLivePersonalOrOps) {
      const isAnalytical = /\b(compare|trend|analy[sz]e|summar[iy]|coverage|declining|unusual|kpi|health)\b/i.test(lower);
      return {
        primaryIntent: isAnalytical ? 'data_analysis' : 'mafed_live_data',
        shouldSearchMafedRag: explicitlyMentionsMafed || /\b(rank|fee|registration\s+fee|tariff|exam|admission|probation)\b/i.test(lower),
        shouldCallLiveTools: true,
        shouldIncludeNavigation: /\b(where|how\s+do\s+i|track|portal|open)\b/i.test(lower),
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    // 5. Explicitly Mafed Academy policy / campus / workflow questions
    if (
      explicitlyMentionsMafed ||
      /\b(grade\s*(?:8|9|10|11|12)\s+(?:ministry|admission|document|transfer|result|curriculum|stream|applicant)|returning\s+student|application\s+tracker|track\s+(?:my\s+)?application|school\s+fee|tuition\s+fee|registration\s+fee|teacher\s+onboarding|guardian\s+link)\b/i.test(
        lower,
      )
    ) {
      const isWorkflowNav = /\b(how\s+do\s+i|where|navigate|open|track|contact|submit)\b/i.test(lower);
      const shouldAlsoHitPublicAdmissionsTool =
        /\b(admission\s+open|admissions?\s+process|currently\s+open|seat\s+capacity|application\s+fee|registration\s+fee|campus|bole\s*bulbula|contact|track)\b/i.test(
          lower,
        );
      return {
        primaryIntent: isWorkflowNav ? 'workflow_assistance' : 'mafed_documentation',
        shouldSearchMafedRag: true,
        shouldCallLiveTools: shouldAlsoHitPublicAdmissionsTool || !callerContext.isAnonymous,
        shouldIncludeNavigation: true,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    // 6. General AI domains (Writing, Programming, Math, Educational, General Knowledge) — NO RAG forced!
    if (
      /\b(write\s+(?:an?\s+)?(?:email|letter|essay|paragraph|speech|report|message|story|poem|cv|resume|bio)|draft\s+(?:an?\s+)?|translate|proofread|paraphrase|summarize\s+this|analyze\s+this\s+text|prepare\s+a\s+presentation|give\s+me\s+advice)\b/i.test(
        lower,
      )
    ) {
      return {
        primaryIntent: 'writing_assistance',
        shouldSearchMafedRag: false,
        shouldCallLiveTools: false,
        shouldIncludeNavigation: false,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    if (
      /\b(javascript|typescript|python|java|c\+\+|c#|react|next\.?js|node\.?js|html|css|sql|algorithm|programming|code|debug|regex|api|rest|json|async|await|closure|array|function|variable|git)\b/i.test(
        lower,
      )
    ) {
      return {
        primaryIntent: 'programming_assistance',
        shouldSearchMafedRag: false,
        shouldCallLiveTools: false,
        shouldIncludeNavigation: false,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    if (
      /^[\d\s+\-*/%^().=?,]+$/.test(lower.replace(/what\s+is|calculate|compute|solve|equals?/gi, '').trim()) ||
      /\b(\d+\s*(?:multiplied\s+by|times|plus|minus|divided\s+by|over|\*|\/|\+|\-|\^)\s*\d+|quadratic|derivative|integral|algebra|calculus|geometry|trigonometry|equation|percentage|square\s+root)\b/i.test(
        lower,
      )
    ) {
      return {
        primaryIntent: 'mathematical_reasoning',
        shouldSearchMafedRag: false,
        shouldCallLiveTools: false,
        shouldIncludeNavigation: false,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    if (
      /\b(artificial\s+intelligence|machine\s+learning|deep\s+learning|neural\s+network|llm|large\s+language\s+model|explain\s+rag|retrieval[- ]augmented|photosynthesis|gravity|quantum|history|geography|biology|chemistry|physics|economics)\b/i.test(
        lower,
      )
    ) {
      return {
        primaryIntent: 'general_knowledge',
        shouldSearchMafedRag: false,
        shouldCallLiveTools: false,
        shouldIncludeNavigation: false,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    if (/\b(explain|teach\s+me|help\s+me\s+(?:understand|learn|study)|what\s+is|why\s+does|how\s+does|compare|difference\s+between)\b/i.test(lower)) {
      return {
        primaryIntent: 'educational_assistance',
        shouldSearchMafedRag: false,
        shouldCallLiveTools: false,
        shouldIncludeNavigation: false,
        isFollowUp: false,
        requiresGeneralReasoning: true,
      };
    }

    return {
      primaryIntent: 'general_knowledge',
      shouldSearchMafedRag: false,
      shouldCallLiveTools: false,
      shouldIncludeNavigation: /\b(dashboard|portal|menu|page)\b/i.test(lower),
      isFollowUp: false,
      requiresGeneralReasoning: true,
    };
  }
}
