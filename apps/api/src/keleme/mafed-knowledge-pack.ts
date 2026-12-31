import { ActorCode } from '@mafed/shared';
import { PROMOTION_THRESHOLD } from '../examinations/academic-calculation.js';
import type { ParsedSectionBlock } from './pdf-extractor.service.js';

/** The official promotion rule in words, with the number the calculation itself uses. */
export const PROMOTION_POLICY_TEXT =
  `A student moves to the next grade only when BOTH annual averages are above ${PROMOTION_THRESHOLD}: the Mathematics annual average and the overall annual average of all courses. ` +
  `Exactly ${PROMOTION_THRESHOLD} is not enough. No other single subject decides promotion. The annual average uses both semesters; for a student who joined in Semester 2 it includes the Semester 1 marks of the previous school. ` +
  `While an official mark is missing, the decision stays pending; a missing mark never counts as zero.`;

export type MafedKnowledgeCollection =
  | 'mafed_core_overview'
  | 'mafed_actor_roles_permissions'
  | 'mafed_admission_enrollment'
  | 'mafed_student_guardian'
  | 'mafed_academic_structure'
  | 'mafed_assessment_results'
  | 'mafed_finance_tariffs'
  | 'mafed_payments_chapa'
  | 'mafed_hr_recruitment'
  | 'mafed_governance_it'
  | 'mafed_notifications_reporting'
  | 'mafed_security_privacy'
  | 'mafed_user_guides_faq'
  | 'mafed_api_tool_catalog';

export const MAFED_KNOWLEDGE_COLLECTIONS: readonly MafedKnowledgeCollection[] = [
  'mafed_core_overview',
  'mafed_actor_roles_permissions',
  'mafed_admission_enrollment',
  'mafed_student_guardian',
  'mafed_academic_structure',
  'mafed_assessment_results',
  'mafed_finance_tariffs',
  'mafed_payments_chapa',
  'mafed_hr_recruitment',
  'mafed_governance_it',
  'mafed_notifications_reporting',
  'mafed_security_privacy',
  'mafed_user_guides_faq',
  'mafed_api_tool_catalog',
] as const;

export interface PartitionedKnowledgeUnit {
  title: string;
  collectionName: MafedKnowledgeCollection;
  module: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  roleVisibility?: string[];
  contentText: string;
  conflictFlag?: boolean;
  unresolvedDecisionId?: string;
}

interface SectionRoutingRule {
  pattern: RegExp;
  titlePrefix: string;
  collectionName: MafedKnowledgeCollection;
  module: string;
  sourceOffice: 'Registrar' | 'Finance' | 'Academics' | 'Director';
  audienceScope: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  roleVisibility?: string[];
  conflictFlag?: boolean;
  unresolvedDecisionId?: string;
}

