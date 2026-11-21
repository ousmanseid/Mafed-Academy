/**
 * MAFED Academy School Management Information System (SMIS)
 * School Board Member (ACT-15) Domain Engine & Institutional Seed Data
 *
 * Authority & Governance:
 * - Actor Code: ACT-15
 * - Full Name: Ato Kassahun Belayneh
 * - Institutional Email: board@mafed.edu.et
 * - Username: board.kassahun
 * - Clearance Level: LEVEL_5_FIDUCIARY_GOVERNANCE
 * - Boundary of Authority:
 *     Quarterly institutional performance, fiduciary solvency, policy ratification,
 *     major capital expenditure approval, and statutory expulsion ratification.
 *     Strictly prohibited from altering operational marks, classroom attendance,
 *     or daily financial cashier records (BR-030).
 */

export interface BoardMemberProfile {
  actorCode: 'ACT-15';
  roleTitle: string;
  fullName: string;
  username: string;
  institutionalEmail: string;
  boardRole: string; // e.g. "Chairman of the Board of Trustees", "Chair of Finance & Audit Committee"
  committeeAssignments: string[];
  termOfOffice: string;
  clearanceLevel: string;
  conflictOfInterestDeclared: boolean;
  declarationDate: string;
}

export interface FiduciaryQuarterSummary {
  quarter: string; // e.g. "Q1 2017 E.C. (Fall 2026)"
  grossTuitionRevenueEtb: number;
  admissionsRegistrationRevenueEtb: number;
  facultyPayrollEtb: number;
  campusOperationsEtb: number;
  netOperatingSurplusEtb: number;
  capitalReserveFundEtb: number;
  cbeBirrLiquidBalanceEtb: number;
  telebirrLiquidBalanceEtb: number;
  surplusMarginPercent: number;
  solvencyStatus: 'EXEMPLARY' | 'ON_TARGET' | 'NEEDS_ATTENTION';
}

export interface AcademicStrategicBenchmark {
  metricId: string;
  title: string;
  category: 'MOE_NATIONAL' | 'STEM_EXCELLENCE' | 'FACULTY_CREDENTIALS' | 'RETENTION';
  currentValue: string;
  targetValue: string;
  benchmarkStandard: string;
  status: 'EXCEEDED' | 'ACHIEVED' | 'IN_PROGRESS';
  notes: string;
}

export interface BoardResolutionItem {
  id: string; // e.g. "RES-2026-004"
  title: string;
  category: 'FIDUCIARY' | 'POLICY' | 'EXPULSION' | 'CAPITAL_EXPANSION' | 'ACCREDITATION';
  sponsor: string;
  dateProposed: string;
  status: 'RATIFIED' | 'UNDER_REVIEW' | 'TABLED';
  votesInFavor: number;
  votesAgainst: number;
  abstentions: number;
  effectiveDate: string;
  summary: string;
}

export interface ExpulsionEscalationCase {
  caseId: string; // e.g. "EXP-2026-002"
  studentId: string;
  studentName: string;
  gradeLevel: string;
  incidentSummary: string;
  directorRecommendation: string; // From ACT-03
  hearingDate: string;
  boardDecision: 'PENDING_RATIFICATION' | 'RATIFIED_EXPULSION' | 'COMMUTED_TO_SUSPENSION' | 'DISMISSED';
  ratifiedBy?: string;
  ratificationDate?: string;
  legalCounselReview: string;
}

export interface CapitalExpansionProject {
  projectId: string; // e.g. "PRJ-STEM-PH2"
  projectName: string;
  allocatedBudgetEtb: number;
  expendedEtb: number;
  completionPercent: number;
  leadArchitect: string;
  targetHandoverDate: string;
  milestoneStatus: 'ON_SCHEDULE' | 'MINOR_DELAY' | 'COMPLETED';
  description: string;
}

export interface AccreditationComplianceItem {
  regulatoryBody: string;
  licenseNumber: string;
  standing: 'LEVEL_4_EXCELLENCE' | 'FULLY_ACCREDITED' | 'RENEWAL_PENDING';
  lastInspectionDate: string;
  nextRenewalDate: string;
  inspectionLeadOfficer: string;
  statutoryConditions: string[];
}

export const BOARD_MEMBER_PROFILE: BoardMemberProfile = {
  actorCode: 'ACT-15',
  roleTitle: 'School Board Trustee & Chair of Governance Committee',
  fullName: 'Ato Kassahun Belayneh',
  username: 'board.kassahun',
  institutionalEmail: 'board@mafed.edu.et',
  boardRole: 'Trustee & Chair of Finance, Audit & Strategy Committee',
  committeeAssignments: [
    'Finance & Fiduciary Oversight Committee (Chair)',
    'Academic Standards & Accreditation Docket',
    'Disciplinary Appeals & Expulsion Ratification Panel',
    'Bole Campus Capital Expansion Steering Group',
  ],
  termOfOffice: '2024 – 2028 (4-Year Institutional Mandate)',
  clearanceLevel: 'LEVEL_5_FIDUCIARY_GOVERNANCE',
  conflictOfInterestDeclared: true,
  declarationDate: '2026-09-01 (Annual Statutory Filing)',
};

