/**
 * MAFED Academy School Management Information System (SMIS)
 * School Board Member (ACT-15) Domain Engine & Institutional Domain Model
 *
 * Authority & Governance:
 * - Actor Code: ACT-15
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
  roleTitle: '',
  fullName: '',
  username: '',
  institutionalEmail: '',
  boardRole: '',
  committeeAssignments: [],
  termOfOffice: '',
  clearanceLevel: '',
  conflictOfInterestDeclared: false,
  declarationDate: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_FIDUCIARY_QUARTERS: FiduciaryQuarterSummary[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ACADEMIC_BENCHMARKS: AcademicStrategicBenchmark[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_BOARD_RESOLUTIONS: BoardResolutionItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_EXPULSION_CASES: ExpulsionEscalationCase[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_CAPITAL_PROJECTS: CapitalExpansionProject[] = []; // ZERO-MOCK: fabricated records removed

export const ACCREDITATION_STANDING: AccreditationComplianceItem = {
  regulatoryBody: '',
  licenseNumber: '',
  standing: '' as unknown as AccreditationComplianceItem['standing'],
  lastInspectionDate: '',
  nextRenewalDate: '',
  inspectionLeadOfficer: '',
  statutoryConditions: [],
}; // ZERO-MOCK: fabricated records removed
