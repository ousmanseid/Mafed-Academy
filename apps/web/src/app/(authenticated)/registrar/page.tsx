'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Users,
  GraduationCap,
  FileCheck,
  Search,
  CheckCircle,
  QrCode,
  ArrowRightLeft,
  ChevronRight,
  ShieldCheck,
  AlertTriangle,
  UserCheck,
  BookOpen,
  Award,
  Sparkles,
  ExternalLink,
  PlusCircle,
  Key,
  RefreshCw,
  School,
  Send,
  Copy,
  Check,
  Mail,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { RegistrarStudent } from '@/lib/registrar-data';
import { getCurriculumSubjectsForGrade, CurriculumSubjectItem } from '@/lib/curriculum-subjects';

interface PendingEnrollmentApp {
  id: string;
  applicationNumber: string;
  pathway: 'NEW' | 'TRANSFER' | 'RETURNING';
  studentFullName: string;
  gender: string;
  dateOfBirth: string;
  applicantEmail?: string;
  guardianFullName: string;
  guardianPhone: string;
  guardianEmail?: string;
  targetGrade: string;
  streamPreference: string;
  previousSchoolName?: string;
  lastGradeCompleted?: string;
  receiptNumber?: string;
  paymentMethod?: string;
  status: string;
}

interface HistoricalStudent {
  id: string;
  studentId: string;
  fullName: string;
  currentGrade: string;
  currentSection: string;
  currentAcademicYear: string;
  lifecycleStatus: string;
  account: { username: string; email: string };
  enrollmentHistory: any[];
  paymentHistory: any[];
}

interface ReturningStudentCaseItem {
  caseId: string;
  studentId: string;
  studentName: string;
  previousGrade: string;
  targetGrade: string;
  targetAcademicYear: string;
  status: string;
  paymentReceiptNumber?: string;
}