const SECTION_ROUTING_RULES: SectionRoutingRule[] = [
  {
    pattern: /^(1\.|2\.|appendix\s+b)/i,
    titlePrefix: 'MAFED Academy Core Overview & Knowledge Priority',
    collectionName: 'mafed_core_overview',
    module: 'core_overview',
    sourceOffice: 'Director',
    audienceScope: 'All',
  },
  {
    pattern: /^(3\.|4\.)/i,
    titlePrefix: 'MAFED 15 Actor Categories & Authorization Policy',
    collectionName: 'mafed_actor_roles_permissions',
    module: 'iam_rbac',
    sourceOffice: 'Director',
    audienceScope: 'All',
  },
  {
    pattern: /^5\./i,
    titlePrefix: 'Admission, Application Fees & Grade-Specific Evidence',
    collectionName: 'mafed_admission_enrollment',
    module: 'admissions',
    sourceOffice: 'Registrar',
    audienceScope: 'Public',
  },
  {
    pattern: /^6\./i,
    titlePrefix: 'Student Identity, Yearly Enrollment & Verified Guardians',
    collectionName: 'mafed_student_guardian',
    module: 'student_guardian',
    sourceOffice: 'Registrar',
    audienceScope: 'All',
  },
  {
    pattern: /^7\./i,
    titlePrefix: 'Grades 9-12 Academic Structure, Streams & Teaching Scope',
    collectionName: 'mafed_academic_structure',
    module: 'academics',
    sourceOffice: 'Academics',
    audienceScope: 'All',
  },
  {
    pattern: /^8\./i,
    titlePrefix: 'Assessment Rules (Test, Assignment, Final /60) & Approval Chain',
    collectionName: 'mafed_assessment_results',
    module: 'examinations',
    sourceOffice: 'Academics',
    audienceScope: 'All',
  },
  {
    pattern: /^9\./i,
    titlePrefix: 'Finance Tariffs, Invoices & Chapa Payment Integrity',
    collectionName: 'mafed_finance_tariffs',
    module: 'finance',
    sourceOffice: 'Finance',
    audienceScope: 'All',
  },
  {
    pattern: /^10\./i,
    titlePrefix: 'Human Resources, Recruitment, Contracts & Teacher Onboarding',
    collectionName: 'mafed_hr_recruitment',
    module: 'hr_staff',
    sourceOffice: 'Director',
    audienceScope: 'Staff',
  },
  {
    pattern: /^11\./i,
    titlePrefix: 'Director, School Board Governance & IT Support Boundaries',
    collectionName: 'mafed_governance_it',
    module: 'governance_it',
    sourceOffice: 'Director',
    audienceScope: 'Staff',
    roleVisibility: [
      ActorCode.ACT_01,
      ActorCode.ACT_02,
      ActorCode.ACT_03,
      ActorCode.ACT_14,
      ActorCode.ACT_15,
    ],
  },
  {
    pattern: /^12\./i,
    titlePrefix: 'Communications, Persistent Notifications & Reporting Policy',
    collectionName: 'mafed_notifications_reporting',
    module: 'communications',
    sourceOffice: 'Director',
    audienceScope: 'All',
  },
  {
    pattern: /^(13\.|14\.|15\.)/i,
    titlePrefix: 'Keleme Technical Architecture, RAG Metadata & API Tool Catalog',
    collectionName: 'mafed_api_tool_catalog',
    module: 'keleme_architecture',
    sourceOffice: 'Director',
    audienceScope: 'Staff',
    roleVisibility: [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_14],
  },
  {
    pattern: /^(16\.|17\.|18\.)/i,
    titlePrefix: 'Keleme Security, Performance, Privacy & Audit Standards',
    collectionName: 'mafed_security_privacy',
    module: 'security_audit',
    sourceOffice: 'Director',
    audienceScope: 'Staff',
    roleVisibility: [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_14, ActorCode.ACT_15],
  },
  {
    pattern: /^19\./i,
    titlePrefix: 'Unresolved Policy Items & Source Reconciliation Register',
    collectionName: 'mafed_core_overview',
    module: 'unresolved_policies',
    sourceOffice: 'Director',
    audienceScope: 'All',
    conflictFlag: true,
    unresolvedDecisionId: 'TBD-KEL-UNRESOLVED-V1',
  },
  {
    pattern: /^(20\.|21\.|appendix\s+a)/i,
    titlePrefix: 'Keleme Required Behaviors, FAQ & Acceptance Checklist',
    collectionName: 'mafed_user_guides_faq',
    module: 'user_guides',
    sourceOffice: 'Director',
    audienceScope: 'All',
  },
];

/**
 * Maps extracted PDF sections into clean Appendix A collection documents so each policy area keeps
 * its proper audienceVisibility, module, sourceOffice, and unresolved-conflict metadata.
 */
