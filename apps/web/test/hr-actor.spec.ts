import { describe, it, expect } from 'vitest';
import {
  INITIAL_HR_OFFICER_PROFILE,
  INITIAL_EMPLOYEES,
  INITIAL_VACANCIES,
  INITIAL_CANDIDATES,
  INITIAL_LEAVE_REQUESTS,
  INITIAL_CREDENTIAL_AUDITS,
  INITIAL_HR_METRICS,
} from '../src/lib/hr-data';
import { HR_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getEmployeesRoute, POST as postEmployeeRoute } from '../src/app/api/v1/hr/employees/route';
import { GET as getLeavesRoute, POST as postLeaveRoute } from '../src/app/api/v1/hr/leaves/route';
import { GET as getCandidatesRoute, POST as postCandidateRoute } from '../src/app/api/v1/hr/candidates/route';

describe('ACT-06: Human Resources Officer Specification & Faculty Governance', () => {
  it('defines the official 10 dedicated HR navigation items', () => {
    expect(HR_NAV_ITEMS).toHaveLength(10);

    const labels = HR_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Employee Directory');
    expect(labels).toContain('Job Vacancies');
    expect(labels).toContain('Candidate Pipeline');
    expect(labels).toContain('Employment Contracts');
    expect(labels).toContain('Leave Administration');
    expect(labels).toContain('Pedagogical Credentials');
    expect(labels).toContain('Director Hiring Docket');
    expect(labels).toContain('Keleme HR Advisor');
    expect(labels).toContain('HR Officer Profile');

    // All routes must point under /hr
    HR_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/hr(\/|$)/);
    });
  });

  it('verifies HR Officer Selamawit Desta Legesse credentials and jurisdiction boundary', () => {
    expect(INITIAL_HR_OFFICER_PROFILE.fullName).toBe('Selamawit Desta Legesse');
    expect(INITIAL_HR_OFFICER_PROFILE.staffId).toBe('STF-HR-0061');
    expect(INITIAL_HR_OFFICER_PROFILE.email).toBe('hr@mafed.edu.et');
    expect(INITIAL_HR_OFFICER_PROFILE.roleTitle).toContain('Human Resources Officer');
    expect(INITIAL_HR_OFFICER_PROFILE.officeLocation).toContain('Bole HQ');
  });

  it('enforces employee master records data integrity and Ethiopian national ID format (MOD-11, BR-002)', () => {
    expect(INITIAL_EMPLOYEES.length).toBeGreaterThanOrEqual(8);

    INITIAL_EMPLOYEES.forEach((emp) => {
      expect(emp.employeeCode).toMatch(/^EMP-2026-\d{4}$/);
      expect(emp.phone).toMatch(/^\+251/);
      expect(emp.nationalIdOrKebele).toMatch(/^ETH-AA-/);
      expect(emp.salaryMonthlyEtb).toBeGreaterThanOrEqual(20000);
      expect(['FULL_TIME', 'CONTRACT', 'PART_TIME']).toContain(emp.employmentType);
    });

    const fullTimeStaff = INITIAL_EMPLOYEES.filter((e) => e.employmentType === 'FULL_TIME');
    expect(fullTimeStaff.length).toBeGreaterThan(0);
  });

  it('validates active job vacancies and approved headcount requisition rules (MOD-07, WF-05)', () => {
    expect(INITIAL_VACANCIES.length).toBeGreaterThanOrEqual(3);

    INITIAL_VACANCIES.forEach((vac) => {
      expect(vac.vacancyCode).toMatch(/^VAC-2026-\d{3}$/);
      expect(vac.openPositions).toBeGreaterThanOrEqual(1);
      expect(vac.qualificationRequired.length).toBeGreaterThan(15);
      expect(['Open', 'Shortlisting', 'Closed']).toContain(vac.status);
    });
  });

  it('enforces Director hiring approval requirement and candidate pipeline states (WF-05, UC-40, BR-021)', () => {
    expect(INITIAL_CANDIDATES.length).toBeGreaterThanOrEqual(3);

    INITIAL_CANDIDATES.forEach((c) => {
      expect(c.applicationCode).toMatch(/^CAN-2026-\d{4}$/);
      expect(c.phone).toMatch(/^\+251/);
      expect(c.yearsExperience).toBeGreaterThanOrEqual(2);
    });

    const directorQueued = INITIAL_CANDIDATES.find((c) => c.status === 'SelectedForDirector');
    expect(directorQueued).toBeDefined();
    expect(directorQueued?.directorApprovalStatus).toBe('PENDING'); // BR-021

    const rejectedCandidate = INITIAL_CANDIDATES.find((c) => c.status === 'Rejected');
    expect(rejectedCandidate).toBeDefined();
    expect(rejectedCandidate?.rejectionReason).toBeDefined();
  });

  it('validates statutory leave administration and substitute coverage (UC-39, WF-07)', () => {
    expect(INITIAL_LEAVE_REQUESTS.length).toBeGreaterThanOrEqual(3);

    INITIAL_LEAVE_REQUESTS.forEach((leave) => {
      expect(leave.leaveRef).toMatch(/^LV-2026-\d{3}$/);
      expect(leave.daysCount).toBeGreaterThanOrEqual(1);
      expect(leave.startDate <= leave.endDate).toBe(true);
    });

    const approvedLeave = INITIAL_LEAVE_REQUESTS.find((l) => l.status === 'APPROVED');
    expect(approvedLeave).toBeDefined();
    expect(approvedLeave?.decidedBy).toBeDefined();

    const pendingLeave = INITIAL_LEAVE_REQUESTS.find((l) => l.status === 'PENDING');
    expect(pendingLeave).toBeDefined();
    expect(pendingLeave?.substituteTeacher).toBeDefined();
  });

  it('processes employee master records API requests (MOD-11)', async () => {
    // GET
    const getRes = await getEmployeesRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBeGreaterThanOrEqual(8);

    // POST New Employee
    const req = new Request('http://localhost:3000/api/v1/hr/employees', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Dawit Solomon Haile',
        email: 'dawit.solomon@mafed.edu.et',
        phone: '+251 91 888 7766',
        nationalIdOrKebele: 'ETH-AA-B6-990182',
        department: 'Mathematics & Computer Studies',
        roleTitle: 'Junior Algorithms Instructor',
        employmentType: 'FULL_TIME',
        salaryMonthlyEtb: 26000,
      }),
    });

    const postRes = await postEmployeeRoute(req);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.employeeCode).toMatch(/^EMP-2026-\d{4}$/);
    expect(postData.data.fullName).toBe('Dawit Solomon Haile');
  });

  it('processes leave requests decision API (UC-39)', async () => {
    // GET
    const getRes = await getLeavesRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.total).toBeGreaterThanOrEqual(3);

    // POST Approve
    const req = new Request('http://localhost:3000/api/v1/hr/leaves', {
      method: 'POST',
      body: JSON.stringify({
        leaveRef: 'LV-2026-001',
        decision: 'APPROVED',
      }),
    });

    const postRes = await postLeaveRoute(req);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.status).toBe('APPROVED');
    expect(postData.data.decidedBy).toBe('Selamawit Desta Legesse');
  });

  it('processes candidate submission to Director API enforcing BR-021', async () => {
    const req = new Request('http://localhost:3000/api/v1/hr/candidates', {
      method: 'POST',
      body: JSON.stringify({
        candidateId: 'CAN-2026-0012',
        action: 'SUBMIT_TO_DIRECTOR',
      }),
    });

    const postRes = await postCandidateRoute(req);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.status).toBe('SelectedForDirector');
    expect(postData.data.directorApprovalStatus).toBe('PENDING');
  });
});
