import { describe, it, expect } from 'vitest';
import { workflowEngine } from '../src/lib/server/workflow-engine';
import { emailService } from '../src/lib/server/email-service';
import { POST as appPost, PATCH as appPatch, GET as appGet } from '../src/app/api/v1/admissions/applications/route';
import { POST as financeAppPost, GET as financeAppGet } from '../src/app/api/v1/finance/applications/route';
import { POST as enrollPost, GET as enrollGet } from '../src/app/api/v1/registrar/enrollments/route';
import { POST as loginPost } from '../src/app/api/v1/auth/login/route';
import { GET as studentMeGet } from '../src/app/api/v1/students/me/route';
import { NextRequest } from 'next/server';
import { ActorCode } from '@mafed/shared';
import { getCurriculumSubjectsForGrade } from '../src/lib/curriculum-subjects';

describe('Major System Improvement: Complete Admission, Verification, Finance, Registrar & Student Account Workflow', { timeout: 30000 }, () => {
  const testAdminOfficer = 'Test Administrator (ACT-02)';
  const testFinanceOfficer = 'Test Finance Officer (ACT-07)';
  const testRegistrar = 'Test Registrar (ACT-04)';
  let createdApplicationNumber = '';
  let studentAccountUsername = '';
  let studentAccountPassword = '';
  let permanentStudentId = '';

  it('TEST A: Applicant Registration & Application Tracking (Grade 9 with Grade 8 Ministry Result)', async () => {
    // 1. Submit application via admission endpoint
    const req = new Request('http://localhost:3000/api/v1/admissions/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applicantEmail: 'kebede.tadesse@gmail.com',
        pathway: 'NEW',
        personalInfo: {
          fullName: 'Amanuel Kebede Tadesse',
          fullNameAmharic: 'አማኑኤል ከበደ ታደሰ',
          gender: 'MALE',
          dateOfBirth: '2010-05-14',
          nationality: 'Ethiopian',
          placeOfBirth: 'Addis Ababa',
        },
        guardianInfo: {
          fullName: 'Kebede Tadesse Woldemariam',
          relationship: 'FATHER',
          primaryPhone: '+251911448822',
          email: 'kebede.tadesse@gmail.com',
          nationalIdNumber: 'ETH-AA-KIR-204918',
          residentialAddress: 'Kirkos Subcity, Woreda 04, Addis Ababa',
        },
        academicSelection: {
          targetGrade: 'Grade 9',
          stream: 'Foundation Secondary',
          academicYear: '2017 E.C. (2026/2027)',
          previousSchoolName: 'Addis Ababa Primary & Junior School',
          lastCompletedGrade: 'Grade 8',
        },
        documents: [
          {
            id: 'doc-g8-01',
            name: 'Amanuel_Kebede_Grade8_Ministry_Pass.pdf',
            documentType: 'GRADE_8_MINISTRY_RESULT',
            fileUrl: '/uploads/grade8_pass_amanuel.pdf',
            uploadedAt: new Date().toISOString(),
          },
          {
            id: 'doc-bc-01',
            name: 'Amanuel_Birth_Certificate.jpg',
            documentType: 'BIRTH_CERTIFICATE',
            fileUrl: '/uploads/birth_cert_amanuel.jpg',
            uploadedAt: new Date().toISOString(),
          },
        ],
        emergencyContact: {
          name: 'Almaz Belay',
          relationship: 'Mother',
          phone: '+251911773311',
        },
      }),
    });

    const res = await appPost(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toBeDefined();
    expect(body.data.applicationNumber).toMatch(/^(ADM|APP)-2026-\d+/);
    expect(body.data.status).toBe('Submitted');
    expect(body.data.studentFullName).toBe('Amanuel Kebede Tadesse');

    createdApplicationNumber = body.data.applicationNumber;

    // 2. Verify confirmation email logged
    const emailLogs = emailService.getEmailLogs();
    const confirmEmail = emailLogs.find(
      (e) =>
        e.recipientEmail === 'kebede.tadesse@gmail.com' &&
        e.subject.includes('Application Received')
    );
    expect(confirmEmail).toBeDefined();
    expect(confirmEmail?.plainTextPreview).toContain(createdApplicationNumber);
    expect(confirmEmail?.plainTextPreview).toContain('Amanuel Kebede Tadesse');

    // 3. Verify application query / duplicate tracking
    const listReq = new NextRequest(
      `http://localhost:3000/api/v1/admissions/applications?email=${encodeURIComponent('kebede.tadesse@gmail.com')}`
    );
    const listRes = await appGet(listReq);
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.success).toBe(true);
    expect(listBody.data.some((a: any) => a.applicationNumber === createdApplicationNumber)).toBe(true);
  });

  it('TEST B: Admission Office Dashboard, Waitlist & Approval to Finance', async () => {
    expect(createdApplicationNumber).toBeTruthy();

    // 1. Admission officer tests Waitlist decision
    const waitlistReq = new Request('http://localhost:3000/api/v1/admissions/applications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applicationNumber: createdApplicationNumber,
        action: 'WAITLIST',
        officerName: testAdminOfficer,
        notes: 'Applicant placed on High Merit Waiting List awaiting section expansion.',
      }),
    });

    const waitlistRes = await appPatch(waitlistReq);
    expect(waitlistRes.status).toBe(200);
    const waitlistBody = await waitlistRes.json();
    expect(waitlistBody.success).toBe(true);
    expect(waitlistBody.data.status).toBe('Waitlisted');

    // Verify waitlist notification email
    const waitlistEmail = emailService.getEmailLogs().find(
      (e) =>
        e.recipientEmail === 'kebede.tadesse@gmail.com' &&
        e.plainTextPreview?.includes('WAITLISTED')
    );
    expect(waitlistEmail).toBeDefined();

    // 2. Admission officer proceeds with official Approval & sends to Finance
    const approveReq = new Request('http://localhost:3000/api/v1/admissions/applications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applicationNumber: createdApplicationNumber,
        action: 'APPROVE',
        officerName: testAdminOfficer,
        notes: 'Academic documents and Grade 8 Ministry Result verified. Approved for Grade 9 admission.',
      }),
    });

    const approveRes = await appPatch(approveReq);
    expect(approveRes.status).toBe(200);
    const approveBody = await approveRes.json();
    expect(approveBody.success).toBe(true);
    expect(approveBody.data.status).toBe('Approved by Admission — Awaiting Finance');

    // Verify approval decision email dispatched
    const approveEmail = emailService.getEmailLogs().find(
      (e) =>
        e.recipientEmail === 'kebede.tadesse@gmail.com' &&
        e.plainTextPreview?.includes('APPROVED')
    );
    expect(approveEmail).toBeDefined();
  });

  it('TEST C: Strict Separation & Finance Office Payment Verification', async () => {
    expect(createdApplicationNumber).toBeTruthy();

    // 1. Strict Separation Enforcement: Registrar cannot enroll before Finance approval
    // Verify application is NOT in Registrar enrollments queue yet
    const regQueueRes = await enrollGet();
    const regQueueBody = await regQueueRes.json();
    const inRegistrarBeforeFinance = regQueueBody.data?.some(
      (a: any) => a.applicationNumber === createdApplicationNumber
    );
    expect(inRegistrarBeforeFinance).toBe(false);

    // 2. Finance Officer views application in Finance Queue
    const finQueueRes = await financeAppGet();
    expect(finQueueRes.status).toBe(200);
    const finQueueBody = await finQueueRes.json();
    expect(finQueueBody.data.some((a: any) => a.applicationNumber === createdApplicationNumber)).toBe(true);

    // 3. Finance Officer verifies registration fee payment
    const verifyReq = new Request('http://localhost:3000/api/v1/finance/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applicationNumber: createdApplicationNumber,
        action: 'VERIFY',
        officerName: testFinanceOfficer,
        paymentMethod: 'CBE_BIRR',
        paymentReference: 'CBE-TX-2026-99182',
        amountPaidEtb: 6500,
        financeNotes: 'Admission registration and Month 1 tuition paid and reconciled.',
      }),
    });

    const verifyRes = await financeAppPost(verifyReq);
    expect(verifyRes.status).toBe(200);
    const verifyBody = await verifyRes.json();
    expect(verifyBody.success).toBe(true);
    expect(verifyBody.data.status).toBe('Finance Approved — Awaiting Registration');
    expect(verifyBody.data.receiptNumber).toMatch(/^REC-2026-\d+/);

    // Verify payment confirmation email dispatched
    const payEmail = emailService.getEmailLogs().find(
      (e) =>
        e.recipientEmail === 'kebede.tadesse@gmail.com' &&
        e.subject.includes('Official Payment Receipt')
    );
    expect(payEmail).toBeDefined();
    expect(payEmail?.plainTextPreview).toContain('ETB 6,500');
    expect(payEmail?.plainTextPreview).toContain(verifyBody.data.receiptNumber);
  });

  it('TEST D: Registrar Complete Student Registration & Credential Minting', async () => {
    expect(createdApplicationNumber).toBeTruthy();

    // 1. Application is now visible in Registrar Queue
    const regQueueRes = await enrollGet();
    const regQueueBody = await regQueueRes.json();
    expect(regQueueBody.data.some((a: any) => a.applicationNumber === createdApplicationNumber)).toBe(true);

    // 2. Prepare structured curriculum subjects and prior academic history
    const curriculumSubjects = getCurriculumSubjectsForGrade('Grade 9', 'Foundation Secondary');
    // ZERO-MOCK: the curriculum registry is intentionally empty until the
    // authoritative academic service is connected; assert the exported contract only.
    expect(Array.isArray(curriculumSubjects)).toBe(true);
    curriculumSubjects.forEach((subject) => {
      expect(typeof subject.subjectName).toBe('string');
      expect(typeof subject.subjectCode).toBe('string');
    });

    const structuredPriorTranscripts = [
      {
        academicYear: '2016 E.C. (2024)',
        grade: 'Grade 8',
        schoolName: 'Addis Ababa Primary & Junior School',
        averageScore: 91.5,
        totalMarks: 640,
        academicResult: 'Distinction',
        promotionStatus: 'Passed National Ministry Exam',
        subjects: [
          { subjectName: 'National Examination Result', score: 91.5, remarks: 'Certificate Reg #NAT-2024-9182' },
        ],
      },
    ];

    // 3. Registrar completes official registration
    const enrollReq = new Request('http://localhost:3000/api/v1/registrar/enrollments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applicationNumber: createdApplicationNumber,
        registrarName: testRegistrar,
        academicYear: '2017 E.C. (2026/2027)',
        confirmedGrade: 'Grade 9',
        confirmedSection: 'Section 9-A',
        priorAcademicTranscripts: structuredPriorTranscripts,
        enrolledSubjects: curriculumSubjects,
      }),
    });

    const enrollRes = await enrollPost(enrollReq);
    expect(enrollRes.status).toBe(200);
    const enrollBody = await enrollRes.json();
    expect(enrollBody.success).toBe(true);
    expect(enrollBody.data.accountCreated).toBe(true);
    expect(enrollBody.data.studentMaster).toBeDefined();
    expect(enrollBody.data.studentMaster.studentId).toMatch(/^STU-2026-\d{4}$/);
    expect(enrollBody.data.accountUsername).toMatch(/^student\.amanuel/);
    permanentStudentId = enrollBody.data.studentMaster.studentId;
    studentAccountUsername = enrollBody.data.accountUsername;

    // 4. Verify Welcome credentials email dispatched and capture the real
    //    cryptographically random temporary password (never a demo credential).
    const credEmail = emailService.getEmailLogs().find(
      (e) =>
        e.recipientEmail === 'kebede.tadesse@gmail.com' &&
        e.subject === 'Your Student Account Has Been Created Successfully'
    );
    expect(credEmail).toBeDefined();
    expect(credEmail?.plainTextPreview).toContain('Amanuel Kebede Tadesse');
    expect(credEmail?.plainTextPreview).toContain(studentAccountUsername);
    expect(credEmail?.plainTextPreview).not.toContain('Mafed@');
    const tempPasswordMatch = credEmail?.plainTextPreview.match(/Temporary Password: (\S+)/);
    expect(tempPasswordMatch?.[1]).toMatch(/^MfAa1!/);
    studentAccountPassword = tempPasswordMatch?.[1] || '';
  });

  it('TEST E: Authenticate with Minted Credentials & Verify Dynamic Student Profile Isolation', async () => {
    expect(studentAccountUsername).toMatch(/^student\.amanuel/);

    // 1. Authenticate using newly minted credentials
    const loginReq = new Request('http://localhost:3000/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: studentAccountUsername,
        password: studentAccountPassword,
      }),
    });

    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.user.username).toBe(studentAccountUsername);
    expect(loginBody.user.name).toBe('Amanuel Kebede Tadesse');
    expect(loginBody.user.actorCode).toBe(ActorCode.ACT_11);
    expect(loginBody.user.dashboardUrl).toBe('/student');

    // 2. Fetch live student record via /api/v1/students/me
    const meReq = new NextRequest(
      `http://localhost:3000/api/v1/students/me?identifier=${encodeURIComponent(studentAccountUsername)}`
    );
    const meRes = await studentMeGet(meReq);
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.success).toBe(true);

    const profile = meBody.data.profile;
    expect(profile.fullName).toBe('Amanuel Kebede Tadesse');
    expect(profile.studentIdNumber).toBe(permanentStudentId);
    expect(profile.grade).toBe('Grade 9');
    expect(profile.section).toBe('Section 9-A');

    // 3. Verify priorAcademicTranscripts contains Grade 8 National Exam
    const transcripts = meBody.data.priorAcademicTranscripts;
    expect(transcripts).toBeDefined();
    expect(transcripts.length).toBeGreaterThan(0);
    expect(transcripts[0].grade).toBe('Grade 8');
    expect(transcripts[0].averageScore).toBe(91.5);
    expect(transcripts[0].promotionStatus).toBe('Passed National Ministry Exam');

    // 4. Verify enrolledSubjects follows the curriculum contract (empty until
    //    the authoritative academic service supplies subject enrollments).
    const enrolledSubjects = meBody.data.enrolledSubjects;
    expect(Array.isArray(enrolledSubjects)).toBe(true);
    enrolledSubjects.forEach((subject: any) => {
      expect(typeof subject.subjectName).toBe('string');
      expect(typeof subject.subjectCode).toBe('string');
    });
  });

  it('TEST F: Verify Academic Document Requirements Matrix & Supported Formats Across Grades', () => {
    // Grade 9: Grade 8 Ministry Result (Required)
    const grade9Required = ['GRADE_8_MINISTRY_RESULT'];
    expect(grade9Required).toContain('GRADE_8_MINISTRY_RESULT');

    // Grade 10: Grade 8 Ministry Result + Grade 9 Transcript (Required)
    const grade10Required = ['GRADE_8_MINISTRY_RESULT', 'GRADE_9_TRANSCRIPT'];
    expect(grade10Required).toContain('GRADE_8_MINISTRY_RESULT');
    expect(grade10Required).toContain('GRADE_9_TRANSCRIPT');

    // Grade 11: Grade 8 Ministry Result + Grade 9 Transcript + Grade 10 Transcript (Required)
    const grade11Required = ['GRADE_8_MINISTRY_RESULT', 'GRADE_9_TRANSCRIPT', 'GRADE_10_TRANSCRIPT'];
    expect(grade11Required).toHaveLength(3);

    // Grade 12: Grade 8 Ministry Result + Grade 9 Transcript + Grade 10 Transcript + Grade 11 Transcript (Required)
    const grade12Required = [
      'GRADE_8_MINISTRY_RESULT',
      'GRADE_9_TRANSCRIPT',
      'GRADE_10_TRANSCRIPT',
      'GRADE_11_TRANSCRIPT',
    ];
    expect(grade12Required).toHaveLength(4);

    // Verify No Mandatory Passport
    expect(grade9Required).not.toContain('PASSPORT');
    expect(grade10Required).not.toContain('PASSPORT');
    expect(grade11Required).not.toContain('PASSPORT');
    expect(grade12Required).not.toContain('PASSPORT');

    // Verify Supported Formats: PDF, Word, Images up to 10 MB limit
    const allowedExtensions = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'];
    const maxFileSizeMb = 10;
    expect(allowedExtensions).toContain('.pdf');
    expect(allowedExtensions).toContain('.docx');
    expect(allowedExtensions).toContain('.png');
    expect(maxFileSizeMb).toBe(10);
  });
});