export function partitionSectionsIntoKnowledgeUnits(
  sections: ParsedSectionBlock[],
  fallbackTitle: string,
  defaults?: {
    sourceOffice?: 'Registrar' | 'Finance' | 'Academics' | 'Director';
    audienceScope?: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
    module?: string;
    collectionName?: MafedKnowledgeCollection;
  },
): PartitionedKnowledgeUnit[] {
  if (sections.length === 0) return [];

  const grouped = new Map<string, PartitionedKnowledgeUnit>();

  for (const sec of sections) {
    const matched = SECTION_ROUTING_RULES.find((r) => r.pattern.test(sec.headingPath) || r.pattern.test(sec.heading));
    const collectionName = matched?.collectionName ?? defaults?.collectionName ?? 'mafed_core_overview';
    const module = matched?.module ?? defaults?.module ?? 'general';
    const sourceOffice = matched?.sourceOffice ?? defaults?.sourceOffice ?? 'Director';
    const audienceScope = matched?.audienceScope ?? defaults?.audienceScope ?? 'All';
    const title = matched ? `${matched.titlePrefix}` : fallbackTitle;
    const key = `${collectionName}|${title}`;

    const existing = grouped.get(key);
    const formattedBlock = `## ${sec.headingPath}\n${sec.content}`;
    if (existing) {
      existing.contentText = `${existing.contentText}\n\n${formattedBlock}`;
      if (matched?.conflictFlag) existing.conflictFlag = true;
      if (matched?.unresolvedDecisionId && !existing.unresolvedDecisionId) {
        existing.unresolvedDecisionId = matched.unresolvedDecisionId;
      }
    } else {
      grouped.set(key, {
        title,
        collectionName,
        module,
        sourceOffice,
        audienceScope,
        roleVisibility: matched?.roleVisibility,
        contentText: formattedBlock,
        conflictFlag: matched?.conflictFlag,
        unresolvedDecisionId: matched?.unresolvedDecisionId,
      });
    }
  }

  return Array.from(grouped.values());
}

/**
 * Canonical versioned baseline derived verbatim from Mafed_Academy_Keleme_AI_RAG_Knowledge_Base.pdf (v1.0, 2026-12-15)
 * for environments where the external PDF file path is unavailable (e.g. clean containers or isolated CI runners).
 */