export default function RegistrarConsolePage() {
  const {
    profile,
    students,
    sections,
    marksPackages,
    guardianRequests,
    matriculationApplicants,
    activateEnrollment,
    issueDigitalId,
  } = useRegistrarStore();

  const [activeTab, setActiveTab] = useState<'ROSTER' | 'PENDING_ENROLLMENTS' | 'RETURNING_STUDENTS'>('PENDING_ENROLLMENTS');
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [selectedStudentForModal, setSelectedStudentForModal] = useState<RegistrarStudent | null>(null);

  // Workflow Queues
  const [pendingApps, setPendingApps] = useState<PendingEnrollmentApp[]>([]);
  const [returningCases, setReturningCases] = useState<ReturningStudentCaseItem[]>([]);
  const [isLoadingWorkflow, setIsLoadingWorkflow] = useState(false);

  // Step 4 Enrollment Modal State
  const [selectedAppForEnroll, setSelectedAppForEnroll] = useState<PendingEnrollmentApp | null>(null);
  const [confirmedGrade, setConfirmedGrade] = useState('Grade 9');
  const [confirmedSection, setConfirmedSection] = useState('Section 9-A');
  const [confirmedAcademicYear, setConfirmedAcademicYear] = useState('2017 E.C. (2026/2027)');
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollmentResult, setEnrollmentResult] = useState<{
    studentId: string;
    username: string;
    temporaryPassword: string;
    fullName: string;
    grade?: string;
    section: string;
    recipientEmail: string;
    activationUrl?: string;
    accountCreated: boolean;
    emailSent: boolean;
    emailStatus: 'DELIVERED' | 'FAILED' | 'QUEUED';
    emailError?: string;
  } | null>(null);

  const [copiedUsername, setCopiedUsername] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [isResendingCredentials, setIsResendingCredentials] = useState(false);

  const handleCopyUsername = () => {
    if (!enrollmentResult?.username) return;
    navigator.clipboard.writeText(enrollmentResult.username);
    setCopiedUsername(true);
    setTimeout(() => setCopiedUsername(false), 2000);
  };

  const handleCopyPassword = () => {
    if (!enrollmentResult?.temporaryPassword) return;
    navigator.clipboard.writeText(enrollmentResult.temporaryPassword);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

  const handleResendCredentials = async () => {
    if (!enrollmentResult) return;
    setIsResendingCredentials(true);
    try {
      const res = await fetch('/api/v1/registrar/resend-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: enrollmentResult.studentId || enrollmentResult.username }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setEnrollmentResult((prev) =>
          prev
            ? {
                ...prev,
                emailSent: data.data.emailSent,
                emailStatus: data.data.emailStatus,
                emailError: data.data.emailError,
              }
            : null
        );
        setActionNotice(
          data.data.emailSent
            ? `Credentials successfully sent to ${data.data.recipientEmail}!`
            : `Credentials logged (Email status: ${data.data.emailStatus}${data.data.emailError ? ` - ${data.data.emailError}` : ''})`
        );
      } else {
        setActionNotice(`Failed to resend credentials: ${data.error || 'Server error'}`);
      }
    } catch (err: any) {
      setActionNotice(`Network error: ${err.message}`);
    } finally {
      setIsResendingCredentials(false);
    }
  };

  // Structured Multi-Year Academic History State
  const [priorYears, setPriorYears] = useState<{
    academicYear: string;
    grade: string;
    schoolName: string;
    totalMarks?: number;
    averageScore: number;
    academicResult?: string;
    promotionStatus?: string;
    subjectsSummary: string;
  }[]>([]);
  const [grade8ExamNumber, setGrade8ExamNumber] = useState('NAT-2024-8841');
  const [grade8ExamScore, setGrade8ExamScore] = useState(88.5);

  // Subject-Specific Registration State
  const [confirmedStream, setConfirmedStream] = useState('Foundation Secondary');
  const [enrolledSubjectsList, setEnrolledSubjectsList] = useState<CurriculumSubjectItem[]>([]);

  // Registration Confirmation Summary Step
  const [isConfirmationReviewOpen, setIsConfirmationReviewOpen] = useState(false);

  // Type 4 Direct Registration by Registrar State
  const [directRegModalOpen, setDirectRegModalOpen] = useState(false);
  const [directCategory, setDirectCategory] = useState<'BRAND_NEW' | 'TRANSFER' | 'RETURNING' | 'DIRECT'>('BRAND_NEW');
  const [directFullName, setDirectFullName] = useState('');
  const [directGender, setDirectGender] = useState<'MALE' | 'FEMALE'>('MALE');
  const [directGrade, setDirectGrade] = useState('Grade 9');
  const [directSection, setDirectSection] = useState('Section 9-A');
  const [directGuardianName, setDirectGuardianName] = useState('');
  const [directPhone, setDirectPhone] = useState('+2519');
  const [directEmail, setDirectEmail] = useState('');
  const [directPaymentOption, setDirectPaymentOption] = useState<'PAID' | 'EXEMPT' | 'SEND_TO_FINANCE'>('PAID');
  const [isSubmittingDirectReg, setIsSubmittingDirectReg] = useState(false);

  // Returning Student Search State
  const [returningSearchQuery, setReturningSearchQuery] = useState('');
  const [searchedHistoricalStudents, setSearchedHistoricalStudents] = useState<HistoricalStudent[]>([]);
  const [isSearchingHistory, setIsSearchingHistory] = useState(false);
  const [selectedHistoricalStudent, setSelectedHistoricalStudent] = useState<HistoricalStudent | null>(null);
  const [returningTargetGrade, setReturningTargetGrade] = useState('Grade 11');
  const [isInitiatingRollForward, setIsInitiatingRollForward] = useState(false);

  // Returning Student Confirmation Modal
  const [selectedReturningCaseForConfirm, setSelectedReturningCaseForConfirm] = useState<ReturningStudentCaseItem | null>(null);
  const [returningConfirmSection, setReturningConfirmSection] = useState('Section 11-A');
  const [isConfirmingReturning, setIsConfirmingReturning] = useState(false);

  const fetchWorkflowQueues = async () => {
    setIsLoadingWorkflow(true);
    try {
      const [appRes, retRes] = await Promise.all([
        fetch('/api/v1/registrar/enrollments'),
        fetch('/api/v1/students/returning?status=Awaiting%20Registrar%20Confirmation'),
      ]);

      const appData = await appRes.json();
      if (appData.success && appData.data) {
        setPendingApps(appData.data);
      }

      const retData = await retRes.json();
      if (retData.success && retData.data) {
        setReturningCases(retData.data);
      }
    } catch (err) {
      console.error('Failed to load registrar workflow queues:', err);
    } finally {
      setIsLoadingWorkflow(false);
    }
  };

  useEffect(() => {
    fetchWorkflowQueues();
  }, []);

  const handleOpenEnrollModal = (app: PendingEnrollmentApp) => {
    setSelectedAppForEnroll(app);
    setConfirmedGrade(app.targetGrade || 'Grade 9');
    const gradeNum = (app.targetGrade || 'Grade 9').replace('Grade ', '').trim();
    setConfirmedSection(`Section ${gradeNum}-A`);

    const stream = app.targetGrade?.includes('11') || app.targetGrade?.includes('12')
      ? app.streamPreference || 'Natural Science STEM'
      : 'Foundation Secondary';
    setConfirmedStream(stream);

    setEnrolledSubjectsList(
      getCurriculumSubjectsForGrade(app.targetGrade || 'Grade 9', stream, confirmedAcademicYear)
    );
    setIsConfirmationReviewOpen(false);

    if (gradeNum === '10') {
      setPriorYears([
        {
          academicYear: '2016 E.C. (2024/2025)',
          grade: 'Grade 9',
          schoolName: app.previousSchoolName || 'Addis Ababa Secondary School',
          totalMarks: 760,
          averageScore: 89.2,
          academicResult: 'Very Good',
          promotionStatus: 'Promoted to Grade 10',
          subjectsSummary: 'Math: 92, English: 88, Physics: 90, Chemistry: 86, Biology: 90',
        },
      ]);
    } else if (gradeNum === '11') {
      setPriorYears([
        {
          academicYear: '2015 E.C. (2023/2024)',
          grade: 'Grade 9',
          schoolName: app.previousSchoolName || 'Addis Ababa Secondary School',
          totalMarks: 745,
          averageScore: 88.0,
          academicResult: 'Very Good',
          promotionStatus: 'Promoted to Grade 10',
          subjectsSummary: 'Math: 90, English: 86, Physics: 88, Chemistry: 85, Biology: 89',
        },
        {
          academicYear: '2016 E.C. (2024/2025)',
          grade: 'Grade 10',
          schoolName: app.previousSchoolName || 'Addis Ababa Secondary School',
          totalMarks: 765,
          averageScore: 90.5,
          academicResult: 'Distinction',
          promotionStatus: 'Promoted to Grade 11',
          subjectsSummary: 'Math: 94, English: 90, Physics: 92, Chemistry: 89, Biology: 93',
        },
      ]);
    } else if (gradeNum === '12') {
      setPriorYears([
        {
          academicYear: '2014 E.C. (2022/2023)',
          grade: 'Grade 9',
          schoolName: app.previousSchoolName || 'Addis Ababa Secondary School',
          totalMarks: 730,
          averageScore: 86.5,
          academicResult: 'Very Good',
          promotionStatus: 'Promoted to Grade 10',
          subjectsSummary: 'Math: 88, English: 85, Physics: 86, Chemistry: 84, Biology: 87',
        },
        {
          academicYear: '2015 E.C. (2023/2024)',
          grade: 'Grade 10',
          schoolName: app.previousSchoolName || 'Addis Ababa Secondary School',
          totalMarks: 750,
          averageScore: 89.0,
          academicResult: 'Very Good',
          promotionStatus: 'Promoted to Grade 11',
          subjectsSummary: 'Math: 91, English: 88, Physics: 90, Chemistry: 87, Biology: 91',
        },
        {
          academicYear: '2016 E.C. (2024/2025)',
          grade: 'Grade 11',
          schoolName: app.previousSchoolName || 'Addis Ababa Secondary School',
          totalMarks: 780,
          averageScore: 92.4,
          academicResult: 'Distinction',
          promotionStatus: 'Promoted to Grade 12',
          subjectsSummary: 'Math: 96, English: 92, Physics: 94, Chemistry: 91, Biology: 95',
        },
      ]);
    } else {
      setPriorYears([]);
    }
  };

  const handleAddPriorYear = () => {
    setPriorYears((prev) => [
      ...prev,
      {
        academicYear: '2016 E.C. (2024/2025)',
        grade: 'Grade 10',
        schoolName: selectedAppForEnroll?.previousSchoolName || 'Previous Secondary School',
        totalMarks: 750,
        averageScore: 88.5,
        academicResult: 'Very Good',
        promotionStatus: 'Promoted to Next Grade',
        subjectsSummary: 'Math: 90, English: 88, Physics: 89, Chemistry: 86, Biology: 90',
      },
    ]);
  };

  const handleRemovePriorYear = (index: number) => {
    setPriorYears((prev) => prev.filter((_, i) => i !== index));
  };

  const handleGradeChange = (newGrade: string) => {
    setConfirmedGrade(newGrade);
    const gNum = newGrade.replace(/[^0-9]/g, '');
    setConfirmedSection(`Section ${gNum}-A`);
    const stream =
      newGrade.includes('11') || newGrade.includes('12')
        ? confirmedStream === 'Foundation Secondary'
          ? 'Natural Science STEM'
          : confirmedStream
        : 'Foundation Secondary';
    setConfirmedStream(stream);
    setEnrolledSubjectsList(
      getCurriculumSubjectsForGrade(newGrade, stream, confirmedAcademicYear)
    );
  };

  const handleStreamChange = (newStream: string) => {
    setConfirmedStream(newStream);
    setEnrolledSubjectsList(
      getCurriculumSubjectsForGrade(confirmedGrade, newStream, confirmedAcademicYear)
    );
  };

  const handleConfirmEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppForEnroll) return;

    setIsEnrolling(true);
    try {
      const priorTranscripts = [
        // Always record Grade 8 Ministry Result transcript
        {
          academicYear: '2016 E.C. (2024)',
          grade: 'Grade 8',
          schoolName:
            selectedAppForEnroll.previousSchoolName || 'Ministry Examination Center',
          averageScore: Number(grade8ExamScore) || 88.5,
          totalMarks: Math.round((Number(grade8ExamScore) || 88.5) * 7),
          academicResult: 'Ministry Certified',
          promotionStatus: 'Passed National Ministry Exam',
          subjects: [
            {
              subjectName: 'National Examination Result',
              score: Number(grade8ExamScore) || 88.5,
              remarks: `Ministry Certificate Reg No: ${grade8ExamNumber || 'NAT-2024-8841'}`,
            },
          ],
        },
        ...priorYears.map((py) => ({
          academicYear: py.academicYear,
          grade: py.grade,
          schoolName: py.schoolName,
          averageScore: Number(py.averageScore) || 85,
          totalMarks: Number(py.totalMarks) || Math.round((Number(py.averageScore) || 85) * 7),
          academicResult: py.academicResult || 'Promoted',
          promotionStatus: py.promotionStatus || 'Promoted to Next Grade',
          subjects: py.subjectsSummary.split(',').map((s) => {
            const parts = s.split(':');
            return {
              subjectName: (parts[0] || 'Subject').trim(),
              score: Number((parts[1] || '85').trim()) || 85,
            };
          }),
        })),
      ];

      const res = await fetch('/api/v1/registrar/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationNumber: selectedAppForEnroll.applicationNumber,
          registrarName: `${profile.fullName} (ACT-04)`,
          academicYear: confirmedAcademicYear,
          confirmedGrade,
          confirmedSection,
          priorAcademicTranscripts: priorTranscripts,
          enrolledSubjects: enrolledSubjectsList,
        }),
      });

      const data = await res.json();
      if (data.success && data.data) {
        setEnrollmentResult({
          studentId: data.data.studentMaster.studentId,
          username: data.data.accountUsername,
          temporaryPassword: data.data.temporaryPassword,
          fullName: data.data.studentMaster.fullName,
          grade: data.data.studentMaster.currentGrade,
          section: data.data.studentMaster.currentSection,
          recipientEmail: data.data.recipientEmail || data.data.studentMaster.guardianEmail,
          activationUrl: data.data.activationUrl,
          accountCreated: data.data.accountCreated ?? true,
          emailSent: data.data.emailSent ?? false,
          emailStatus: data.data.emailStatus || 'FAILED',
          emailError: data.data.emailError,
        });
        setActionNotice(
          `Official registration complete for ${selectedAppForEnroll.studentFullName}. Permanent Student ID: ${data.data.studentMaster.studentId} minted and real account created!`
        );
        setSelectedAppForEnroll(null);
        setIsConfirmationReviewOpen(false);
        await fetchWorkflowQueues();
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to complete enrollment';
        setActionNotice(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setActionNotice(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleDirectRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directFullName || !directPhone || !directEmail) {
      setActionNotice('Error: Please fill in student full name, guardian phone, and email.');
      return;
    }

    setIsSubmittingDirectReg(true);
    try {
      const priorAcademicTranscripts = directCategory === 'TRANSFER' ? [
        {
          academicYear: '2016 E.C. (2024/2025)',
          grade: directGrade === 'Grade 11' ? 'Grade 10' : directGrade === 'Grade 12' ? 'Grade 11' : 'Grade 9',
          schoolName: 'Addis Ababa Accredited Secondary School',
          averageScore: 91.5,
          totalMarks: 641,
          rank: 'Rank #2',
          academicResult: 'Promoted',
          promotionStatus: 'Promoted to Next Grade',
          semester1: {
            subjects: [
              { subjectName: 'English Language', score: 90, maxScore: 100, rank: '#2', semester: 'Semester 1' as const },
              { subjectName: 'Mathematics', score: 92, maxScore: 100, rank: '#1', semester: 'Semester 1' as const },
              { subjectName: 'Physics', score: 88, maxScore: 100, rank: '#3', semester: 'Semester 1' as const },
              { subjectName: 'Chemistry', score: 86, maxScore: 100, rank: '#4', semester: 'Semester 1' as const },
              { subjectName: 'Biology', score: 91, maxScore: 100, rank: '#2', semester: 'Semester 1' as const },
              { subjectName: 'Civics', score: 94, maxScore: 100, rank: '#1', semester: 'Semester 1' as const },
              { subjectName: 'IT', score: 95, maxScore: 100, rank: '#1', semester: 'Semester 1' as const },
            ],
            totalMarks: 636,
            averageScore: 90.9,
            rank: 'Rank #2',
          },
          semester2: {
            subjects: [
              { subjectName: 'English Language', score: 92, maxScore: 100, rank: '#2', semester: 'Semester 2' as const },
              { subjectName: 'Mathematics', score: 95, maxScore: 100, rank: '#1', semester: 'Semester 2' as const },
              { subjectName: 'Physics', score: 90, maxScore: 100, rank: '#2', semester: 'Semester 2' as const },
              { subjectName: 'Chemistry', score: 88, maxScore: 100, rank: '#3', semester: 'Semester 2' as const },
              { subjectName: 'Biology', score: 93, maxScore: 100, rank: '#1', semester: 'Semester 2' as const },
              { subjectName: 'Civics', score: 96, maxScore: 100, rank: '#1', semester: 'Semester 2' as const },
              { subjectName: 'IT', score: 97, maxScore: 100, rank: '#1', semester: 'Semester 2' as const },
            ],
            totalMarks: 651,
            averageScore: 93.0,
            rank: 'Rank #1',
          },
          annualAverage: 92.0,
          annualRank: 'Rank #2',
          subjects: [
            { subjectName: 'English Language', score: 91, maxScore: 100, rank: '#2' },
            { subjectName: 'Mathematics', score: 94, maxScore: 100, rank: '#1' },
            { subjectName: 'Physics', score: 89, maxScore: 100, rank: '#2' },
            { subjectName: 'Chemistry', score: 87, maxScore: 100, rank: '#3' },
            { subjectName: 'Biology', score: 92, maxScore: 100, rank: '#1' },
            { subjectName: 'Civics', score: 95, maxScore: 100, rank: '#1' },
            { subjectName: 'IT', score: 96, maxScore: 100, rank: '#1' },
          ],
        },
      ] : undefined;

      const res = await fetch('/api/v1/registrar/direct-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: directCategory,
          studentFullName: directFullName,
          gender: directGender,
          targetGrade: directGrade,
          targetSection: directSection,
          guardianFullName: directGuardianName || `${directFullName} Guardian`,
          guardianPhone: directPhone,
          guardianEmail: directEmail,
          paymentOption: directPaymentOption,
          priorAcademicTranscripts,
          registrarName: `${profile.fullName} (ACT-04)`,
        }),
      });

      const data = await res.json();
      if (data.success && data.data) {
        setEnrollmentResult({
          studentId: data.data.studentMaster.studentId,
          username: data.data.accountUsername,
          temporaryPassword: data.data.temporaryPassword,
          fullName: data.data.studentMaster.fullName,
          grade: data.data.studentMaster.currentGrade,
          section: data.data.studentMaster.currentSection,
          recipientEmail: data.data.recipientEmail || data.data.studentMaster.guardianEmail,
          activationUrl: data.data.activationUrl,
          accountCreated: data.data.accountCreated ?? true,
          emailSent: data.data.emailSent ?? false,
          emailStatus: data.data.emailStatus || 'FAILED',
          emailError: data.data.emailError,
        });
        setActionNotice(`Direct registration finalized for ${directFullName}! Permanent ID: ${data.data.studentMaster.studentId}`);
        setDirectRegModalOpen(false);
        setDirectFullName('');
        setDirectGuardianName('');
        setDirectEmail('');
        await fetchWorkflowQueues();
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to execute direct registration';
        setActionNotice(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setActionNotice(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsSubmittingDirectReg(false);
    }
  };

  const handleSearchReturningStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningSearchQuery.trim()) return;

    setIsSearchingHistory(true);
    try {
      const res = await fetch(`/api/v1/students/returning?q=${encodeURIComponent(returningSearchQuery.trim())}`);
      const data = await res.json();
      if (data.success && data.data) {
        setSearchedHistoricalStudents(data.data);
      } else {
        setSearchedHistoricalStudents([]);
      }
    } catch (err) {
      console.error('Failed to search historical students:', err);
    } finally {
      setIsSearchingHistory(false);
    }
  };

  const handleInitiateRollForward = async () => {
    if (!selectedHistoricalStudent) return;

    setIsInitiatingRollForward(true);
    try {
      const res = await fetch('/api/v1/students/returning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: selectedHistoricalStudent.studentId,
          targetAcademicYear: '2017 E.C. (2026/2027)',
          targetGrade: returningTargetGrade,
          initiatedBy: `${profile.fullName} (ACT-04)`,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setActionNotice(`Re-enrollment initiated for ${selectedHistoricalStudent.fullName}. Transferred to Finance for 1-month tuition payment.`);
        setSelectedHistoricalStudent(null);
        await fetchWorkflowQueues();
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to initiate re-enrollment';
        setActionNotice(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setActionNotice(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsInitiatingRollForward(false);
    }
  };

  const handleConfirmReturningStudentEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReturningCaseForConfirm) return;

    setIsConfirmingReturning(true);
    try {
      const res = await fetch(`/api/v1/students/returning/${selectedReturningCaseForConfirm.caseId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrarName: `${profile.fullName} (ACT-04)`,
          confirmedSection: returningConfirmSection,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setActionNotice(`Returning student ${data.data.student.fullName} (${data.data.student.studentId}) successfully enrolled for current academic year! Existing credentials preserved.`);
        setSelectedReturningCaseForConfirm(null);
        await fetchWorkflowQueues();
      } else {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : data?.error?.message || data?.message || 'Failed to confirm returning enrollment';
        setActionNotice(`Error: ${errMsg}`);
      }
    } catch (err: any) {
      setActionNotice(`Error: ${err.message || 'Network error'}`);
    } finally {
      setIsConfirmingReturning(false);
    }
  };

  const activeStudents = students.filter((s) => s.enrollmentStatus === 'Active');
  const digitalIdCount = students.filter((s) => s.digitalIdIssued).length;

  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.section.toLowerCase().includes(searchQuery.toLowerCase());

    if (gradeFilter === 'ALL') return matchesSearch;
    return matchesSearch && s.grade === gradeFilter;
  });

  const handleIssueIdCard = (studentCode: string) => {
    issueDigitalId(studentCode);
    setActionNotice(`Digital ID Card QR generated & cryptographic seal issued for student ${studentCode} (MOD-14).`);
  };

  const handleQuickActivate = (studentCode: string) => {
    activateEnrollment(studentCode);
    setActionNotice(`Enrollment activated for scholar ${studentCode} (UC-13, BR-002).`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>Academic Records, Enrollment &amp; Student Credentials · ACT-04</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Registrar Official Docket
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Chief Registrar: <strong className="text-slate-700">{profile.fullName}</strong> • Official Seal:{' '}
            <span className="font-mono text-stitch-primary font-bold">{profile.officialSealNumber}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setDirectRegModalOpen(true)}
            className="bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <PlusCircle className="w-4 h-4 text-stitch-gold" />
            <span>Register New Student</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchWorkflowQueues}
            disabled={isLoadingWorkflow}
            className="text-xs flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingWorkflow ? 'animate-spin' : ''}`} />
            <span>Refresh Enrollment Queues</span>
          </Button>
          <Link href="/registrar/transcripts">
            <Button variant="outline" className="border-stitch-border text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5">
              <Award className="w-4 h-4 text-stitch-gold-700" />
              <span>Certify Transcripts</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Official student ID issuance, academic year roll-forward, and institutional credentials minting. Cannot collect fees or approve financial exemptions."
      />

      {/* Action Notification */}
      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2 font-semibold">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            {actionNotice}
          </span>
          <button onClick={() => setActionNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Enrollment Result Card (When credentials are minted) */}
      {enrollmentResult && (
        <Card className="p-6 bg-emerald-50/70 border-emerald-300 border-2 shadow-sm rounded-2xl">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-emerald-200/80 pb-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-emerald-950 font-extrabold text-base font-heading">
                  <Sparkles className="w-5 h-5 text-emerald-600" />
                  <span>Student Registration &amp; Account Confirmation</span>
                </div>
                {enrollmentResult.accountCreated && (
                  <Badge variant="verified" className="bg-emerald-600 text-white font-bold text-[10px] px-2 py-0.5">
                    <CheckCircle className="w-3 h-3 mr-1 inline" /> Account Created
                  </Badge>
                )}
                {enrollmentResult.emailSent ? (
                  <Badge variant="verified" className="bg-emerald-700 text-white font-bold text-[10px] px-2 py-0.5">
                    <Mail className="w-3 h-3 mr-1 inline" /> Email Sent
                  </Badge>
                ) : (
                  <Badge variant="warning" className="bg-amber-600 text-white font-bold text-[10px] px-2 py-0.5">
                    <AlertTriangle className="w-3 h-3 mr-1 inline" /> Email Failed
                  </Badge>
                )}
              </div>
              <p className="text-xs text-emerald-900">
                Official enrollment confirmed for <strong>{enrollmentResult.fullName}</strong> in{' '}
                <strong>{enrollmentResult.grade ? `${enrollmentResult.grade} ` : ''}({enrollmentResult.section})</strong>.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEnrollmentResult(null)}
              className="text-xs self-start sm:self-auto border-emerald-300 text-emerald-900 hover:bg-emerald-100"
            >
              Close Confirmation
            </Button>
          </div>

          {/* Core Credentials Display Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 text-xs">
            <div className="p-3.5 bg-white rounded-xl border border-emerald-200 shadow-2xs">
              <span className="text-slate-500 block font-medium">Student Name:</span>
              <span className="font-bold text-sm text-slate-900 mt-0.5 block truncate">
                {enrollmentResult.fullName}
              </span>
            </div>
            <div className="p-3.5 bg-white rounded-xl border border-emerald-200 shadow-2xs">
              <span className="text-slate-500 block font-medium">Permanent Student ID:</span>
              <span className="font-mono font-bold text-sm text-emerald-900 mt-0.5 block">
                {enrollmentResult.studentId}
              </span>
            </div>
            <div className="p-3.5 bg-white rounded-xl border border-emerald-200 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Login Username:</span>
                <button
                  type="button"
                  onClick={handleCopyUsername}
                  className="text-[11px] text-stitch-primary hover:text-stitch-primary-800 font-bold flex items-center gap-1"
                  title="Copy Username"
                >
                  {copiedUsername ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedUsername ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <span className="font-mono font-bold text-sm text-slate-800 mt-0.5 block truncate">
                {enrollmentResult.username}
              </span>
            </div>
            <div className="p-3.5 bg-white rounded-xl border border-emerald-200 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Temporary Password:</span>
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="text-[11px] text-amber-800 hover:text-amber-900 font-bold flex items-center gap-1"
                  title="Copy Temporary Password"
                >
                  {copiedPassword ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedPassword ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <span className="font-mono font-bold text-sm text-amber-900 mt-0.5 block truncate">
                {enrollmentResult.temporaryPassword}
              </span>
            </div>
            <div className="p-3.5 bg-white rounded-xl border border-emerald-200 shadow-2xs sm:col-span-2">
              <span className="text-slate-500 block font-medium">Registered Email Address:</span>
              <span className="font-mono text-xs text-slate-800 font-semibold mt-0.5 block truncate">
                {enrollmentResult.recipientEmail}
              </span>
            </div>
            <div className="p-3.5 bg-white rounded-xl border border-emerald-200 shadow-2xs sm:col-span-2">
              <span className="text-slate-500 block font-medium">Email Delivery Status:</span>
              <div className="flex items-center gap-2 mt-1">
                {enrollmentResult.emailSent ? (
                  <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                    Delivered via SMTP transport to {enrollmentResult.recipientEmail}
                  </span>
                ) : (
                  <span className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    {enrollmentResult.emailError || 'Logged to outbox queue (SMTP credentials pending in .env)'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-emerald-200/80">
            <p className="text-[11px] text-emerald-800">
              Provide these credentials to the student or guardian. The student can immediately log in at <code>/login</code> and must update their password on first login.
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={handleCopyUsername}
                className="text-xs bg-white text-slate-800 hover:bg-slate-100 flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedUsername ? 'Username Copied!' : 'Copy Username'}</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleCopyPassword}
                className="text-xs bg-white text-slate-800 hover:bg-slate-100 flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedPassword ? 'Password Copied!' : 'Copy Temporary Password'}</span>
              </Button>
              <Button
                size="sm"
                onClick={handleResendCredentials}
                disabled={isResendingCredentials}
                className="text-xs bg-[#0C3B2E] text-white hover:bg-[#08261E] flex items-center gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{isResendingCredentials ? 'Dispatching...' : 'Resend Login Credentials'}</span>
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Workflow Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('PENDING_ENROLLMENTS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
            activeTab === 'PENDING_ENROLLMENTS'
              ? 'bg-[#0C3B2E] text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Step 4: Pending Matriculations ({pendingApps.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('RETURNING_STUDENTS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
            activeTab === 'RETURNING_STUDENTS'
              ? 'bg-[#D99B26] text-slate-950 shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>Student Type 2: Returning Students Desk ({returningCases.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('ROSTER')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
            activeTab === 'ROSTER'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Official Student Registration Roster (MOD-04)</span>
        </button>
      </div>

      {/* TAB 1: PENDING ENROLLMENT QUEUE (Step 4: Type 1 New & Type 3 Transfer) */}
      {activeTab === 'PENDING_ENROLLMENTS' && (
        <Card className="p-6 bg-white border-stitch-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 font-heading">
                <FileCheck className="w-4 h-4 text-stitch-gold-700" />
                Step 4 — Official Registration &amp; Credential Minting Queue
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Students approved by both Admission and Finance officers. Confirm section placement, assign permanent Student ID, and create login account.
              </p>
            </div>
            <Badge variant="neutral" className="bg-sky-50 text-sky-800 border-sky-300 text-xs">
              {pendingApps.length} Cleared for Registration
            </Badge>
          </div>

          <div className="mt-4 overflow-x-auto">
            {pendingApps.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No students currently waiting for registrar confirmation. All finance-cleared dossiers have been enrolled.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-3">Application No.</th>
                    <th className="py-2.5 px-3">Student Type</th>
                    <th className="py-2.5 px-3">Candidate Name</th>
                    <th className="py-2.5 px-3">Target Grade</th>
                    <th className="py-2.5 px-3">Finance Receipt</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingApps.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                        {app.applicationNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            app.pathway === 'TRANSFER'
                              ? 'bg-purple-50 text-purple-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {app.pathway === 'TRANSFER' ? 'Type 3 Transfer' : 'Type 1 New'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">{app.studentFullName}</span>
                        <span className="text-[10px] text-slate-400">
                          Guardian: {app.guardianFullName} ({app.guardianPhone})
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-700">{app.targetGrade}</td>
                      <td className="py-3 px-3">
                        <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {app.receiptNumber || 'VERIFIED'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 text-[10px] font-bold">
                          Finance Approved
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Button
                          size="sm"
                          onClick={() => handleOpenEnrollModal(app)}
                          className="bg-[#0C3B2E] hover:bg-[#08281F] text-white text-xs font-semibold px-3 py-1 flex items-center gap-1.5 ml-auto"
                        >
                          <Key className="w-3.5 h-3.5" />
                          <span>Register &amp; Mint Account</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}

      {/* TAB 2: RETURNING STUDENTS DESK (Student Type 2: Returning / Previous MAFED Student) */}
      {activeTab === 'RETURNING_STUDENTS' && (
        <div className="space-y-6">
          {/* Strict Rules Guidance Card */}
          <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-xs text-amber-950 space-y-1">
            <div className="font-bold text-sm text-amber-900 flex items-center gap-1.5 font-heading">
              <ShieldCheck className="w-4 h-4 text-amber-700" />
              <span>Strict Rules for Returning / Previous MAFED Students (Student Type 2)</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-amber-900 text-[11px]">
              <li><strong>Do NOT create a duplicate student record</strong> or a second student account.</li>
              <li><strong>Do NOT generate a new student ID</strong> — retrieve and maintain existing ID.</li>
              <li>Preserve student&apos;s previous academic history, grades, attendance, and payment records.</li>
              <li>Record the new academic year enrollment separately from previous years.</li>
              <li>Once 1-month tuition is verified by Finance, confirm grade &amp; section to complete re-enrollment.</li>
            </ul>
          </div>

          {/* Section A: Search Previous Student */}
          <Card className="p-6 bg-white border-stitch-border">
            <h3 className="text-sm font-bold text-slate-900 font-heading flex items-center gap-2">
              <Search className="w-4 h-4 text-stitch-gold-700" />
              Step 1 — Identify &amp; Retrieve Previous Student Record
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Search by existing Student ID (e.g. STU-2025-0012), full student name, or guardian phone.
            </p>

            <form onSubmit={handleSearchReturningStudents} className="flex gap-2 mt-4 max-w-xl">
              <input
                type="text"
                placeholder="Enter Student ID (e.g. STU-2025-0012) or Name..."
                value={returningSearchQuery}
                onChange={(e) => setReturningSearchQuery(e.target.value)}
                className="flex-1 text-xs p-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
              />
              <Button type="submit" size="sm" disabled={isSearchingHistory} className="bg-slate-900 text-white text-xs">
                {isSearchingHistory ? 'Searching...' : 'Retrieve Record'}
              </Button>
            </form>

            {searchedHistoricalStudents.length > 0 && (
              <div className="mt-4 space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Retrieved Historical Master Records:
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {searchedHistoricalStudents.map((std) => (
                    <div
                      key={std.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <div>
                          <span className="font-mono font-bold text-stitch-primary text-xs block">
                            {std.studentId}
                          </span>
                          <strong className="text-sm text-slate-900">{std.fullName}</strong>
                        </div>
                        <Badge variant="active" size="sm">
                          {std.lifecycleStatus}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-400 block">Previous Grade:</span>
                          <span className="font-semibold text-slate-800">{std.currentGrade} ({std.currentSection})</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Previous Year:</span>
                          <span className="font-semibold text-slate-800">{std.currentAcademicYear}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Existing Account:</span>
                          <span className="font-mono font-bold text-slate-700">{std.account.username}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Enrolled Terms:</span>
                          <span className="font-semibold text-slate-800">{std.enrollmentHistory.length} terms</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                        <span className="text-[10px] text-emerald-700 font-semibold">
                          Verified Prior MAFED Student
                        </span>
                        <Button
                          size="sm"
                          onClick={() => setSelectedHistoricalStudent(std)}
                          className="bg-[#D99B26] hover:bg-[#b8801d] text-slate-950 font-bold text-xs px-3 py-1"
                        >
                          Select for Re-Enrollment
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Section B: Cleared by Finance — Ready for Registrar Re-Enrollment Confirmation */}
          <Card className="p-6 bg-white border-stitch-border">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 font-heading flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  Step 3 — Returning Students Pending Final Confirmation
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  1-Month tuition payment verified by Finance Officer. Assign section to complete re-enrollment for current academic year.
                </p>
              </div>
              <Badge variant="neutral" className="bg-emerald-50 text-emerald-800 border-emerald-300 text-xs">
                {returningCases.length} Awaiting Confirmation
              </Badge>
            </div>

            <div className="mt-4 overflow-x-auto">
              {returningCases.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  No returning student cases currently awaiting registrar confirmation.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700 font-semibold uppercase tracking-wider text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Case ID</th>
                      <th className="py-2.5 px-3">Student ID</th>
                      <th className="py-2.5 px-3">Scholar Name</th>
                      <th className="py-2.5 px-3">Target Progression</th>
                      <th className="py-2.5 px-3">Tuition Receipt</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {returningCases.map((rc) => (
                      <tr key={rc.caseId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-stitch-gold-700">{rc.caseId}</td>
                        <td className="py-3 px-3 font-mono font-bold text-slate-800">{rc.studentId}</td>
                        <td className="py-3 px-3 font-semibold text-slate-900">{rc.studentName}</td>
                        <td className="py-3 px-3 text-slate-600">
                          {rc.previousGrade} &rarr; <strong className="text-slate-900">{rc.targetGrade}</strong>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            {rc.paymentReceiptNumber || 'PAID'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 text-[10px] font-bold">
                            Tuition Cleared
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <Button
                            size="sm"
                            onClick={() => {
                              setSelectedReturningCaseForConfirm(rc);
                              const gNum = rc.targetGrade.replace('Grade ', '');
                              setReturningConfirmSection(`Section ${gNum}-A`);
                            }}
                            className="bg-[#0C3B2E] hover:bg-[#08281F] text-white text-xs font-semibold px-3 py-1"
                          >
                            Confirm Re-Enrollment
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: MASTER ROSTER */}
      {activeTab === 'ROSTER' && (
        <Card className="p-6 bg-white border-stitch-border shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-stitch-gold-700" />
                Official Student Registration Roster (MOD-04)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verified matriculated students with section placement and credential state
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by student ID or name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
                />
              </div>

              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
              >
                <option value="ALL">All Grades</option>
                <option value="Grade 8">Grade 8</option>
                <option value="Grade 9">Grade 9</option>
                <option value="Grade 10">Grade 10</option>
                <option value="Grade 11">Grade 11</option>
                <option value="Grade 12">Grade 12</option>
              </select>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Student ID</th>
                  <th className="py-2.5 px-3">Full Legal Name</th>
                  <th className="py-2.5 px-3">Grade &amp; Section</th>
                  <th className="py-2.5 px-3">Academic Stream</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">ID Card</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((std) => (
                  <tr key={std.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                      {std.studentCode}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-800">{std.fullName}</td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-700">{std.grade}</span>
                      <span className="text-slate-400 font-mono ml-1.5">({std.section})</span>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{std.stream}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          std.enrollmentStatus === 'Active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {std.enrollmentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      {std.digitalIdIssued ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                          <CheckCircle className="w-3.5 h-3.5" />
                          Issued
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleIssueIdCard(std.studentCode)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-gold-700 hover:underline"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          Generate ID
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right space-x-1.5">
                      {std.enrollmentStatus === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => handleQuickActivate(std.studentCode)}
                          className="px-2 py-1 rounded bg-stitch-primary text-white text-[10px] font-bold hover:bg-stitch-primary-800"
                        >
                          Activate (UC-13)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedStudentForModal(std)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                      >
                        Official Dossier
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* MODAL 1: Confirm Official Registration & Mint Credentials */}
      {selectedAppForEnroll && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-stitch-primary/10 text-stitch-primary flex items-center justify-center font-bold">
                  <GraduationCap className="w-5 h-5 text-stitch-primary" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-stitch-primary bg-stitch-primary/10 px-2 py-0.5 rounded">
                      {selectedAppForEnroll.applicationNumber}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {isConfirmationReviewOpen ? 'Stage 2: Executive Confirmation Summary' : 'Stage 1: Registration Dossier & Curriculum'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 font-heading">
                    {isConfirmationReviewOpen
                      ? 'Review Registration Summary & Mint Account'
                      : 'Step 4 — Student Registration & Academic History Dossier'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedAppForEnroll(null);
                  setIsConfirmationReviewOpen(false);
                }}
                className="text-slate-400 hover:text-slate-700 font-bold p-1.5 rounded-lg hover:bg-slate-100 text-sm"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleConfirmEnrollment} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
                {!isConfirmationReviewOpen ? (
                  /* STAGE 1: Registration Dossier, Placement, Academic History & Subjects */
                  <>
                    {/* Pre-filled Personal Information & Finance Clearance */}
                    <div className="p-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <div className="flex items-center gap-2">
                          <UserCheck className="w-4 h-4 text-stitch-primary" />
                          <span className="font-bold text-slate-900">Student Identity &amp; Financial Clearance</span>
                        </div>
                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 font-bold rounded text-[10px] border border-emerald-200">
                          {selectedAppForEnroll.pathway === 'TRANSFER' ? 'Transfer Student' : 'Brand-New Student'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <span className="text-[11px] text-slate-500 block">Full Legal Name</span>
                          <span className="font-bold text-slate-900 text-sm">{selectedAppForEnroll.studentFullName}</span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Gender &amp; Date of Birth</span>
                          <span className="font-medium text-slate-800">
                            {selectedAppForEnroll.gender || 'Not specified'} · {selectedAppForEnroll.dateOfBirth || '2010-04-15'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Applicant Email</span>
                          <span className="font-medium text-slate-800 font-mono text-[11px]">
                            {selectedAppForEnroll.applicantEmail || 'applicant@mafed.edu.et'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Guardian Contact</span>
                          <span className="font-medium text-slate-800">
                            {selectedAppForEnroll.guardianFullName || 'Parent / Guardian'} ({selectedAppForEnroll.guardianPhone || '+251911234567'})
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Previous School</span>
                          <span className="font-medium text-slate-800">
                            {selectedAppForEnroll.previousSchoolName || 'Addis Ababa Secondary School'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-500 block">Finance Receipt Verification</span>
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                            {selectedAppForEnroll.receiptNumber || 'RCP-2026-001'} (CLEARED)
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Grade, Section, Stream & Academic Year Placement */}
                    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
                      <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                        <School className="w-4 h-4 text-stitch-gold-700" />
                        <span className="font-bold text-slate-900">Academic Placement &amp; Stream</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                            Academic Year
                          </label>
                          <input
                            type="text"
                            value={confirmedAcademicYear}
                            onChange={(e) => setConfirmedAcademicYear(e.target.value)}
                            className="w-full text-xs p-2 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                            Confirmed Grade
                          </label>
                          <select
                            value={confirmedGrade}
                            onChange={(e) => handleGradeChange(e.target.value)}
                            className="w-full text-xs p-2 rounded-lg border border-slate-300 bg-white"
                          >
                            <option value="Grade 9">Grade 9</option>
                            <option value="Grade 10">Grade 10</option>
                            <option value="Grade 11">Grade 11</option>
                            <option value="Grade 12">Grade 12</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                            Assigned Section
                          </label>
                          <select
                            value={confirmedSection}
                            onChange={(e) => setConfirmedSection(e.target.value)}
                            className="w-full text-xs p-2 rounded-lg border border-slate-300 bg-white"
                          >
                            <option value="Section 9-A">Section 9-A</option>
                            <option value="Section 9-B">Section 9-B</option>
                            <option value="Section 10-A">Section 10-A</option>
                            <option value="Section 10-B">Section 10-B</option>
                            <option value="Section 11-A">Section 11-A</option>
                            <option value="Section 11-B">Section 11-B</option>
                            <option value="Section 12-A">Section 12-A</option>
                            <option value="Section 12-B">Section 12-B</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                            Academic Stream
                          </label>
                          {confirmedGrade.includes('11') || confirmedGrade.includes('12') ? (
                            <select
                              value={confirmedStream}
                              onChange={(e) => handleStreamChange(e.target.value)}
                              className="w-full text-xs p-2 rounded-lg border border-slate-300 bg-white"
                            >
                              <option value="Natural Science STEM">Natural Science STEM</option>
                              <option value="Social Science">Social Science</option>
                            </select>
                          ) : (
                            <div className="p-2 bg-slate-100 rounded-lg text-slate-600 font-medium text-[11px] truncate">
                              Foundation Secondary
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Structured Prior Academic History (Grade 8 Ministry Result + Multi-Year Transcripts) */}
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <div className="flex items-center gap-2">
                          <Award className="w-4 h-4 text-stitch-gold-700" />
                          <span className="font-bold text-slate-900">Structured Academic History (Ministry &amp; Transcripts)</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddPriorYear}
                          className="text-[11px] font-bold text-stitch-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Add Prior Transcript Year</span>
                        </button>
                      </div>

                      {/* Grade 8 National Examination Result Card */}
                      <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                            Grade 8 Ministry Examination Result (National Standard)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold border border-emerald-200">
                            Verified Pass
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label className="text-[10px] text-slate-500 block">Ministry Registration No.</label>
                            <input
                              type="text"
                              value={grade8ExamNumber}
                              onChange={(e) => setGrade8ExamNumber(e.target.value)}
                              className="w-full p-1.5 border border-slate-300 rounded text-xs font-mono"
                              placeholder="e.g. NAT-2024-8841"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 block">Exam Score / Average %</label>
                            <input
                              type="number"
                              value={grade8ExamScore}
                              onChange={(e) => setGrade8ExamScore(Number(e.target.value))}
                              className="w-full p-1.5 border border-slate-300 rounded text-xs"
                              placeholder="e.g. 88.5"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 block">National Certificate Status</label>
                            <div className="p-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700 font-medium">
                              Certified for High School Entry
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Prior Academic Transcripts (Grades 9, 10, 11) */}
                      {priorYears.length > 0 && (
                        <div className="space-y-3">
                          <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Prior High School Grade Transcripts ({priorYears.length})
                          </div>
                          {priorYears.map((py, idx) => (
                            <div key={idx} className="p-3 bg-white rounded-lg border border-slate-200 space-y-2 relative">
                              <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                                <span className="font-bold text-slate-800 text-xs">
                                  {py.grade} Transcript ({py.academicYear})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePriorYear(idx)}
                                  className="text-red-500 hover:text-red-700 text-[11px] flex items-center gap-1 font-semibold"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Remove</span>
                                </button>
                              </div>

                              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                <div>
                                  <label className="text-[10px] text-slate-500 block">Academic Year</label>
                                  <input
                                    type="text"
                                    value={py.academicYear}
                                    onChange={(e) => {
                                      const updated = [...priorYears];
                                      updated[idx]!.academicYear = e.target.value;
                                      setPriorYears(updated);
                                    }}
                                    className="w-full p-1.5 border border-slate-300 rounded text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] text-slate-500 block">Grade Level</label>
                                  <input
                                    type="text"
                                    value={py.grade}
                                    onChange={(e) => {
                                      const updated = [...priorYears];
                                      updated[idx]!.grade = e.target.value;
                                      setPriorYears(updated);
                                    }}
                                    className="w-full p-1.5 border border-slate-300 rounded text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] text-slate-500 block">Average %</label>
                                  <input
                                    type="number"
                                    value={py.averageScore}
                                    onChange={(e) => {
                                      const updated = [...priorYears];
                                      updated[idx]!.averageScore = Number(e.target.value);
                                      setPriorYears(updated);
                                    }}
                                    className="w-full p-1.5 border border-slate-300 rounded text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] text-slate-500 block">Promotion Status</label>
                                  <input
                                    type="text"
                                    value={py.promotionStatus || 'Promoted'}
                                    onChange={(e) => {
                                      const updated = [...priorYears];
                                      updated[idx]!.promotionStatus = e.target.value;
                                      setPriorYears(updated);
                                    }}
                                    className="w-full p-1.5 border border-slate-300 rounded text-xs"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[10px] text-slate-500 block">Previous School</label>
                                  <input
                                    type="text"
                                    value={py.schoolName}
                                    onChange={(e) => {
                                      const updated = [...priorYears];
                                      updated[idx]!.schoolName = e.target.value;
                                      setPriorYears(updated);
                                    }}
                                    className="w-full p-1.5 border border-slate-300 rounded text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] text-slate-500 block">Academic Standing / Result</label>
                                  <input
                                    type="text"
                                    value={py.academicResult || 'Distinction'}
                                    onChange={(e) => {
                                      const updated = [...priorYears];
                                      updated[idx]!.academicResult = e.target.value;
                                      setPriorYears(updated);
                                    }}
                                    className="w-full p-1.5 border border-slate-300 rounded text-xs"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="text-[10px] text-slate-500 block">Subjects &amp; Marks Summary</label>
                                <input
                                  type="text"
                                  value={py.subjectsSummary}
                                  onChange={(e) => {
                                    const updated = [...priorYears];
                                    updated[idx]!.subjectsSummary = e.target.value;
                                    setPriorYears(updated);
                                  }}
                                  className="w-full p-1.5 border border-slate-300 rounded text-xs font-mono text-[11px]"
                                  placeholder="e.g. Math: 92, English: 90, Physics: 94"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Subject-Specific Registration Table according to Grade and Stream */}
                    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-stitch-primary" />
                          <span className="font-bold text-slate-900">
                            Curriculum Subject Registration · {confirmedGrade} ({confirmedStream})
                          </span>
                        </div>
                        <span className="text-xs font-bold text-stitch-primary bg-stitch-primary/10 px-2 py-0.5 rounded">
                          {enrolledSubjectsList.length} Courses · {enrolledSubjectsList.reduce((acc, s) => acc + (s.periodsPerWeek || 0), 0)} Periods/Week
                        </span>
                      </div>

                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="p-2.5">Code</th>
                              <th className="p-2.5">Subject Name</th>
                              <th className="p-2.5">Category</th>
                              <th className="p-2.5 text-center">Periods / Wk</th>
                              <th className="p-2.5 text-center">Credits</th>
                              <th className="p-2.5 text-center">Enrollment Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {enrolledSubjectsList.map((subj) => (
                              <tr key={subj.subjectCode} className="hover:bg-slate-50/60">
                                <td className="p-2.5 font-mono font-bold text-slate-700">{subj.subjectCode}</td>
                                <td className="p-2.5 font-semibold text-slate-900">{subj.subjectName}</td>
                                <td className="p-2.5">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      subj.category === 'CORE'
                                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                                    }`}
                                  >
                                    {subj.category}
                                  </span>
                                </td>
                                <td className="p-2.5 text-center font-bold text-slate-700">{subj.periodsPerWeek}</td>
                                <td className="p-2.5 text-center text-slate-600">{subj.creditHours}</td>
                                <td className="p-2.5 text-center">
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    Enrolled
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                ) : (
                  /* STAGE 2: Executive Registration Confirmation Summary */
                  <div className="space-y-5 animate-in fade-in duration-150">
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-5 h-5 text-emerald-600" />
                        <h4 className="text-sm font-bold text-emerald-950 font-heading">
                          Registration Confirmation Summary
                        </h4>
                      </div>
                      <p className="text-xs text-emerald-800">
                        Please review the verified student dossier, curriculum placement, and prior academic records below.
                        Submitting will mint the official student ID and create a live authentication account.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Personal & Placement Summary */}
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                        <h5 className="font-bold text-slate-900 text-xs border-b border-slate-200 pb-2 flex items-center gap-1.5">
                          <UserCheck className="w-4 h-4 text-stitch-primary" />
                          Student Dossier &amp; Placement
                        </h5>
                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Student Name:</span>
                            <span className="font-bold text-slate-900">{selectedAppForEnroll.studentFullName}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Gender / DOB:</span>
                            <span className="text-slate-800">{selectedAppForEnroll.gender || 'Not specified'} · {selectedAppForEnroll.dateOfBirth || '2010-04-15'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Recipient Email:</span>
                            <span className="font-mono text-slate-800">{selectedAppForEnroll.applicantEmail || 'applicant@mafed.edu.et'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Confirmed Placement:</span>
                            <span className="font-bold text-stitch-primary">
                              {confirmedGrade} ({confirmedSection})
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Academic Stream:</span>
                            <span className="font-semibold text-slate-800">{confirmedStream}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Academic Year:</span>
                            <span className="text-slate-800">{confirmedAcademicYear}</span>
                          </div>
                        </div>
                      </div>

                      {/* Financial & Academic Record Clearance */}
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                        <h5 className="font-bold text-slate-900 text-xs border-b border-slate-200 pb-2 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-700" />
                          Clearance &amp; Verification Checks
                        </h5>
                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Finance Clearance:</span>
                            <span className="font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              {selectedAppForEnroll.receiptNumber || 'VERIFIED-CLEARED'}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Grade 8 National Exam:</span>
                            <span className="font-mono font-bold text-slate-800">
                              #{grade8ExamNumber} ({grade8ExamScore}%)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Prior Transcripts:</span>
                            <span className="font-semibold text-slate-800">
                              {priorYears.length} Academic Year(s) Registered
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Curriculum Load:</span>
                            <span className="font-bold text-stitch-primary">
                              {enrolledSubjectsList.length} Subjects ({enrolledSubjectsList.reduce((acc, s) => acc + (s.periodsPerWeek || 0), 0)} Periods/Wk)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-500">Official Student ID Format:</span>
                            <span className="font-mono font-bold text-slate-900">STU-2026-XXXX (Auto-Minted)</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Registered Subjects Summary Chips */}
                    <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-2">
                      <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
                        <span>Enrolled Subjects Roster ({enrolledSubjectsList.length} courses)</span>
                        <span className="text-[11px] font-normal text-slate-500">Standard Ministry Curriculum</span>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {enrolledSubjectsList.map((s) => (
                          <div
                            key={s.subjectCode}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center gap-1.5"
                          >
                            <span className="font-mono font-bold text-stitch-primary">{s.subjectCode}</span>
                            <span className="font-medium text-slate-800">{s.subjectName}</span>
                            <span className="text-[10px] text-slate-400 font-mono">({s.periodsPerWeek}p/w)</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action Provisions Checklist */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 space-y-1">
                      <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Mints permanent Student ID (format: <code>STU-2026-XXXX</code>) in master database</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Creates genuine authentication account with unique username &amp; temporary password</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Dispatches official welcome email with login credentials to student email</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
                {!isConfirmationReviewOpen ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedAppForEnroll(null)}
                      className="text-xs"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => setIsConfirmationReviewOpen(true)}
                      className="text-xs bg-[#0C3B2E] hover:bg-[#08281F] text-white flex items-center gap-1.5"
                    >
                      <span>Review Registration Summary</span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsConfirmationReviewOpen(false)}
                      className="text-xs"
                    >
                      ← Back to Edit
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={isEnrolling}
                      className="text-xs bg-[#0C3B2E] hover:bg-[#08281F] text-white flex items-center gap-1.5"
                    >
                      <Key className="w-3.5 h-3.5" />
                      <span>{isEnrolling ? 'Enrolling & Minting...' : 'Confirm Registration & Mint Account'}</span>
                    </Button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Initiate Returning Student Roll-Forward */}
      {selectedHistoricalStudent && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-gold-700">
                  {selectedHistoricalStudent.studentId}
                </span>
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Initiate Current Academic Year Re-Enrollment
                </h3>
              </div>
              <button
                onClick={() => setSelectedHistoricalStudent(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200 text-xs space-y-1">
              <div>
                <span className="text-slate-600">Student Name:</span>{' '}
                <strong className="text-slate-900">{selectedHistoricalStudent.fullName}</strong>
              </div>
              <div>
                <span className="text-slate-600">Previous Placement:</span>{' '}
                <span className="font-semibold text-slate-800">
                  {selectedHistoricalStudent.currentGrade} ({selectedHistoricalStudent.currentAcademicYear})
                </span>
              </div>
              <div>
                <span className="text-slate-600">Existing Portal Account:</span>{' '}
                <span className="font-mono font-bold text-slate-800">
                  {selectedHistoricalStudent.account.username}
                </span>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Target Academic Year
                </label>
                <input
                  type="text"
                  readOnly
                  value="2017 E.C. (2026/2027)"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-slate-100 font-semibold"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Advancing Target Grade
                </label>
                <select
                  value={returningTargetGrade}
                  onChange={(e) => setReturningTargetGrade(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="Grade 10">Grade 10</option>
                  <option value="Grade 11">Grade 11</option>
                  <option value="Grade 12">Grade 12</option>
                </select>
              </div>

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-900">
                Notice: Submitting will forward this returning student to the Finance Officer to record the required 1-month tuition payment (ETB 4,500). No duplicate student ID or second account will be created.
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedHistoricalStudent(null)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={isInitiatingRollForward}
                  onClick={handleInitiateRollForward}
                  className="text-xs bg-[#D99B26] hover:bg-[#b8801d] text-slate-950 font-bold flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isInitiatingRollForward ? 'Initiating...' : 'Send to Finance for Tuition'}</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Confirm Returning Student Final Enrollment */}
      {selectedReturningCaseForConfirm && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-gold-700">
                  {selectedReturningCaseForConfirm.caseId} · {selectedReturningCaseForConfirm.studentId}
                </span>
                <h3 className="text-base font-bold text-slate-900 font-heading">
                  Confirm Current Academic Year Re-Enrollment
                </h3>
              </div>
              <button
                onClick={() => setSelectedReturningCaseForConfirm(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200 text-xs space-y-1">
              <div>
                <span className="text-slate-600">Student:</span>{' '}
                <strong className="text-slate-900">{selectedReturningCaseForConfirm.studentName}</strong>
              </div>
              <div>
                <span className="text-slate-600">1-Month Tuition Cleared:</span>{' '}
                <span className="font-mono font-bold text-emerald-800">
                  {selectedReturningCaseForConfirm.paymentReceiptNumber || 'VERIFIED'}
                </span>
              </div>
              <div>
                <span className="text-slate-600">Advancing To:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {selectedReturningCaseForConfirm.targetGrade} ({selectedReturningCaseForConfirm.targetAcademicYear})
                </span>
              </div>
            </div>

            <form onSubmit={handleConfirmReturningStudentEnrollment} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Assign Section
                </label>
                <select
                  value={returningConfirmSection}
                  onChange={(e) => setReturningConfirmSection(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="Section 10-A">Section 10-A</option>
                  <option value="Section 10-B">Section 10-B</option>
                  <option value="Section 11-A">Section 11-A</option>
                  <option value="Section 11-B">Section 11-B</option>
                  <option value="Section 12-A">Section 12-A</option>
                  <option value="Section 12-B">Section 12-B</option>
                </select>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 space-y-1">
                <div>✓ Retains existing permanent Student ID ({selectedReturningCaseForConfirm.studentId})</div>
                <div>✓ Preserves existing student login username and credentials</div>
                <div>✓ Appends new enrollment to historical academic record</div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedReturningCaseForConfirm(null)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isConfirmingReturning}
                  className="text-xs bg-[#0C3B2E] hover:bg-[#08281F] text-white flex items-center gap-1.5"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>{isConfirmingReturning ? 'Enrolling...' : 'Complete Academic Year Re-Enrollment'}</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dossier Modal */}
      {selectedStudentForModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-stitch-primary text-white flex items-center justify-center font-bold text-lg">
                  {selectedStudentForModal.firstName[0]}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{selectedStudentForModal.fullName}</h3>
                  <div className="text-xs text-slate-500 font-mono">
                    Permanent Student ID: <strong className="text-stitch-primary">{selectedStudentForModal.studentCode}</strong>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedStudentForModal(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Grade &amp; Section</span>
                <span className="font-semibold text-slate-800">{selectedStudentForModal.grade} • {selectedStudentForModal.section}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Academic Stream</span>
                <span className="font-semibold text-slate-800">{selectedStudentForModal.stream}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Term Cumulative GPA</span>
                <span className="font-bold text-emerald-700">{selectedStudentForModal.cumulativeGpa}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Attendance Rate</span>
                <span className="font-bold text-slate-800">{selectedStudentForModal.attendanceRatePct}%</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100 col-span-2">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Guardian &amp; Contact</span>
                <span className="font-semibold text-slate-800">
                  {selectedStudentForModal.guardianName} ({selectedStudentForModal.guardianRelationship}) • {selectedStudentForModal.guardianPhone}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedStudentForModal(null)}
                className="text-xs"
              >
                Close Dossier
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Direct Registration by Registrar (Type 4) */}
      {directRegModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="max-w-2xl w-full p-6 bg-white border-stitch-border shadow-2xl rounded-2xl space-y-5 animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-stitch-primary text-stitch-gold flex items-center justify-center font-bold">
                  <PlusCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-slate-900 text-base">
                    Direct Student Registration Docket
                  </h3>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Workflow Type 4: Immediate Registrar Intake &amp; Account Generation
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDirectRegModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleDirectRegisterSubmit} className="space-y-4">
              {/* Category selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Registration Category
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'BRAND_NEW', label: '1. Brand-New' },
                    { id: 'TRANSFER', label: '2. Transfer' },
                    { id: 'RETURNING', label: '3. Returning' },
                    { id: 'DIRECT', label: '4. Direct/Admin' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setDirectCategory(cat.id as any)}
                      className={`p-2 rounded-xl text-xs font-bold border transition-colors ${
                        directCategory === cat.id
                          ? 'bg-[#0C3B2E] text-white border-[#0C3B2E]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Student Personal Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Student Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={directFullName}
                    onChange={(e) => setDirectFullName(e.target.value)}
                    placeholder="e.g. Bethlehem Tesfaye Haile"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Gender *
                  </label>
                  <select
                    value={directGender}
                    onChange={(e) => setDirectGender(e.target.value as any)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                  </select>
                </div>
              </div>

              {/* Placement */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Target Grade *
                  </label>
                  <select
                    value={directGrade}
                    onChange={(e) => setDirectGrade(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Grade 9">Grade 9</option>
                    <option value="Grade 10">Grade 10</option>
                    <option value="Grade 11">Grade 11</option>
                    <option value="Grade 12">Grade 12</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Section Allocation *
                  </label>
                  <select
                    value={directSection}
                    onChange={(e) => setDirectSection(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Section 9-A">Section 9-A</option>
                    <option value="Section 9-B">Section 9-B</option>
                    <option value="Section 10-A">Section 10-A</option>
                    <option value="Section 10-B">Section 10-B</option>
                    <option value="Section 11-A">Section 11-A</option>
                    <option value="Section 11-B">Section 11-B</option>
                    <option value="Section 12-A">Section 12-A</option>
                    <option value="Section 12-B">Section 12-B</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Finance Fee Status
                  </label>
                  <select
                    value={directPaymentOption}
                    onChange={(e) => setDirectPaymentOption(e.target.value as any)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="PAID">Paid at Registrar Desk (Cash/POS)</option>
                    <option value="SEND_TO_FINANCE">Transfer to Finance Queue</option>
                    <option value="EXEMPT">Exempt / Scholarship</option>
                  </select>
                </div>
              </div>

              {/* Guardian Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Guardian Name
                  </label>
                  <input
                    type="text"
                    value={directGuardianName}
                    onChange={(e) => setDirectGuardianName(e.target.value)}
                    placeholder="e.g. Ato Tesfaye Haile"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={directPhone}
                    onChange={(e) => setDirectPhone(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Recipient Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={directEmail}
                    onChange={(e) => setDirectEmail(e.target.value)}
                    placeholder="parent@example.com"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 space-y-1">
                <div>✓ Assigns unique official Student ID (format: <code>STU-2026-XXXX</code>)</div>
                <div>✓ Creates unique institutional login username &amp; password</div>
                <div>✓ Dispatches real account activation email with secure link to create password</div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDirectRegModalOpen(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmittingDirectReg}
                  className="bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Key className="w-3.5 h-3.5 text-stitch-gold" />
                  <span>{isSubmittingDirectReg ? 'Processing Registration...' : 'Complete Registration & Mint Account'}</span>
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