export const INITIAL_FIDUCIARY_QUARTERS: FiduciaryQuarterSummary[] = [
  {
    quarter: 'Q1 2017 E.C. (Current Quarter)',
    grossTuitionRevenueEtb: 14820000,
    admissionsRegistrationRevenueEtb: 1140000,
    facultyPayrollEtb: 6450000,
    campusOperationsEtb: 2180000,
    netOperatingSurplusEtb: 7330000,
    capitalReserveFundEtb: 18500000,
    cbeBirrLiquidBalanceEtb: 12400000,
    telebirrLiquidBalanceEtb: 6100000,
    surplusMarginPercent: 45.9,
    solvencyStatus: 'EXEMPLARY',
  },
  {
    quarter: 'Q4 2016 E.C. (Prior Fiscal Year)',
    grossTuitionRevenueEtb: 13950000,
    admissionsRegistrationRevenueEtb: 820000,
    facultyPayrollEtb: 6100000,
    campusOperationsEtb: 2340000,
    netOperatingSurplusEtb: 6330000,
    capitalReserveFundEtb: 15200000,
    cbeBirrLiquidBalanceEtb: 9800000,
    telebirrLiquidBalanceEtb: 5400000,
    surplusMarginPercent: 42.8,
    solvencyStatus: 'EXEMPLARY',
  },
];

export const INITIAL_ACADEMIC_BENCHMARKS: AcademicStrategicBenchmark[] = [
  {
    metricId: 'BM-MOE-01',
    title: 'Grade 12 National University Entrance Qualification Rate',
    category: 'MOE_NATIONAL',
    currentValue: '98.6%',
    targetValue: '95.0%',
    benchmarkStandard: 'MoE National Average: 43.2% (MAFED ranks in top 1% nationwide)',
    status: 'EXCEEDED',
    notes: '142 of 144 registered Grade 12 students achieved university admission cutoffs.',
  },
  {
    metricId: 'BM-STEM-02',
    title: 'Natural Sciences & Advanced STEM Student Cohort Ratio',
    category: 'STEM_EXCELLENCE',
    currentValue: '54.8%',
    targetValue: '50.0%',
    benchmarkStandard: 'Regional High School Norm: 35.0%',
    status: 'EXCEEDED',
    notes: '680 students enrolled across Physics, Chemistry, Biology, and Advanced Computing tracks.',
  },
  {
    metricId: 'BM-FAC-03',
    title: 'Pedagogical Faculty with Masters / Post-Graduate Degrees',
    category: 'FACULTY_CREDENTIALS',
    currentValue: '68.5%',
    targetValue: '65.0%',
    benchmarkStandard: 'AAEB Category 4 Standard: 50.0%',
    status: 'ACHIEVED',
    notes: 'Fully verified against HR credentials database under ACT-06.',
  },
  {
    metricId: 'BM-RET-04',
    title: 'Annual Student Retention & Re-enrollment Velocity',
    category: 'RETENTION',
    currentValue: '99.2%',
    targetValue: '98.0%',
    benchmarkStandard: 'Private Independent School Index: 94.0%',
    status: 'EXCEEDED',
    notes: 'Bole Campus enrollment maintained at 1,240 / 1,250 capacity.',
  },
];

export const INITIAL_BOARD_RESOLUTIONS: BoardResolutionItem[] = [
  {
    id: 'RES-2026-001',
    title: 'Ratification of Academic Year 2017 E.C. Tuition Fee Schedule (BR-023)',
    category: 'FIDUCIARY',
    sponsor: 'Finance & Fiduciary Oversight Committee',
    dateProposed: '2026-08-15',
    status: 'RATIFIED',
    votesInFavor: 7,
    votesAgainst: 0,
    abstentions: 0,
    effectiveDate: '2026-09-01',
    summary: 'Approved 8.5% inflationary adjustment to fund faculty competitive wage increases and new optical fiber infrastructure.',
  },
  {
    id: 'RES-2026-002',
    title: 'Establishment of STEM Robotics & AI Innovation Wing Capital Reserve',
    category: 'CAPITAL_EXPANSION',
    sponsor: 'Ato Kassahun Belayneh',
    dateProposed: '2026-09-20',
    status: 'RATIFIED',
    votesInFavor: 6,
    votesAgainst: 1,
    abstentions: 0,
    effectiveDate: '2026-10-01',
    summary: 'Allocated ETB 8,500,000 from FY2016 operating reserves for Phase 2 construction of the advanced engineering annex.',
  },
  {
    id: 'RES-2026-003',
    title: 'Periodic Review & Reaffirmation of Safeguarding & Child Protection Code',
    category: 'POLICY',
    sponsor: 'Academic Standards Committee',
    dateProposed: '2026-10-10',
    status: 'RATIFIED',
    votesInFavor: 7,
    votesAgainst: 0,
    abstentions: 0,
    effectiveDate: '2026-10-15',
    summary: 'Reaffirmed annual statutory compliance with Addis Ababa Education Bureau Child Safety Directive #14.',
  },
  {
    id: 'RES-2026-004',
    title: 'Ratification of Formal Permanent Expulsion Case #EXP-2026-001',
    category: 'EXPULSION',
    sponsor: 'Disciplinary Appeals Panel & Director ACT-03',
    dateProposed: '2026-11-15',
    status: 'UNDER_REVIEW',
    votesInFavor: 5,
    votesAgainst: 0,
    abstentions: 2,
    effectiveDate: '2026-11-25',
    summary: 'Formal board ratification required following Level 3 severe physical safety breach escalation from School Director.',
  },
];

