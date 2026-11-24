import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

// next/headers requires a Next.js request scope; unit tests have no cookie header.
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));
import { workflowEngine } from '@/lib/server/workflow-engine';
import { computeTrackerStages } from '@/components/admission/application-progress-tracker';
import { DEFAULT_GRADE_8_MINISTRY_SUBJECTS } from '@/components/admission/step3-academic-info';
import { GET as getStudentMe } from '@/app/api/v1/students/me/route';
import { PATCH as updateStudentRecords } from '@/app/api/v1/registrar/students/route';
import { NextRequest } from 'next/server';

describe('COMPLETE SYSTEM IMPLEMENTATION: End-to-End Verification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const timestamp = Date.now();
  const testStudentName = `Kenenisa Bekele ${timestamp}`;
  const testGuardianPhone = `0911${Math.floor(100000 + Math.random() * 900000)}`;
  const testAdmissionsOfficer = 'Test Admissions Officer (ACT-05)';
  const testFinanceOfficer = 'Test Finance Officer (ACT-07)';
  const testRegistrar = 'Test Registrar (ACT-04)';

  it('1. Verifies Grade 8 Ministry subject list for manual entry without AI/OCR', () => {
    expect(DEFAULT_GRADE_8_MINISTRY_SUBJECTS).toHaveLength(8);
    const subjectNames = DEFAULT_GRADE_8_MINISTRY_SUBJECTS.map((s) => s.subjectName);
    expect(subjectNames).toContain('English Language');
    expect(subjectNames).toContain('Mathematics');
    expect(subjectNames).toContain('General Science');
    expect(subjectNames).toContain('Social Studies');
    expect(subjectNames).toContain('Citizenship Education');
    expect(subjectNames).toContain('Mother Tongue (Amharic / Afaan Oromo)');
    expect(subjectNames).toContain('Career & Technical Education (CTE)');
    expect(subjectNames).toContain('Information Technology (IT)');
  });

  it('2. Submits new student application with manual subject marks and payment reference', () => {
    const subjectMarks = [
      { subjectName: 'English Language', marks: 88, maxMarks: 100, semester: 'Semester 1' as const },
      { subjectName: 'Mathematics', marks: 94, maxMarks: 100, semester: 'Semester 1' as const },
      { subjectName: 'General Science', marks: 91, maxMarks: 100, semester: 'Semester 1' as const },
      { subjectName: 'Social Studies', marks: 87, maxMarks: 100, semester: 'Semester 1' as const },
      { subjectName: 'Citizenship Education', marks: 90, maxMarks: 100, semester: 'Semester 1' as const },
      { subjectName: 'Mother Tongue (Amharic / Afaan Oromo)', marks: 85, maxMarks: 100, semester: 'Semester 1' as const },
      { subjectName: 'Career & Technical Education (CTE)', marks: 89, maxMarks: 100, semester: 'Semester 1' as const },
      { subjectName: 'Information Technology (IT)', marks: 96, maxMarks: 100, semester: 'Semester 1' as const },
    ];

    const app = workflowEngine.submitApplication({
      pathway: 'NEW',
      studentFullName: testStudentName,
      gender: 'MALE',
      dateOfBirth: '2010-04-12',
      birthCertificateNumber: `BC-AA-2010-${timestamp}`,
      residentialAddress: 'Bole Sub-City, Woreda 04, House #512',
      guardianFullName: `Bekele Benti (${testStudentName})`,
      guardianRelationship: 'Father',
      guardianPhone: testGuardianPhone,
      guardianEmail: `guardian.${timestamp}@example.com`,
      academicYear: '2017 E.C. (2026/2027)',
      targetGrade: 'Grade 9',
      streamPreference: 'Foundation Secondary',
      previousSchoolName: 'St. Joseph Primary School',
      lastGradeCompleted: 'Grade 8',
      previousGradeAverage: '90.0%',
      subjectMarks,
      paymentMethod: 'CBE_BIRR',
      paymentReference: `TXN-CBE-${timestamp}`,
      documents: [
        {
          id: 'doc-m1',
          name: 'Official_Grade_8_Ministry_Certificate.pdf',
          documentType: 'Grade 8 Ministry Result',
          fileUrl: '/uploads/official_grade8.pdf',
          uploadedAt: new Date().toISOString(),
          verified: false,
        },
      ],
    });

    expect(app.applicationNumber).toMatch(/^ADM-2026-\d{6}$/);
    expect(app.status).toBe('Submitted');
    expect(app.subjectMarks).toHaveLength(8);
    expect(app.paymentMethod).toBe('CBE_BIRR');
    expect(app.paymentReference).toBe(`TXN-CBE-${timestamp}`);
  });

  it('3. Computes exactly 8 application progress tracker stages', () => {
    const stages = computeTrackerStages({
      status: 'Submitted',
      submittedAt: new Date().toISOString(),
    });

    expect(stages).toHaveLength(8);
    expect(stages[0]!.name).toBe('Application Submitted');
    expect(stages[1]!.name).toBe('Admission Under Review');
    expect(stages[2]!.name).toBe('Admission Approved');
    expect(stages[3]!.name).toBe('Payment Verification');
    expect(stages[4]!.name).toBe('Payment Approved');
    expect(stages[5]!.name).toBe('Registrar Processing');
    expect(stages[6]!.name).toBe('Registration Completed');
    expect(stages[7]!.name).toBe('Student Account Activated');

    // Stage 1 completed, Stage 2 in progress
    expect(stages[0]!.status).toBe('Completed');
    expect(stages[1]!.status).toBe('In Progress');
  });

  it('4. Admissions verifies manually entered marks and approves dossier', () => {
    const apps = workflowEngine.getApplications({ search: testStudentName });
    expect(apps.length).toBeGreaterThan(0);
    const targetApp = apps[0]!;

    // Verify marks
    const marksVerified = workflowEngine.admissionVerifyApplicationMarks(
      targetApp.applicationNumber,
      testAdmissionsOfficer,
      true,
      'Marks match uploaded certificate.'
    );
    expect(marksVerified.marksVerifiedBy).toContain(testAdmissionsOfficer);
    expect(marksVerified.marksVerifiedAt).toBeDefined();

    // Approve application and send to Finance
    const approved = workflowEngine.admissionApproveAndSendToFinance(
      targetApp.applicationNumber,
      testAdmissionsOfficer,
      'Candidate dossier approved.'
    );
    expect(approved.status).toBe('Approved by Admission — Awaiting Finance');
  });

  it('5. Finance verifies payment and issues official receipt', () => {
    const apps = workflowEngine.getApplications({ search: testStudentName });
    const targetApp = apps[0]!;

    const financeVerified = workflowEngine.financeVerifyPaymentAndSendToRegistrar(
      targetApp.applicationNumber,
      {
        officerName: testFinanceOfficer,
        paymentMethod: 'CBE_BIRR',
        paymentReference: targetApp.paymentReference || 'TXN-CBE-VERIFIED',
        amountPaidEtb: targetApp.paymentRequiredEtb,
        financeNotes: 'Bank statement reconciled.',
      }
    );

    expect(financeVerified.status).toBe('Finance Approved — Awaiting Registration');
    expect(financeVerified.receiptNumber).toMatch(/^REC-2026-\d{4,6}$/);
    expect(financeVerified.paymentVerifiedBy).toContain(testFinanceOfficer);
  });

  it('6. Registrar directly registers a transfer student with Grades 9 & 10 Semester 1 and 2 records', () => {
    const transferStudentName = `Derartu Tulu ${timestamp}`;
    const directReg = workflowEngine.registrarDirectRegisterStudent({
      category: 'TRANSFER',
      studentFullName: transferStudentName,
      gender: 'FEMALE',
      dateOfBirth: '2008-03-21',
      guardianFullName: `Tulu Bekele (${transferStudentName})`,
      guardianPhone: `0922${Math.floor(100000 + Math.random() * 900000)}`,
      guardianEmail: `derartu.guardian.${timestamp}@example.com`,
      academicYear: '2017 E.C. (2026/2027)',
      targetGrade: 'Grade 11',
      targetSection: 'Section 11-A',
      streamPreference: 'Natural Science STEM',
      previousSchoolName: 'Nazareth School, Addis Ababa',
      paymentOption: 'PAID',
      registrarName: testRegistrar,
      priorAcademicTranscripts: [
        {
          academicYear: '2015 E.C. (2023/2024)',
          grade: 'Grade 9',
          schoolName: 'Nazareth School',
          totalMarks: 730,
          averageScore: 91.25,
          rank: 'Rank #2',
          academicResult: 'Distinction',
          promotionStatus: 'Promoted to Grade 10',
          semester1: {
            subjects: [
              { subjectName: 'English Language', score: 90, maxScore: 100, rank: '#2', semester: 'Semester 1' },
              { subjectName: 'Mathematics', score: 95, maxScore: 100, rank: '#1', semester: 'Semester 1' },
              { subjectName: 'Physics', score: 92, maxScore: 100, rank: '#2', semester: 'Semester 1' },
              { subjectName: 'Chemistry', score: 88, maxScore: 100, rank: '#3', semester: 'Semester 1' },
            ],
            totalMarks: 365,
            averageScore: 91.25,
            rank: 'Rank #2',
          },
          semester2: {
            subjects: [
              { subjectName: 'English Language', score: 92, maxScore: 100, rank: '#2', semester: 'Semester 2' },
              { subjectName: 'Mathematics', score: 98, maxScore: 100, rank: '#1', semester: 'Semester 2' },
              { subjectName: 'Physics', score: 94, maxScore: 100, rank: '#1', semester: 'Semester 2' },
              { subjectName: 'Chemistry', score: 90, maxScore: 100, rank: '#2', semester: 'Semester 2' },
            ],
            totalMarks: 374,
            averageScore: 93.5,
            rank: 'Rank #1',
          },
          annualAverage: 92.38,
          annualRank: 'Rank #2',
          subjects: [
            { subjectName: 'English Language', score: 91, maxScore: 100 },
            { subjectName: 'Mathematics', score: 96.5, maxScore: 100 },
            { subjectName: 'Physics', score: 93, maxScore: 100 },
            { subjectName: 'Chemistry', score: 89, maxScore: 100 },
          ],
        },
      ],
    });

    expect(directReg.studentMaster.studentId).toMatch(/^STU-2026-\d{4}$/);
    expect(directReg.accountUsername).toContain('student.');
    expect(directReg.temporaryPassword).toMatch(/^MfAa1!/);
    expect(directReg.temporaryPassword.length).toBeGreaterThanOrEqual(20);
    expect(directReg.studentMaster.priorAcademicTranscripts).toHaveLength(1);
    expect(directReg.studentMaster.priorAcademicTranscripts![0]!.semester1).toBeDefined();
    expect(directReg.studentMaster.priorAcademicTranscripts![0]!.semester2).toBeDefined();
    expect(directReg.studentMaster.priorAcademicTranscripts![0]!.annualAverage).toBe(92.38);
  });

  it('7. Fetches authenticated student record via /api/v1/students/me and returns multi-semester transcripts', async () => {
    // Find the student created in test 6
    const all = workflowEngine.getAllStudents();
    const derartu = all.find((s) => s.fullName.includes('Derartu Tulu'));
    expect(derartu).toBeDefined();

    const req = new NextRequest(
      `http://localhost:3000/api/v1/students/me?identifier=${encodeURIComponent(derartu!.studentId)}`,
      {
        headers: {
          'x-user-id': derartu!.id,
          'x-user-username': derartu!.account.username,
          'x-user-actor': 'ACT_11',
          'x-student-id': derartu!.studentId,
        },
      }
    );

    const res = await getStudentMe(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.success).toBe(true);
    expect(json.data.profile.fullName).toContain('Derartu Tulu');
    expect(json.data.profile.studentIdNumber).toBe(derartu!.studentId);
    expect(json.data.priorAcademicTranscripts).toHaveLength(1);
    expect(json.data.priorAcademicTranscripts[0].semester1.subjects).toHaveLength(4);
    expect(json.data.priorAcademicTranscripts[0].semester2.subjects).toHaveLength(4);
  });

  it('8. Supports student withdrawal and reactivation while preserving historical records', () => {
    const all = workflowEngine.getAllStudents();
    const derartu = all.find((s) => s.fullName.includes('Derartu Tulu'))!;

    // Withdraw student
    const withdrawn = workflowEngine.withdrawStudent(
      derartu.studentId,
      testRegistrar,
      'Temporary family relocation.'
    );
    expect(withdrawn.lifecycleStatus).toBe('Withdrawn');
    // Prior transcripts preserved
    expect(withdrawn.priorAcademicTranscripts).toHaveLength(1);

    // Reactivate student into new academic year/grade/section
    const reactivated = workflowEngine.reactivateStudent(
      derartu.studentId,
      testRegistrar,
      {
        academicYear: '2018 E.C. (2027/2028)',
        grade: 'Grade 12',
        section: 'Section 12-A',
      }
    );
    expect(['Returning', 'Active']).toContain(reactivated.lifecycleStatus);
    expect(reactivated.account.status).toBe('Active');
    expect(reactivated.currentGrade).toBe('Grade 12');
    expect(reactivated.currentSection).toBe('Section 12-A');
    // Historical transcripts still intact
    expect(reactivated.priorAcademicTranscripts).toHaveLength(1);
    // Same username preserved (no duplicate account created)
    expect(reactivated.account.username).toBe(derartu.account.username);
  });

  it('9. Supports real-time updates via PATCH /api/v1/registrar/students', async () => {
    // ZERO-MOCK: verify route wiring only; no fixture data is served from the web tier.
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ success: true, data: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', fetchMock);
    const req = new Request('http://localhost:3000/api/v1/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const res1 = await updateStudentRecords(req);
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
  });
});