export const MAFED_BASELINE_KNOWLEDGE_UNITS: PartitionedKnowledgeUnit[] = [
  {
    title: 'MAFED Academy Core Overview, Streams & Knowledge Priority (v1.0)',
    collectionName: 'mafed_core_overview',
    module: 'core_overview',
    sourceOffice: 'Director',
    audienceScope: 'All',
    contentText: [
      '## 1. How Keleme AI must use this knowledge',
      'Keleme AI is the conversational assistant for Mafed Academy (Bole Bulbula Campus, Addis Ababa, Ethiopia; official contact email: mafedacademyteam@gmail.com). Never treat static PDF documentation as live database truth. Always verify live student, guardian, fee, payment, attendance, result, HR and admission facts from authorized backend APIs with timestamps.',
      '• Knowledge priority: Use latest owner-confirmed rules first; approved versioned knowledge records for stable school policies; authenticated backend APIs for live data. Keep unresolved items marked unresolved rather than inventing a rule.',
      '## 2. Mafed Academy academic structure (Grades 9-12)',
      'Mafed Academy operates Grades 9, 10, 11 and 12. Grades 11 and 12 support Natural Science and Social Science streams where configured. A person, login account, employee record, role and time-bounded leadership appointment are distinct concepts. Department Head and Head of Grade are time-bounded appointments held by a teacher/employee.',
    ].join('\n\n'),
  },
  {
    title: 'Admission Pathways, Application/Registration Fee Rule & Evidence (v1.0)',
    collectionName: 'mafed_admission_enrollment',
    module: 'admissions',
    sourceOffice: 'Registrar',
    audienceScope: 'Public',
    contentText: [
      '## 5. Admission, application and enrollment > Current owner-confirmed application fee rule',
      'Application/registration fee is for NEW applicants only. It is payable during the application process before final application submission when an approved application fee tariff is configured. Existing enrolled students must not be billed the new-applicant registration fee. Returning Mafed students do not repeat admission registration merely to report for a new academic year.',
      '• Finance proposes a fee tariff and School Director approval is required before it becomes effective. Applicants must not submit payment amounts from client input.',
      '• Forward workflow: Admission processing -> required Finance payment/verification stage -> Registrar completion. Payment alone does not approve an application or enroll a student.',
      '## 5. Admission, application and enrollment > Grade-specific admission evidence',
      '• New Grade 9 applicant: Grade 8 Ministry result document only. Do not demand Grade 7 marks or unrelated prior-school semester records.',
      '• Grade 10 or above transfer applicant: Grade 8 Ministry result plus Grade 9 first- and second-semester marks, yearly averages and ranks as applicable.',
      '• Returning Mafed student: No new admission registration; reports for the new academic year through the returning-student portal and yearly enrollment/fee process.',
    ].join('\n\n'),
  },
  {
    title: 'Student Identity, Yearly Enrollment & Verified Guardians (v1.0)',
    collectionName: 'mafed_student_guardian',
    module: 'student_guardian',
    sourceOffice: 'Registrar',
    audienceScope: 'All',
    contentText: [
      '## 6. Student identity, yearly enrollment and guardians > Guardian invitation and relationship',
      'A permanent Student ID identifies the learner across academic years while each academic year has a separate StudentEnrollment record (year, grade, stream where applicable, section, enrollment status).',
      '• Guardian accounts are matched by verified email/phone without duplicating an existing Person or UserAccount. Guardians receive a time-limited activation link to set their own password; passwords are never emailed in plain text.',
      '• Knowing a Student ID is NOT sufficient to access a student record. The guardian-to-student link must be Verified by the Registrar (with academicAccess/financialAccess permissions checked per child) before a parent may view academic, attendance, or financial records.',
    ].join('\n\n'),
  },
  {
    title: 'Grades 9-12 Assessment Rules, Final /60 & Sequential Approvals (v1.0)',
    collectionName: 'mafed_assessment_results',
    module: 'examinations',
    sourceOffice: 'Academics',
    audienceScope: 'All',
    contentText: [
      '## 8. Assessment, marks, approvals and semester ranking',
      'Confirmed assessment presentation and calculation rules:',
      '• Do NOT use letter grades (such as A, B, or C) in student result presentation.',
      '• Do NOT calculate or display subject ranks. Only show the student semester-based overall rank based on approved published semester results.',
      '• No mid-examination component is part of the current specified calculation.',
      '• Assessment components are ONLY: Test, Assignment, and Final Examination.',
      '• The Final Examination component is out of 60 marks (Test + Assignment share the remaining 40 marks out of 100 in the current examination configuration, or exact configured component max/weights must be read from the active examination configuration; do not invent missing component weights if unconfigured).',
      '## 8. Assessment, marks, approvals and semester ranking > Promotion to the next grade',
      PROMOTION_POLICY_TEXT,
      '## 8. Assessment, marks, approvals and semester ranking > Approval chain',
      'Teacher (enters/submits marks for assigned courses) -> Department Head (reviews department subject marks; cannot self-approve own submitted marks per IC-05) -> Head of Grade (reviews grade package and semester ranking; same rule) -> Registrar (final verification and official publication). When a head entered the marks themself, or one person holds both posts for the same marks, the School Director decides that step instead. Unapproved marks must never be shown to students or guardians.',
    ].join('\n\n'),
  },
  {
    title: 'Finance Tariffs, Invoices, Monthly Obligations & Chapa Payments (v1.0)',
    collectionName: 'mafed_payments_chapa',
    module: 'finance',
    sourceOffice: 'Finance',
    audienceScope: 'All',
    contentText: [
      '## 9. Finance, tariffs, invoices and payments > Tariff lifecycle & Chapa integrity',
      'Finance proposes a shared fee tariff/version; the School Director approves or rejects (rejection requires a reason). Submitted tariffs are locked against editing; effective dates determine when a tariff takes effect. Approved tariffs apply across all eligible students/applicants and must not silently overwrite previously issued invoices.',
      '• The master design includes 10 monthly fee obligations in an academic year. Always read live invoices, approved fee items, allocations, and payment status from backend Finance APIs — never guess a fee amount.',
      '• Payment verification (Chapa, Telebirr, CBE Birr, or verified bank slip) is strictly server-side with webhook signature and amount verification. Never trust browser redirects or typed references alone. One official receipt is generated per confirmed settlement.',
      '• Fees are paid online with Pay with Chapa: the payer chooses telebirr, CBE Birr or another method on the Chapa page, not in Mafed Academy. If an already enrolled student sees a new-applicant registration fee invoice, flag it for Finance review rather than advising them it is normally payable.',
    ].join('\n\n'),
  },
  {
    title: 'HR Recruitment, Contracts & Teacher Account Onboarding (v1.0)',
    collectionName: 'mafed_hr_recruitment',
    module: 'hr_staff',
    sourceOffice: 'Director',
    audienceScope: 'Staff',
    contentText: [
      '## 10. Human resources and employee lifecycle',
      'HR manages vacancies, candidate screening, shortlisting, interviews, and hiring recommendations routed to the School Director for approval. After Director approval, HR issues an employment offer/contract with secure accept/decline token links.',
      '• Once the candidate accepts the contract, HR completes employee profile and teacher onboarding (creating linked Person, Employee, UserAccount, and Teacher role). NO second Director approval is required to create the accepted employee account.',
      '• Newly onboarded teachers receive a username and time-limited activation/temporary-password flow requiring password change on first login, appear in the real Teacher List, and wait for Department Head class/subject assignment before seeing class rosters.',
    ].join('\n\n'),
  },
  {
    title: 'Security, Privacy, 15 Actors & Escalation Rules (v1.0)',
    collectionName: 'mafed_security_privacy',
    module: 'security_audit',
    sourceOffice: 'Director',
    audienceScope: 'All',
    contentText: [
      '## 16. Security, privacy and safety rules for Keleme',
      'Keleme AI enforces backend RBAC across all 15 actor categories: Super Admin (ACT-01), Admin (ACT-02), School Director (ACT-03), Registrar (ACT-04), Admission Officer (ACT-05), HR Officer (ACT-06), Accountant (ACT-07), Teacher (ACT-08), Department Head (ACT-09 active appointment), Head of Grade (ACT-10 active appointment), Student (ACT-11), Parent/Guardian (ACT-12 verified child link), Public Visitor/Applicant (ACT-13), IT Support Officer (ACT-14), School Board (ACT-15).',
      '• Never expose passwords, OTPs, activation tokens, API keys, database credentials, National IDs, or private records of another person. Refuse cross-party lookups without confirming whether records exist.',
      '• Never bypass approvals (cannot approve admissions/tariffs, publish results, verify payments, hire staff, assign teachers outside authority, or alter marks). Only use explicitly permitted confirmation-gated workflows where authorized.',
    ].join('\n\n'),
  },
  {
    title: 'Unresolved Institutional Policy Items Register (v1.0)',
    collectionName: 'mafed_core_overview',
    module: 'unresolved_policies',
    sourceOffice: 'Director',
    audienceScope: 'All',
    conflictFlag: true,
    unresolvedDecisionId: 'TBD-KEL-UNRESOLVED-V1',
    contentText: [
      '## 19. Unresolved items and source reconciliation',
      'Treat these items as explicit unknowns unless live configuration or management approval exists in the database:',
      '• Exact Test vs Assignment split within the 40-mark non-Final allocation when not configured in the active examination components (Final Examination is /60; no mid-exam, no letter grades, no subject rank).',
      '• Exact current course catalogue beyond live DB tables; read live configured Curriculum/Subject records.',
      '• External payment providers beyond Chapa, specific late-payment penalties, refund approval thresholds, and Board quorum thresholds where unconfigured.',
      '• When a question asks about an unresolved policy or missing approval, Keleme must explicitly mark it unresolved and refer to the responsible office (ERR-13).',
    ].join('\n\n'),
  },
];