export const INITIAL_EXPULSION_CASES: ExpulsionEscalationCase[] = [
  {
    caseId: 'EXP-2026-001',
    studentId: 'STU-2026-0914',
    studentName: 'Yonas Solomon Girma',
    gradeLevel: 'Grade 11 - Section B',
    incidentSummary:
      'Repeat severe safety violation: deliberate discharge of commercial fire extinguisher into occupied chemistry laboratory, resulting in respiratory triage of two students.',
    directorRecommendation:
      'Director Girma Tadesse (ACT-03) recommends permanent expulsion pursuant to Institutional Disciplinary Code Section 8.4, with provision of official transcript transfer documentation.',
    hearingDate: '2026-11-18',
    boardDecision: 'PENDING_RATIFICATION',
    legalCounselReview: 'Affirmed: Due process respected; student and guardian attended Level 3 hearing with signed minutes.',
  },
  {
    caseId: 'EXP-2026-000',
    studentId: 'STU-2025-0412',
    studentName: 'Tewodros Bekele',
    gradeLevel: 'Grade 12 - Section A',
    incidentSummary:
      'Systematic counterfeit generation of standardized entrance examination assessment materials.',
    directorRecommendation:
      'Director recommended permanent expulsion with notification to Addis Ababa Regional Education Bureau.',
    hearingDate: '2025-10-12',
    boardDecision: 'RATIFIED_EXPULSION',
    ratifiedBy: 'Ato Kassahun Belayneh (Chairman)',
    ratificationDate: '2025-10-15',
    legalCounselReview: 'Full statutory compliance confirmed.',
  },
];

export const INITIAL_CAPITAL_PROJECTS: CapitalExpansionProject[] = [
  {
    projectId: 'PRJ-STEM-PH2',
    projectName: 'Bole Campus Phase 2: STEM Robotics & Renewable Energy Innovation Center',
    allocatedBudgetEtb: 8500000,
    expendedEtb: 3820000,
    completionPercent: 45,
    leadArchitect: 'Addis Design & Engineering Consortium',
    targetHandoverDate: '2027-02-15',
    milestoneStatus: 'ON_SCHEDULE',
    description: '4-story specialized wing with 3 robotics fabrication labs, clean energy testbeds, and 200-seat lecture amphitheater.',
  },
  {
    projectId: 'PRJ-SOLAR-01',
    projectName: 'Campus Solar Photovoltaic Microgrid & Battery Storage (60kW)',
    allocatedBudgetEtb: 3400000,
    expendedEtb: 3250000,
    completionPercent: 95,
    leadArchitect: 'Ethio Green Energy Systems',
    targetHandoverDate: '2026-12-01',
    milestoneStatus: 'COMPLETED',
    description: 'Provides 100% uninterruptible power for computer labs, server NOC, and administration during national grid disruptions.',
  },
];

export const ACCREDITATION_STANDING: AccreditationComplianceItem = {
  regulatoryBody: 'Federal Democratic Republic of Ethiopia — Ministry of Education (MoE)',
  licenseNumber: 'MOE/AA/GEN-SEC/2017-0941',
  standing: 'LEVEL_4_EXCELLENCE',
  lastInspectionDate: '2026-09-15',
  nextRenewalDate: '2028-09-14',
  inspectionLeadOfficer: 'Dr. Wondwossen Mengistu (Chief MoE Inspector)',
  statutoryConditions: [
    'Curriculum fully aligned with Ethiopian National General Secondary & Preparatory Framework',
    'Faculty qualifications certified above 65% post-graduate threshold',
    'Fire safety, laboratory fume extraction, and emergency egress verified compliant',
    'School governance charter and independent board composition validated annually',
  ],
};
