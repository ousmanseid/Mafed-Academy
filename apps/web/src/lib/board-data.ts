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

/**
 * Institution-wide fee position from GET /reports/executive-overview (finance block).
 * Only figures the API actually computes are carried; payroll, bank balances and
 * reserves are not tracked by the system and are therefore not represented.
 */
export interface FiduciaryQuarterSummary {
  label: string; // e.g. academic year name the figures were computed for
  totalInvoicedEtb: number;
  totalCollectedEtb: number;
  totalOutstandingEtb: number;
  collectionRatePercent: number;
}

/** Students of the current year, from the students and sections blocks of the same overview. */
export interface BoardEnrollment {
  total: number;
  byGrade: { gradeName: string; count: number }[];
  seatsTaken: number;
  seats: number;
}

export interface AcademicStrategicBenchmark {
  metricId: string;
  title: string;
  category: 'MOE_NATIONAL' | 'STEM_EXCELLENCE' | 'FACULTY_CREDENTIALS' | 'RETENTION';
  currentValue: string;
  /** Only set when an approved target exists on record; no target is invented. */
  targetValue?: string;
  benchmarkStandard?: string;
  status?: 'EXCEEDED' | 'ACHIEVED' | 'IN_PROGRESS';
  notes: string;
}

/** A recorded governance decision (GovernanceDecision via GET /governance/decisions). */
export interface BoardResolutionItem {
  id: string;
  decisionNumber: string;
  decisionType: string; // PolicyApproval | AccountRestriction | Expulsion | General
  category: 'FIDUCIARY' | 'POLICY' | 'EXPULSION' | 'CAPITAL_EXPANSION' | 'ACCREDITATION' | 'GENERAL';
  targetEntityType: string;
  targetEntityId: string;
  summary: string;
  decidedAt: string;
  meetingCode: string;
}

/** A disciplinary case (GET /governance/disciplinary-cases) plus any recorded board decision on it. */
export interface ExpulsionEscalationCase {
  caseId: string;
  studentId: string;
  studentName: string;
  severity: string; // Minor | Moderate | Major | Severe
  caseStatus: string; // Open | Investigating | HearingScheduled | DecisionMade | Appealed | Closed
  incidentSummary: string;
  recordedAt: string;
  boardDecision: 'PENDING_RATIFICATION' | 'DECISION_RECORDED';
  decisionNumber?: string;
  decisionSummary?: string;
  ratificationDate?: string;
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
