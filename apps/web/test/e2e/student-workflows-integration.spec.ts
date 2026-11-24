import { describe, it, expect, beforeEach } from 'vitest';
import { workflowEngine } from '../../src/lib/server/workflow-engine';
import { ActorCode } from '@mafed/shared';

describe('MAFED School Management System — Three Student Workflows & Actor Integration', () => {
  const testAdmissionsOfficer = 'Test Admissions Officer (ACT-05)';
  const testFinanceOfficer = 'Test Finance Officer (ACT-07)';
  const testRegistrar = 'Test Registrar (ACT-04)';

  beforeEach(() => {
    workflowEngine.resetState();
  });

  // ==========================================================================
  // STUDENT TYPE 1: BRAND-NEW STUDENT (FIRST-TIME APPLICANT)
  // ==========================================================================
  describe('Student Type 1: Brand-New Student (First-Time Applicant)', () => {
    it('executes complete 4-step workflow: Public Submit -> Admission Approve -> Finance Verify -> Registrar Enroll & Mint Credentials', () => {
      // Step 1: Public Applicant visits website and submits application
      const newApp = workflowEngine.submitApplication({
        pathway: 'NEW',
        studentFullName: 'Dagmawi Girma Tadesse',
        gender: 'MALE',
        dateOfBirth: '2010-03-15',
        birthCertificateNumber: 'BC-AA-2010-8841',
        residentialAddress: 'Bole Bulbula, Woreda 12, Addis Ababa',
        guardianFullName: 'Girma Tadesse Haile',
        guardianRelationship: 'Father',
        guardianPhone: '+251911334455',
        guardianEmail: 'girma.tadesse@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 9',
        streamPreference: 'Foundation Secondary',
        documents: [
          {
            id: 'doc-dag-01',
            name: 'Ministry Grade 8 Certificate',
            documentType: 'CERTIFICATE',
            fileUrl: '/uploads/dag_gr8.pdf',
            uploadedAt: new Date().toISOString(),
            verified: true,
          },
        ],
      });

      // Verify Step 1 Output
      expect(newApp.applicationNumber).toMatch(/^ADM-2026-\d{6}$/);
      expect(newApp.status).toBe('Submitted');
      expect(newApp.pathway).toBe('NEW');
      expect(newApp.paymentRequiredEtb).toBe(5750); // 1,250 admission + 4,500 1st month

      // Verify notification sent to Admission Officer
      const admissionNotifs = workflowEngine.getNotifications(ActorCode.ACT_05);
      expect(admissionNotifs.some((n) => n.message.includes('Dagmawi Girma Tadesse'))).toBe(true);

      // Step 2: Admission Officer reviews dossier, verifies documents, clicks "Send to Finance"
      const approvedByAdmission = workflowEngine.admissionApproveAndSendToFinance(
        newApp.applicationNumber,
        testAdmissionsOfficer,
        'Academic prerequisites and Grade 8 certificate verified authentic.'
      );

      // Verify Step 2 Output
      expect(approvedByAdmission.status).toBe('Approved by Admission — Awaiting Finance');
      expect(approvedByAdmission.admissionReviewedBy).toContain(testAdmissionsOfficer);

      // Verify notification sent to Finance Officer
      const financeNotifs = workflowEngine.getNotifications(ActorCode.ACT_07);
      expect(financeNotifs.some((n) => n.message.includes('Dagmawi Girma Tadesse'))).toBe(true);

      // Step 3: Finance Officer records and verifies payment via CBE Birr
      const financeApproved = workflowEngine.financeVerifyPaymentAndSendToRegistrar(
        newApp.applicationNumber,
        {
          officerName: testFinanceOfficer,
          paymentMethod: 'CBE_BIRR',
          paymentReference: 'TXN-CBE-994411',
          amountPaidEtb: 5750,
          financeNotes: 'Verified electronic bank confirmation.',
        }
      );

      // Verify Step 3 Output
      expect(financeApproved.status).toBe('Finance Approved — Awaiting Registration');
      expect(financeApproved.receiptNumber).toMatch(/^REC-2026-\d{5}$/);
      expect(financeApproved.paymentMethod).toBe('CBE_BIRR');
      expect(financeApproved.paymentVerifiedBy).toContain(testFinanceOfficer);

      // Verify notification sent to Registrar
      const registrarNotifs = workflowEngine.getNotifications(ActorCode.ACT_04);
      expect(registrarNotifs.some((n) => n.message.includes('Dagmawi Girma Tadesse'))).toBe(true);

      // Step 4: Registrar confirms grade, section, assigns Student ID, and mints credentials
      const enrollmentResult = workflowEngine.registrarConfirmEnrollment(newApp.applicationNumber, {
        registrarName: testRegistrar,
        academicYear: '2017 E.C. (2026/2027)',
        confirmedGrade: 'Grade 9',
        confirmedSection: 'Section 9-B',
      });

      // Verify Step 4 Output
      expect(enrollmentResult.application.status).toBe('Registered / Enrolled');
      expect(enrollmentResult.studentMaster.studentId).toMatch(/^STU-2026-\d{4}$/);
      expect(enrollmentResult.studentMaster.fullName).toBe('Dagmawi Girma Tadesse');
      expect(enrollmentResult.studentMaster.currentGrade).toBe('Grade 9');
      expect(enrollmentResult.studentMaster.currentSection).toBe('Section 9-B');
      expect(enrollmentResult.accountUsername).toBe('student.dagmawi');
      // ZERO-MOCK: credentials are random, policy-compliant, and never name-derived.
      expect(enrollmentResult.temporaryPassword).toMatch(/^MfAa1!/);
      expect(enrollmentResult.temporaryPassword.length).toBeGreaterThanOrEqual(20);
      expect(enrollmentResult.temporaryPassword.toLowerCase()).not.toContain('dagmawi');

      // Step 5: Dynamic Authentication Integration — Scholar can immediately log in!
      const authAttempt = workflowEngine.authenticate(
        enrollmentResult.accountUsername,
        enrollmentResult.temporaryPassword
      );
      expect(authAttempt.success).toBe(true);
      expect(authAttempt.user?.name).toBe('Dagmawi Girma Tadesse');
      expect(authAttempt.user?.actorCode).toBe(ActorCode.ACT_11);
      expect(authAttempt.user?.dashboardUrl).toBe('/student');

      // Also authenticate using newly assigned Student ID
      const authByIdAttempt = workflowEngine.authenticate(
        enrollmentResult.studentMaster.studentId,
        enrollmentResult.temporaryPassword
      );
      expect(authByIdAttempt.success).toBe(true);
      expect(authByIdAttempt.user?.name).toBe('Dagmawi Girma Tadesse');
    });

    it('enforces correction workflow when Admission Officer requests corrections', () => {
      const app = workflowEngine.submitApplication({
        pathway: 'NEW',
        studentFullName: 'Tigist Solomon Worku',
        gender: 'FEMALE',
        dateOfBirth: '2010-07-20',
        birthCertificateNumber: 'BC-AA-2010-4412',
        residentialAddress: 'Yeka Sub-City, Addis Ababa',
        guardianFullName: 'Solomon Worku',
        guardianRelationship: 'Father',
        guardianPhone: '+251911887766',
        guardianEmail: 'solomon.worku@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 9',
        streamPreference: 'Foundation Secondary',
        documents: [],
      });

      // Admission officer requests correction
      const correctedApp = workflowEngine.admissionRequestCorrection(
        app.applicationNumber,
        testAdmissionsOfficer,
        'Birth certificate image is blurry. Please upload legible scanned copy.'
      );

      expect(correctedApp.status).toBe('Correction Requested');
      expect(correctedApp.correctionRequestedNotes).toContain('blurry');

      // Applicant resubmits corrections
      const resubmitted = workflowEngine.updateApplicantCorrections(app.applicationNumber, {
        residentialAddress: 'Yeka Sub-City, Woreda 04, House 501',
      });

      expect(resubmitted.status).toBe('Submitted');
    });
  });

  // ==========================================================================
  // STUDENT TYPE 2: RETURNING / PREVIOUS MAFED STUDENT
  // ==========================================================================
  describe('Student Type 2: Returning / Previous MAFED Student', () => {
    it('executes re-enrollment preserving existing Student ID, historical records, and credentials', () => {
      // Step 0: Create the historical student through the REAL workflow. No demo seed records.
      const seedApp = workflowEngine.submitApplication({
        pathway: 'NEW',
        studentFullName: 'Kaleb Petros Yohannes',
        gender: 'MALE',
        dateOfBirth: '2009-04-11',
        birthCertificateNumber: 'BC-AA-2009-2210',
        residentialAddress: 'Yeka Sub-City, Addis Ababa',
        guardianFullName: 'Petros Yohannes',
        guardianRelationship: 'Father',
        guardianPhone: '+251911000111',
        guardianEmail: 'petros.yohannes@gmail.com',
        academicYear: '2016 E.C. (2025/2026)',
        targetGrade: 'Grade 10',
        streamPreference: 'Foundation Secondary',
        documents: [],
      });
      workflowEngine.admissionApproveAndSendToFinance(
        seedApp.applicationNumber,
        testAdmissionsOfficer,
        'Verified.'
      );
      workflowEngine.financeVerifyPaymentAndSendToRegistrar(seedApp.applicationNumber, {
        officerName: testFinanceOfficer,
        paymentMethod: 'CBE_BIRR',
        paymentReference: 'TXN-SEED-1001',
        amountPaidEtb: 5750,
        financeNotes: 'Verified.',
      });
      const seedEnrollment = workflowEngine.registrarConfirmEnrollment(seedApp.applicationNumber, {
        registrarName: testRegistrar,
        academicYear: '2016 E.C. (2025/2026)',
        confirmedGrade: 'Grade 10',
        confirmedSection: 'Section 10-A',
      });

      // Step 1: Identify the previous student by Student ID
      const searchResults = workflowEngine.searchPreviousStudents(seedEnrollment.studentMaster.studentId);
      expect(searchResults.length).toBeGreaterThan(0);

      const previousStudent = searchResults[0]!;
      expect(previousStudent.studentId).toBe(seedEnrollment.studentMaster.studentId);
      expect(previousStudent.fullName).toBe('Kaleb Petros Yohannes');
      expect(previousStudent.currentGrade).toBe('Grade 10');
      expect(previousStudent.account.username).toBe(seedEnrollment.accountUsername);
      expect(previousStudent.enrollmentHistory.length).toBe(1);
      expect(previousStudent.paymentHistory.length).toBe(1);

      // Step 2: Initiate current academic year roll-forward (Grade 10 -> Grade 11)
      const returningCase = workflowEngine.initiateReturningStudentRollForward(
        previousStudent.studentId,
        '2017 E.C. (2026/2027)',
        'Grade 11',
        testRegistrar
      );

      expect(returningCase.status).toBe('Awaiting Payment');
      expect(returningCase.oneMonthTuitionFeeEtb).toBe(4500); // 1-month tuition
      expect(returningCase.studentId).toBe(previousStudent.studentId);

      // Step 3: Finance Officer records and verifies 1-month tuition payment
      const paymentResult = workflowEngine.financePayReturningStudent(returningCase.caseId, {
        officerName: testFinanceOfficer,
        paymentMethod: 'TELEBIRR',
        paymentReference: 'TXN-TB-998822',
        amountPaidEtb: 4500,
      });

      expect(paymentResult.returningCase.status).toBe('Awaiting Registrar Confirmation');
      expect(paymentResult.receiptNumber).toMatch(/^REC-2026-\d{5}$/);

      const updatedStudentAfterPay = workflowEngine.getStudentById(previousStudent.studentId)!;
      expect(updatedStudentAfterPay.paymentHistory.length).toBe(2);
      expect(updatedStudentAfterPay.paymentHistory[0].receiptNumber).toBe(paymentResult.receiptNumber);

      // Step 4: Registrar confirms current academic year, grade, and section
      const confirmResult = workflowEngine.registrarConfirmReturningStudentEnrollment(
        returningCase.caseId,
        {
          registrarName: testRegistrar,
          confirmedSection: 'Section 11-A',
        }
      );

      expect(confirmResult.returningCase.status).toBe(
        'Returning Student — Enrolled for Current Academic Year'
      );
      expect(confirmResult.student.currentGrade).toBe('Grade 11');
      expect(confirmResult.student.currentSection).toBe('Section 11-A');
      expect(confirmResult.student.currentAcademicYear).toBe('2017 E.C. (2026/2027)');

      // STRICT RULES COMPLIANCE VERIFICATION:
      expect(confirmResult.student.studentId).toBe(previousStudent.studentId);
      expect(confirmResult.student.account.username).toBe(seedEnrollment.accountUsername);
      expect(confirmResult.student.enrollmentHistory.length).toBe(2);
      expect(confirmResult.student.enrollmentHistory[0].grade).toBe('Grade 11');
      expect(confirmResult.student.enrollmentHistory[0].status).toBe('Active');
      expect(confirmResult.student.enrollmentHistory[1].status).toBe('Completed');

      // Existing credentials remain valid after re-enrollment
      const authResult = workflowEngine.authenticate(
        seedEnrollment.accountUsername,
        seedEnrollment.temporaryPassword
      );
      expect(authResult.success).toBe(true);
      expect(authResult.user?.name).toBe('Kaleb Petros Yohannes');
    });
  });

  // ==========================================================================
  // STUDENT TYPE 3: TRANSFER STUDENT FROM ANOTHER SCHOOL
  // ==========================================================================
  describe('Student Type 3: Transfer Student from Another School', () => {
    it('executes transfer workflow with previous school records, admission verification, finance, and registrar matriculation', () => {
      // Step 1: Public Transfer Applicant submits for Grade 11
      const transferApp = workflowEngine.submitApplication({
        pathway: 'TRANSFER',
        studentFullName: 'Nahom Berhanu Wolde',
        gender: 'MALE',
        dateOfBirth: '2008-09-14',
        birthCertificateNumber: 'BC-AA-2008-7711',
        residentialAddress: 'Kirkos Sub-City, Woreda 02, Addis Ababa',
        guardianFullName: 'Berhanu Wolde Kassa',
        guardianRelationship: 'Father',
        guardianPhone: '+251911667788',
        guardianEmail: 'berhanu.wolde@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 11',
        streamPreference: 'Natural Science STEM',
        previousSchoolName: 'Cathedral Higher Secondary School',
        previousSchoolRegion: 'Addis Ababa',
        lastGradeCompleted: 'Grade 10',
        previousGradeAverage: '91.2%',
        transferReason: 'Relocation of family residence to Bole campus vicinity',
        documents: [
          {
            id: 'doc-trans-01',
            name: 'Cathedral School Official Clearance Letter',
            documentType: 'TRANSFER_CLEARANCE',
            fileUrl: '/uploads/cathedral_clearance.pdf',
            uploadedAt: new Date().toISOString(),
            verified: true,
          },
          {
            id: 'doc-trans-02',
            name: 'Certified Grade 9 and 10 Transcripts',
            documentType: 'TRANSCRIPT',
            fileUrl: '/uploads/cathedral_transcripts.pdf',
            uploadedAt: new Date().toISOString(),
            verified: true,
          },
        ],
      });

      expect(transferApp.pathway).toBe('TRANSFER');
      expect(transferApp.status).toBe('Submitted');
      expect(transferApp.previousSchoolName).toBe('Cathedral Higher Secondary School');
      expect(transferApp.lastGradeCompleted).toBe('Grade 10');
      expect(transferApp.paymentRequiredEtb).toBe(6250); // 1,750 transfer evaluation fee + 4,500 1st mo

      // Step 2: Admission Officer reviews transfer credentials and eligibility
      const admissionApproved = workflowEngine.admissionApproveAndSendToFinance(
        transferApp.applicationNumber,
        testAdmissionsOfficer,
        'Cathedral clearance letter, transcripts, and Grade 10 national exam scores validated.'
      );

      expect(admissionApproved.status).toBe('Approved by Admission — Awaiting Finance');

      // Step 3: Finance Officer reconciles transfer fee & 1st month tuition
      const financeApproved = workflowEngine.financeVerifyPaymentAndSendToRegistrar(
        transferApp.applicationNumber,
        {
          officerName: testFinanceOfficer,
          paymentMethod: 'BANK_TRANSFER',
          paymentReference: 'SLIP-CBE-771234',
          amountPaidEtb: 6250,
          financeNotes: 'Transfer fee and 1st month tuition reconciled against bank deposit voucher.',
        }
      );

      expect(financeApproved.status).toBe('Finance Approved — Awaiting Registration');
      expect(financeApproved.receiptNumber).toBeDefined();

      // Step 4: Registrar confirms transfer matriculation, assigns new MAFED Student ID, and mints account
      const registrarResult = workflowEngine.registrarConfirmEnrollment(
        transferApp.applicationNumber,
        {
          registrarName: testRegistrar,
          academicYear: '2017 E.C. (2026/2027)',
          confirmedGrade: 'Grade 11',
          confirmedSection: 'Section 11-B',
        }
      );

      expect(registrarResult.application.status).toBe('Transfer Student — Registered / Enrolled');
      expect(registrarResult.studentMaster.studentId).toMatch(/^STU-2026-\d{4}$/);
      expect(registrarResult.studentMaster.fullName).toBe('Nahom Berhanu Wolde');
      expect(registrarResult.studentMaster.pathway).toBe('TRANSFER');
      expect(registrarResult.studentMaster.currentGrade).toBe('Grade 11');
      expect(registrarResult.studentMaster.currentSection).toBe('Section 11-B');
      expect(registrarResult.accountUsername).toBe('student.nahom');

      // Step 5: Transfer scholar can immediately log in
      const transferAuth = workflowEngine.authenticate(
        registrarResult.accountUsername,
        registrarResult.temporaryPassword
      );
      expect(transferAuth.success).toBe(true);
      expect(transferAuth.user?.name).toBe('Nahom Berhanu Wolde');
    });
  });

  // ==========================================================================
  // WORKFLOW BOUNDARIES & AUTHORIZATION ENFORCEMENT
  // ==========================================================================
  describe('Multi-Actor Workflow Boundaries & Governance Rules', () => {
    it('prevents Finance approval before Admission approval (Rule IC-05 / WF-01)', () => {
      const rawApp = workflowEngine.submitApplication({
        pathway: 'NEW',
        studentFullName: 'Boundary Test Student',
        gender: 'MALE',
        dateOfBirth: '2010-01-01',
        birthCertificateNumber: 'BC-TEST',
        residentialAddress: 'Addis Ababa',
        guardianFullName: 'Test Parent',
        guardianRelationship: 'Parent',
        guardianPhone: '+251911000000',
        academicYear: '2017 E.C.',
        targetGrade: 'Grade 9',
        streamPreference: 'Foundation',
        documents: [],
      });

      // Attempt to jump directly to finance approval without admission review
      expect(() =>
        workflowEngine.financeVerifyPaymentAndSendToRegistrar(rawApp.applicationNumber, {
          officerName: testFinanceOfficer,
          paymentMethod: 'CBE_BIRR',
          paymentReference: 'TXN-INVALID',
          amountPaidEtb: 5750,
        })
      ).toThrow(/Cannot verify finance for application in status 'Submitted'/);
    });

    it('prevents Registrar enrollment before Finance payment clearance (Rule IC-08 / WF-02)', () => {
      const rawApp = workflowEngine.submitApplication({
        pathway: 'NEW',
        studentFullName: 'Unpaid Candidate',
        gender: 'FEMALE',
        dateOfBirth: '2010-02-02',
        birthCertificateNumber: 'BC-UNPAID',
        residentialAddress: 'Addis Ababa',
        guardianFullName: 'Unpaid Parent',
        guardianRelationship: 'Mother',
        guardianPhone: '+251911111111',
        academicYear: '2017 E.C.',
        targetGrade: 'Grade 9',
        streamPreference: 'Foundation',
        documents: [],
      });

      // Approve admission only
      workflowEngine.admissionApproveAndSendToFinance(
        rawApp.applicationNumber,
        testAdmissionsOfficer
      );

      // Attempt to register student without finance clearance
      expect(() =>
        workflowEngine.registrarConfirmEnrollment(rawApp.applicationNumber, {
          registrarName: testRegistrar,
          academicYear: '2017 E.C.',
          confirmedGrade: 'Grade 9',
          confirmedSection: 'Section 9-A',
        })
      ).toThrow(/Cannot register student in status 'Approved by Admission — Awaiting Finance'/);
    });

    it('records complete audit trail for each actor transition', () => {
      // 1. Submit
      const app = workflowEngine.submitApplication({
        pathway: 'NEW',
        studentFullName: 'Audit Trail Candidate',
        gender: 'MALE',
        dateOfBirth: '2010-01-01',
        birthCertificateNumber: 'BC-AUD-01',
        residentialAddress: 'Addis Ababa',
        guardianFullName: 'Audit Guardian',
        guardianRelationship: 'Father',
        guardianPhone: '+251911999999',
        academicYear: '2017 E.C.',
        targetGrade: 'Grade 9',
        streamPreference: 'Foundation',
        documents: [],
      });

      // 2. Admission Approve
      workflowEngine.admissionApproveAndSendToFinance(app.applicationNumber, testAdmissionsOfficer);

      // 3. Finance Verify
      workflowEngine.financeVerifyPaymentAndSendToRegistrar(app.applicationNumber, {
        officerName: testFinanceOfficer,
        paymentMethod: 'CBE_BIRR',
        paymentReference: 'TXN-AUD-001',
        amountPaidEtb: 5750,
      });

      // 4. Registrar Enroll
      workflowEngine.registrarConfirmEnrollment(app.applicationNumber, {
        registrarName: testRegistrar,
        academicYear: '2017 E.C.',
        confirmedGrade: 'Grade 9',
        confirmedSection: 'Section 9-A',
      });

      const auditLogs = (workflowEngine as any).state.auditLogs;
      expect(Array.isArray(auditLogs)).toBe(true);
      expect(auditLogs.length).toBeGreaterThanOrEqual(4);

      const actions = auditLogs.map((l: any) => l.action);
      expect(actions).toContain('SUBMIT_ADMISSION_APPLICATION');
      expect(actions).toContain('ADMISSION_APPROVE_SEND_FINANCE');
      expect(actions).toContain('FINANCE_VERIFY_PAYMENT_AND_FORWARD');
      expect(actions).toContain('REGISTRAR_CONFIRM_ENROLLMENT');
    });

    it('Workflow Type 4: executes Direct Registration by the Registrar with immediate account minting and activation link', () => {
      const directResult = workflowEngine.registrarDirectRegisterStudent({
        category: 'BRAND_NEW',
        studentFullName: 'Kalkidan Melaku Haile',
        gender: 'FEMALE',
        dateOfBirth: '2010-06-20',
        guardianFullName: 'Melaku Haile Gebre',
        guardianPhone: '+251911448822',
        guardianEmail: 'melaku.haile@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 9',
        targetSection: 'Section 9-A',
        paymentOption: 'PAID',
        registrarName: testRegistrar,
      });

      expect(directResult.studentMaster.studentId).toMatch(/^STU-2026-\d{4}$/);
      expect(directResult.accountUsername).toBe('student.kalkidan');
      expect(directResult.activationToken).toBeDefined();
      expect(directResult.activationUrl).toContain('/activate?token=');

      // Verify the student can activate their account and set their own private password
      const activationRes = workflowEngine.activateStudentAccount(
        directResult.activationToken,
        'SecurePassword2026#Key'
      );

      expect(activationRes.success).toBe(true);
      expect(activationRes.username).toBe('student.kalkidan');

      // Verify student can now log in with the new private password
      const authResult = workflowEngine.authenticate('student.kalkidan', 'SecurePassword2026#Key');
      expect(authResult.success).toBe(true);
      expect(authResult.user?.name).toBe('Kalkidan Melaku Haile');
      expect(authResult.user?.actorCode).toBe(ActorCode.ACT_11);
    });

    it('Workflow Type 3: stores multi-year prior academic records under one student ID', () => {
      // 1. Submit transfer app
      const transferApp = workflowEngine.submitApplication({
        pathway: 'TRANSFER',
        studentFullName: 'Marta Getachew Assefa',
        gender: 'FEMALE',
        dateOfBirth: '2008-04-10',
        birthCertificateNumber: 'BC-MAR-01',
        residentialAddress: 'Addis Ababa',
        guardianFullName: 'Getachew Assefa',
        guardianRelationship: 'Father',
        guardianPhone: '+251911776655',
        guardianEmail: 'getachew.assefa@gmail.com',
        academicYear: '2017 E.C. (2026/2027)',
        targetGrade: 'Grade 11',
        streamPreference: 'Natural Science STEM',
        previousSchoolName: 'Cathedral Secondary School',
        lastGradeCompleted: 'Grade 10',
        previousGradeAverage: '93.5%',
        documents: [],
      });

      // 2. Admission and Finance clearances
      workflowEngine.admissionApproveAndSendToFinance(transferApp.applicationNumber, testAdmissionsOfficer);
      workflowEngine.financeVerifyPaymentAndSendToRegistrar(transferApp.applicationNumber, {
        officerName: testFinanceOfficer,
        paymentMethod: 'CBE_BIRR',
        paymentReference: 'TXN-MAR-001',
        amountPaidEtb: 6250,
      });

      // 3. Registrar registers with multiple prior academic years (Grade 9 and Grade 10)
      const enrollResult = workflowEngine.registrarConfirmEnrollment(transferApp.applicationNumber, {
        registrarName: testRegistrar,
        academicYear: '2017 E.C. (2026/2027)',
        confirmedGrade: 'Grade 11',
        confirmedSection: 'Section 11-A',
        priorAcademicTranscripts: [
          {
            academicYear: '2016 E.C. (2025/2026)',
            grade: 'Grade 10',
            schoolName: 'Cathedral Secondary School',
            averageScore: 93.5,
            subjects: [
              { subjectName: 'Mathematics', score: 95 },
              { subjectName: 'Physics', score: 94 },
              { subjectName: 'Chemistry', score: 92 },
            ],
          },
          {
            academicYear: '2015 E.C. (2024/2025)',
            grade: 'Grade 9',
            schoolName: 'Cathedral Secondary School',
            averageScore: 91.2,
            subjects: [
              { subjectName: 'Mathematics', score: 92 },
              { subjectName: 'General Science', score: 90 },
            ],
          },
        ],
      });

      expect(enrollResult.studentMaster.priorAcademicTranscripts).toHaveLength(2);
      expect(enrollResult.studentMaster.priorAcademicTranscripts?.[0]?.grade).toBe('Grade 10');
      expect(enrollResult.studentMaster.priorAcademicTranscripts?.[1]?.grade).toBe('Grade 9');
      expect(enrollResult.studentMaster.studentId).toMatch(/^STU-2026-\d{4}$/);
    });
  });
});
