'use client';

import { GradeCoursePickerCell } from './history-course-picker';
import React, { useState, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Key,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  CurriculumItemDto,
  GuardianDirectoryRow,
  ReadyApplicationRow,
  RegistrarStudentRow,
  extractApiError,
} from './types';
import { CourseSelector } from './course-selector';
import { PhoneInput } from '@/components/ui/phone-input';
import { ETHIOPIAN_PHONE_FORMAT_MESSAGE, isEnrollmentGradeNumber, isValidEthiopianPhone } from '@mafed/shared';

/** Application relationship codes (FATHER, LEGAL_GUARDIAN, ...) as the Registrar's relationship options. */
function relationshipOption(raw?: string | null): string {
  const v = String(raw || '').trim().toUpperCase();
  if (v === 'FATHER') return 'Father';
  if (v === 'MOTHER') return 'Mother';
  if (v.includes('LEGAL')) return 'LegalGuardian';
  if (v === 'OTHER') return 'Other';
  return 'Father';
}

interface HistoricalRecordBlock {
  academicYear: string;
  gradeLevel: string;
  schoolName: string;
  termName: 'Semester 1' | 'Semester 2' | 'Ministry Examination';
  /** Grade 8 Ministry examination: one score out of 100 (no per-subject marks). */
  ministryScore?: number | '';
  /** Each subject is a MAFED course of that grade chosen from course storage (subjectId), never typed. */
  subjects: Array<{ subjectId: string; subjectName: string; score: number | ''; maxMarks: number }>;
}

/**
 * Drops blank rows (never sent as zeros). The Grade 8 Ministry examination is one score out of 100 and
 * at most one per student; Grade 8 is never a school report card.
 */
function prepareHistoricalRecords(records: HistoricalRecordBlock[]) {
  const ministry = records.filter((r) => r.termName === 'Ministry Examination');
  if (ministry.length > 1) {
    throw new Error('Record the Grade 8 Ministry examination result once.');
  }
  for (const r of ministry) {
    const v = r.ministryScore;
    if (v === '' || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > 100) {
      throw new Error('Enter the Grade 8 Ministry examination result: one score between 0 and 100.');
    }
  }
  if (records.some((r) => r.termName !== 'Ministry Examination' && /^\s*(grade\s*)?8\s*$/i.test(r.gradeLevel))) {
    throw new Error('Grade 8 is recorded as the Ministry examination result, not as a school report card.');
  }
  for (const r of records) {
    if (r.termName === 'Ministry Examination') continue;
    const unlinked = r.subjects.find((sub) => !sub.subjectId && (sub.subjectName.trim() || sub.score !== ''));
    if (unlinked) throw new Error('Select each previous subject from the registered courses of that grade.');
  }
  const cleaned = records
    .map((r) => {
      const isMinistry = r.termName === 'Ministry Examination';
      return {
        academicYear: r.academicYear.trim(),
        schoolName: r.schoolName.trim(),
        termName: r.termName,
        gradeLevel: isMinistry ? 'Grade 8' : r.gradeLevel.trim(),
        sourceType: isMinistry ? 'MinistryExam' : 'TransferHistorical',
        ...(isMinistry ? { ministryScore: Number(r.ministryScore) } : {}),
        subjects: isMinistry
          ? []
          : r.subjects
              .filter((sub) => sub.subjectId && sub.score !== '')
              .map((sub) => ({ ...sub, subjectName: sub.subjectName.trim(), score: Number(sub.score) })),
      };
    })
    .filter((r) => r.sourceType === 'MinistryExam' || r.subjects.length > 0);
  const incomplete = cleaned.find((r) => !r.academicYear || !r.schoolName || !r.gradeLevel);
  if (incomplete) {
    throw new Error('Each previous record needs its academic year, grade and issuing school.');
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

interface EnrollmentRegistrationModalProps {
  mode: 'APPLICANT' | 'DIRECT';
  applicant?: ReadyApplicationRow | null;
  existingStudents: RegistrarStudentRow[];
  years: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  curricula: CurriculumItemDto[];
  onClose: () => void;
  onSuccess: (result: {
    studentId: string;
    username: string;
    fullName: string;
    grade: string;
    section: string;
    recipientEmail: string;
    accountStatus: string;
    accountManagementMode?: string;
    emailSent: boolean;
    emailStatus: string;
    emailError?: string;
    registrationStatus?: string;
    accountProvisioningStatus?: string;
    credentialsDeliveryStatus?: string;
    studentActivationStatus?: string;
    guardianResult?: any;
  }) => void;
}

export function EnrollmentRegistrationModal({
  mode,
  applicant,
  existingStudents,
  years,
  grades: allGrades,
  sections,
  streams,
  curricula,
  onClose,
  onSuccess,
}: EnrollmentRegistrationModalProps) {
  // High school only: students are registered into Grades 9–12.
  const grades = allGrades.filter((g) => isEnrollmentGradeNumber(Number(g.gradeNumber)));
  const defaultYear = years.find((y) => y.isCurrent) || years[0];
  const matchedAppGrade = grades.find(
    (g) => g.id === applicant?.targetGradeId || g.name.toLowerCase() === (applicant?.gradeLevel || '').toLowerCase(),
  );
  const defaultGrade = matchedAppGrade || grades.find((g) => g.gradeNumber === 9) || grades[0];

  const [academicYearId, setAcademicYearId] = useState(defaultYear?.id || '');
  const [gradeId, setGradeId] = useState(defaultGrade?.id || '');
  const [streamId, setStreamId] = useState(applicant?.targetStreamId || '');
  const [sectionId, setSectionId] = useState('');

  // Direct Registration Identity Fields
  const [directStudentType, setDirectStudentType] = useState<'NEW' | 'EXISTING'>('NEW');
  const [existingStudentId, setExistingStudentId] = useState('');
  const [fullName, setFullName] = useState(applicant?.studentName || '');
  const [email, setEmail] = useState(applicant?.email || '');
  const [phone, setPhone] = useState(applicant?.phone || '');
  const [gender, setGender] = useState(applicant?.gender || 'Male');
  const [dateOfBirth, setDateOfBirth] = useState(applicant?.dateOfBirth || '2010-01-01');
  const [pathway, setPathway] = useState(applicant?.pathway || 'New');

  const activeGrade = grades.find((g) => g.id === gradeId);
  const filteredSections = useMemo(
    () =>
      sections.filter(
        (s) =>
          s.isActive &&
          (!academicYearId || s.academicYearId === academicYearId) &&
          (!gradeId || s.gradeId === gradeId),
      ),
    [sections, academicYearId, gradeId],
  );

  // Courses come from the grade course catalog of the chosen year, grade and stream (CourseSelector).
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);

  // Transfer Historical Numerical Academic Records (Semester 1 & Semester 2)
  const [historicalRecords, setHistoricalRecords] = useState<HistoricalRecordBlock[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Account and Guardian Relationship (Self | Guardian)
  const [accountManagementMode, setAccountManagementMode] = useState<'' | 'Self' | 'Guardian'>('');
  const [guardianMode, setGuardianMode] = useState<'NEW' | 'EXISTING'>('NEW');
  const [availableGuardians, setAvailableGuardians] = useState<GuardianDirectoryRow[]>([]);
  const [selectedGuardianId, setSelectedGuardianId] = useState('');
  const [guardianFullName, setGuardianFullName] = useState(applicant?.parentContact?.guardianFullName || '');
  const [guardianEmail, setGuardianEmail] = useState(applicant?.parentContact?.guardianEmail || '');
  const [guardianPhone, setGuardianPhone] = useState(applicant?.parentContact?.guardianPhone || '');
  const [guardianRelationship, setGuardianRelationship] = useState(
    relationshipOption(applicant?.parentContact?.guardianRelationship),
  );
  /** Guardian named on the public application (with uploaded ID document): linked automatically when none is entered. */
  const applicationGuardian =
    mode === 'APPLICANT' && applicant?.parentContact?.guardianEmail ? applicant.parentContact : null;
  const [guardianNationalId, setGuardianNationalId] = useState('');
  const [guardianAddress, setGuardianAddress] = useState('');
  const [guardianIsPrimary, setGuardianIsPrimary] = useState(true);
  const [guardianVerifyNow, setGuardianVerifyNow] = useState(false);
  const [guardianDocFileId, setGuardianDocFileId] = useState('');
  const [guardianDocName, setGuardianDocName] = useState('');
  const [uploadingGuardianDoc, setUploadingGuardianDoc] = useState(false);

  React.useEffect(() => {
    if (accountManagementMode !== 'Guardian' || availableGuardians.length > 0) return;
    // Picker of existing guardians: newest 1,000 (the API caps lists; the guardians page has full search).
    fetch('/api/v1/registrar/guardians?limit=1000', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.success && Array.isArray(j.guardians)) {
          setAvailableGuardians(j.guardians);
        }
      })
      .catch(() => {});
  }, [accountManagementMode, availableGuardians.length]);

  const handleGuardianDocUpload = async (file: File) => {
    setUploadingGuardianDoc(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('File read error'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/v1/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fileDataUrl: dataUrl,
          mimeType: file.type || 'application/pdf',
          originalName: file.name,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.id) {
        setGuardianDocFileId(json.id);
        setGuardianDocName(json.fileName || file.name);
      } else {
        setErrorMsg(extractApiError(json, 'Could not upload supporting guardian legal document.'));
      }
    } finally {
      setUploadingGuardianDoc(false);
    }
  };

  const addHistoricalTerm = () => {
    setHistoricalRecords((prev) => [
      ...prev,
      {
        academicYear: '',
        gradeLevel: '',
        schoolName: applicant?.previousSchool || '',
        termName: prev.some((r) => r.termName === 'Ministry Examination') ? 'Semester 1' : 'Ministry Examination',
        ministryScore: '',
        subjects: [{ subjectId: '', subjectName: '', score: '', maxMarks: 100 }],
      },
    ]);
  };

  const handleExistingPick = (id: string) => {
    setExistingStudentId(id);
    const st = existingStudents.find((s) => s.id === id);
    if (st) {
      setFullName(st.fullName);
      setEmail(st.email);
      setPhone(st.phone);
      setGender(st.gender || 'Male');
      setPathway('Returning');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (mode === 'DIRECT' && directStudentType === 'NEW' && (!fullName.trim() || !email.trim())) {
      setErrorMsg('Student full name and email are required to dispatch portal login credentials.');
      return;
    }
    if (mode === 'DIRECT' && directStudentType === 'NEW' && !isValidEthiopianPhone(phone)) {
      setErrorMsg(`Student phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
      return;
    }

    if ((mode === 'APPLICANT' || directStudentType === 'NEW') && !accountManagementMode) {
      setErrorMsg(
        'Please select either Self or Guardian under "Account and Guardian Relationship" before completing registration.',
      );
      return;
    }

    let guardianPayload: Record<string, any> | undefined;
    if (accountManagementMode === 'Guardian') {
      if (guardianMode === 'EXISTING') {
        const picked = availableGuardians.find((g) => g.id === selectedGuardianId);
        if (!picked) {
          setErrorMsg('Please select an existing guardian or switch to Create New Guardian.');
          return;
        }
        guardianPayload = {
          guardianId: picked.id,
          fullName: picked.fullName,
          email: picked.email,
          phone: picked.phone,
          relationshipType: guardianRelationship,
          nationalId: picked.nationalId || guardianNationalId || undefined,
          address: picked.address || guardianAddress || undefined,
          isPrimary: guardianIsPrimary,
          verifyImmediately: guardianVerifyNow,
          legalDocumentFileId: guardianDocFileId || undefined,
        };
      } else {
        if (!guardianFullName.trim() || !guardianEmail.trim() || !guardianPhone.trim()) {
          setErrorMsg('Guardian full name, email address, and phone number are required.');
          return;
        }
        if (guardianEmail.trim().toLowerCase() === email.trim().toLowerCase()) {
          setErrorMsg('Guardian email must be distinct from the student email.');
          return;
        }
        if (!isValidEthiopianPhone(guardianPhone)) {
          setErrorMsg(`Guardian phone: ${ETHIOPIAN_PHONE_FORMAT_MESSAGE}`);
          return;
        }
        guardianPayload = {
          fullName: guardianFullName.trim(),
          email: guardianEmail.trim().toLowerCase(),
          phone: guardianPhone,
          relationshipType: guardianRelationship,
          nationalId: guardianNationalId.trim() || undefined,
          address: guardianAddress.trim() || undefined,
          isPrimary: guardianIsPrimary,
          verifyImmediately: guardianVerifyNow,
          legalDocumentFileId: guardianDocFileId || undefined,
        };
      }
    }

    const chosenSection =
      filteredSections.find((s) => s.id === sectionId) || filteredSections[0];
    if (mode === 'APPLICANT' && !chosenSection) {
      setErrorMsg('An active section is required to complete the student registration.');
      return;
    }

    let preparedHistory: ReturnType<typeof prepareHistoricalRecords>;
    try {
      preparedHistory = prepareHistoricalRecords(historicalRecords);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Previous academic records are incomplete.');
      return;
    }

    setIsSubmitting(true);
    try {
      const url =
        mode === 'APPLICANT'
          ? '/api/v1/registrar/enrollments'
          : '/api/v1/registrar/direct-registration';

      const payload: Record<string, any> =
        mode === 'APPLICANT'
          ? {
              applicationNumber: applicant?.applicationNumber,
              academicYearId,
              gradeId,
              sectionId: chosenSection?.id,
              streamId: activeGrade?.requiresStream ? streamId || undefined : undefined,
              subjectIds: selectedSubjectIds,
              accountManagementMode: accountManagementMode || 'Self',
              guardian: guardianPayload,
              historicalRecords: preparedHistory,
            }
          : {
              existingStudentId: directStudentType === 'EXISTING' ? existingStudentId : undefined,
              fullName: fullName.trim(),
              email: email.trim().toLowerCase(),
              phone: phone.trim(),
              gender,
              dateOfBirth,
              academicYearId,
              gradeId,
              gradeLevel: activeGrade?.name || 'Grade 9',
              sectionId: chosenSection?.id,
              streamId: activeGrade?.requiresStream ? streamId || undefined : undefined,
              pathway,
              subjectIds: selectedSubjectIds,
              accountManagementMode: accountManagementMode || undefined,
              guardian: guardianPayload,
              historicalRecords: preparedHistory,
            };

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) {
        setErrorMsg(extractApiError(data, 'Registration failed'));
        return;
      }

      const rec = data.data || data;
      onSuccess({
        studentId: rec.studentCode || rec.studentMaster?.studentId || '',
        username: rec.username || '',
        fullName: rec.fullName || fullName,
        grade: activeGrade?.name || applicant?.gradeLevel || '',
        section: chosenSection?.name || 'Assigned Section',
        recipientEmail: rec.email || email,
        accountStatus: rec.accountStatus || 'Active',
        accountManagementMode: data.accountManagementMode || accountManagementMode || 'Self',
        emailSent: Boolean(data.emailSent ?? rec.emailSent),
        emailStatus:
          data.credentialsDeliveryStatus ||
          data.emailStatus ||
          rec.credentialsDeliveryStatus ||
          rec.emailStatus ||
          'Delivery Status Unknown',
        emailError: data.emailError || rec.emailError,
        registrationStatus: data.registrationStatus || rec.registrationStatus,
        accountProvisioningStatus:
          data.accountProvisioningStatus || rec.accountProvisioningStatus,
        credentialsDeliveryStatus:
          data.credentialsDeliveryStatus || rec.credentialsDeliveryStatus,
        studentActivationStatus: data.studentActivationStatus || rec.studentActivationStatus,
        guardianResult: data.guardianResult || null,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Network error completing registration');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B1843]">
              {mode === 'APPLICANT'
                ? `Official Matriculation · ${applicant?.applicationNumber}`
                : 'Registrar Direct Student Registration'}
            </span>
            <h3 className="text-lg font-bold text-slate-900 font-serif">
              {mode === 'APPLICANT'
                ? `Complete Enrollment: ${applicant?.studentName}`
                : 'Register New or Existing Student'}
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {mode === 'DIRECT' && (
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDirectStudentType('NEW')}
                  className={`px-3 py-1.5 rounded-lg font-bold ${
                    directStudentType === 'NEW' ? 'bg-[#0B1843] text-white' : 'bg-white border border-slate-300'
                  }`}
                >
                  New Student
                </button>
                <button
                  type="button"
                  onClick={() => setDirectStudentType('EXISTING')}
                  className={`px-3 py-1.5 rounded-lg font-bold ${
                    directStudentType === 'EXISTING' ? 'bg-[#0B1843] text-white' : 'bg-white border border-slate-300'
                  }`}
                >
                  Existing Student in Registry
                </button>
              </div>

              {directStudentType === 'EXISTING' ? (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Select Existing Student</label>
                  <select
                    required
                    value={existingStudentId}
                    onChange={(e) => handleExistingPick(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="">-- Choose Student --</option>
                    {existingStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.studentCode} — {s.fullName} ({s.lifecycleStatus})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold block mb-1">Full Legal Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Abebe Kebede"
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Portal Credentials Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@domain.com"
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold block mb-1">Phone</label>
                    <PhoneInput size="sm" value={phone} onChange={setPhone} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-bold block mb-1">Gender</label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold block mb-1">DOB</label>
                      <input
                        type="date"
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Academic Placement */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-white border border-slate-200">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Academic Year</label>
              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isCurrent ? '(Current)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Assigned Grade</label>
              <select
                value={gradeId}
                onChange={(e) => {
                  setGradeId(e.target.value);
                  setSectionId('');
                }}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Assigned Class Section</label>
              <select
                value={sectionId || filteredSections[0]?.id || ''}
                onChange={(e) => setSectionId(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                {filteredSections.length === 0 ? (
                  <option value="">Auto-assign active section</option>
                ) : (
                  filteredSections.map((s) => (
                    <option key={s.id} value={s.id} disabled={s.occupied >= s.capacity}>
                      {s.name} ({s.occupied}/{s.capacity} occupied)
                    </option>
                  ))
                )}
              </select>
            </div>
            {activeGrade?.requiresStream && (
              <div>
                <label className="font-bold text-slate-700 block mb-1">Stream Specialization</label>
                <select
                  value={streamId}
                  onChange={(e) => setStreamId(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">-- Select Stream --</option>
                  {streams.map((st) => (
                    <option key={st.id} value={st.id}>{st.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Courses / Subjects Registration: from the grade course catalog (dropdown), never typed. */}
          <CourseSelector
            curricula={curricula}
            academicYearId={academicYearId}
            gradeId={gradeId}
            streamId={streamId}
            requiresStream={!!activeGrade?.requiresStream}
            selected={selectedSubjectIds}
            onChange={setSelectedSubjectIds}
          />

          {/* Transfer / Prior Multi-Year Numerical Records */}
          <div className="p-4 rounded-xl bg-purple-50/50 border border-purple-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-bold text-purple-950 block">
                  Previous School Multi-Year Numerical Academic Records (Optional / Transfer Grade 10+)
                </span>
                <span className="text-[11px] text-purple-800">
                  Enter Semester 1 &amp; Semester 2 numerical scores directly (no letter grades or GPA).
                </span>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={addHistoricalTerm}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Prior Semester
              </Button>
            </div>

            {historicalRecords.map((rec, rIdx) => (
              <div key={rIdx} className="p-3 bg-white rounded-xl border border-purple-200 space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={rec.academicYear}
                    onChange={(e) =>
                      setHistoricalRecords((prev) =>
                        prev.map((row, idx) =>
                          idx === rIdx ? { ...row, academicYear: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder="Year e.g. 2025/2026"
                    className="p-1.5 rounded border"
                  />
                  <select
                    value={rec.termName === 'Ministry Examination' ? 'Grade 8' : rec.gradeLevel}
                    disabled={rec.termName === 'Ministry Examination'}
                    aria-label="Grade of the previous record"
                    onChange={(e) =>
                      setHistoricalRecords((prev) =>
                        prev.map((row, idx) =>
                          // A different grade has different courses: the chosen courses are cleared.
                          idx === rIdx
                            ? { ...row, gradeLevel: e.target.value, subjects: row.subjects.map((s) => ({ ...s, subjectId: '', subjectName: '' })) }
                            : row,
                        ),
                      )
                    }
                    className="p-1.5 rounded border bg-white"
                  >
                    {rec.termName === 'Ministry Examination' ? (
                      <option value="Grade 8">Grade 8</option>
                    ) : (
                      <>
                        <option value="">Grade…</option>
                        <option value="Grade 9">Grade 9</option>
                        <option value="Grade 10">Grade 10</option>
                        <option value="Grade 11">Grade 11</option>
                      </>
                    )}
                  </select>
                  <select
                    value={rec.termName}
                    onChange={(e) =>
                      setHistoricalRecords((prev) =>
                        prev.map((row, idx) =>
                          idx === rIdx ? { ...row, termName: e.target.value as any } : row,
                        ),
                      )
                    }
                    className="p-1.5 rounded border bg-white"
                  >
                    <option
                      value="Ministry Examination"
                      disabled={historicalRecords.some((r, i) => i !== rIdx && r.termName === 'Ministry Examination')}
                    >
                      Grade 8 Ministry examination (one score)
                    </option>
                    <option value="Semester 1">Semester 1</option>
                    <option value="Semester 2">Semester 2</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setHistoricalRecords((p) => p.filter((_, i) => i !== rIdx))}
                    className="text-rose-600 text-xs font-bold flex items-center justify-end gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove Term
                  </button>
                </div>

                {rec.termName === 'Ministry Examination' ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-600">Ministry examination result</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      aria-label="Grade 8 Ministry examination score"
                      value={rec.ministryScore ?? ''}
                      onChange={(e) =>
                        setHistoricalRecords((prev) =>
                          prev.map((row, idx) =>
                            idx === rIdx ? { ...row, ministryScore: e.target.value === '' ? '' : Number(e.target.value) } : row,
                          ),
                        )
                      }
                      placeholder="Score"
                      className="w-24 p-1.5 rounded border font-mono"
                    />
                    <span className="font-mono font-bold text-slate-500">/ 100</span>
                  </div>
                ) : (
                <div className="space-y-1.5">
                  {rec.subjects.map((sub, sIdx) => (
                    <div key={sIdx} className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <GradeCoursePickerCell
                          gradeLevel={rec.gradeLevel}
                          value={sub.subjectId}
                          takenIds={new Set(rec.subjects.map((x) => x.subjectId).filter(Boolean))}
                          label={`Previous course ${sIdx + 1}`}
                          onChange={(c) =>
                            setHistoricalRecords((prev) =>
                              prev.map((row, idx) =>
                                idx === rIdx
                                  ? {
                                      ...row,
                                      subjects: row.subjects.map((s, si) =>
                                        si === sIdx ? { ...s, subjectId: c?.id ?? '', subjectName: c?.name ?? '' } : s,
                                      ),
                                    }
                                  : row,
                              ),
                            )
                          }
                        />
                      </div>
                      <input
                        type="number"
                        value={sub.score}
                        onChange={(e) =>
                          setHistoricalRecords((prev) =>
                            prev.map((row, idx) =>
                              idx === rIdx
                                ? {
                                    ...row,
                                    subjects: row.subjects.map((s, si) =>
                                      si === sIdx ? { ...s, score: e.target.value === '' ? '' : Number(e.target.value) } : s,
                                    ),
                                  }
                                : row,
                            ),
                          )
                        }
                        placeholder="Score"
                        className="w-20 p-1.5 rounded border font-mono"
                      />
                      <span className="text-slate-400">/</span>
                      <input
                        type="number"
                        value={sub.maxMarks}
                        onChange={(e) =>
                          setHistoricalRecords((prev) =>
                            prev.map((row, idx) =>
                              idx === rIdx
                                ? {
                                    ...row,
                                    subjects: row.subjects.map((s, si) =>
                                      si === sIdx ? { ...s, maxMarks: Number(e.target.value) } : s,
                                    ),
                                  }
                                : row,
                            ),
                          )
                        }
                        placeholder="Max"
                        className="w-20 p-1.5 rounded border font-mono"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setHistoricalRecords((prev) =>
                        prev.map((row, idx) =>
                          idx === rIdx
                            ? {
                                ...row,
                                subjects: [...row.subjects, { subjectId: '', subjectName: '', score: '', maxMarks: 100 }],
                              }
                            : row,
                        ),
                      )
                    }
                    className="text-[11px] font-bold text-[#0B1843] hover:underline"
                  >
                    + Add Course Score
                  </button>
                </div>
                )}
              </div>
            ))}
          </div>

          {/* Account and Guardian Relationship (Self | Guardian) */}
          <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-3">
            <div>
              <span className="font-bold text-slate-900 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
                Account and Guardian Relationship
              </span>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Required: Choose whether the student manages their own portal independently or requires an independent Guardian account with email activation.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-start gap-2.5 ${
                  accountManagementMode === 'Self'
                    ? 'border-[#0B1843] bg-[#F2F4FA] ring-1 ring-[#0B1843]'
                    : 'border-slate-300 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="accountManagementMode"
                  value="Self"
                  checked={accountManagementMode === 'Self'}
                  onChange={() => setAccountManagementMode('Self')}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-slate-900 block">1. Self</span>
                  <span className="text-[11px] text-slate-600">
                    Student manages their own account with emailed credentials &amp; first-login password change.
                    {applicationGuardian
                      ? ' The guardian on the application still receives their own linked parent account invitation.'
                      : ''}
                  </span>
                </div>
              </label>

              <label
                className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-start gap-2.5 ${
                  accountManagementMode === 'Guardian'
                    ? 'border-[#0B1843] bg-[#F2F4FA] ring-1 ring-[#0B1843]'
                    : 'border-slate-300 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="accountManagementMode"
                  value="Guardian"
                  checked={accountManagementMode === 'Guardian'}
                  onChange={() => setAccountManagementMode('Guardian')}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-bold text-slate-900 block">2. Guardian</span>
                  <span className="text-[11px] text-slate-600">
                    Creates or reuses an independent Guardian account, links to this student, and sends guardian email activation.
                  </span>
                </div>
              </label>
            </div>

            {applicationGuardian && (
              <p className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg p-2.5">
                Guardian on the application: <strong>{applicationGuardian.guardianFullName}</strong> ·{' '}
                {applicationGuardian.guardianEmail} · {applicationGuardian.guardianPhone}
                {applicationGuardian.guardianIdDocumentFileId ? ' · ID document uploaded' : ' · no ID document on file'}.
                An existing guardian with the same email or phone is linked instead of creating a duplicate; the guardian
                gets their own activation link to set a password.
              </p>
            )}

            {accountManagementMode === 'Guardian' && (
              <div className="p-3.5 rounded-xl bg-white border border-amber-300 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-[#0B1843]" />
                    Guardian Account &amp; Relationship Details
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGuardianMode('NEW')}
                      className={`px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                        guardianMode === 'NEW' ? 'bg-[#0B1843] text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      New Guardian
                    </button>
                    <button
                      type="button"
                      onClick={() => setGuardianMode('EXISTING')}
                      className={`px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                        guardianMode === 'EXISTING' ? 'bg-[#0B1843] text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      Existing Guardian ({availableGuardians.length})
                    </button>
                  </div>
                </div>

                {guardianMode === 'EXISTING' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="font-bold block mb-1">Select Existing Guardian Account (No Duplicate Created)</label>
                      <select
                        value={selectedGuardianId}
                        onChange={(e) => setSelectedGuardianId(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="">-- Pick Existing Guardian --</option>
                        {availableGuardians.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.fullName} — {g.email} ({g.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Relationship to Student *</label>
                      <select
                        value={guardianRelationship}
                        onChange={(e) => setGuardianRelationship(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="Father">Father</option>
                        <option value="Mother">Mother</option>
                        <option value="LegalGuardian">Legal Guardian</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold block mb-1">Guardian Full Name *</label>
                      <input
                        type="text"
                        required={accountManagementMode === 'Guardian'}
                        value={guardianFullName}
                        onChange={(e) => setGuardianFullName(e.target.value)}
                        placeholder="e.g. Tigist Haile"
                        className="w-full p-2 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Guardian Email Address * (For Activation)</label>
                      <input
                        type="email"
                        required={accountManagementMode === 'Guardian'}
                        value={guardianEmail}
                        onChange={(e) => setGuardianEmail(e.target.value)}
                        placeholder="guardian@example.com"
                        className="w-full p-2 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Guardian Phone Number *</label>
                      <PhoneInput
                        size="sm"
                        required={accountManagementMode === 'Guardian'}
                        value={guardianPhone}
                        onChange={setGuardianPhone}
                      />
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Relationship to Student *</label>
                      <select
                        value={guardianRelationship}
                        onChange={(e) => setGuardianRelationship(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="Father">Father</option>
                        <option value="Mother">Mother</option>
                        <option value="LegalGuardian">Legal Guardian</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold block mb-1">Address (Where Required)</label>
                      <input
                        type="text"
                        value={guardianAddress}
                        onChange={(e) => setGuardianAddress(e.target.value)}
                        placeholder="Subcity, Woreda, House No."
                        className="w-full p-2 rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingGuardianDoc ? 'Uploading...' : 'Attach Legal Document'}</span>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleGuardianDocUpload(f);
                        }}
                      />
                    </label>
                    {guardianDocName && (
                      <span className="text-emerald-700 font-semibold">{guardianDocName}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={guardianIsPrimary}
                        onChange={(e) => setGuardianIsPrimary(e.target.checked)}
                      />
                      <span>Primary Guardian</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={guardianVerifyNow}
                        onChange={(e) => setGuardianVerifyNow(e.target.checked)}
                      />
                      <span>Verify legal documents now</span>
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="bg-[#0B1843] text-white font-bold">
              <Key className="w-3.5 h-3.5 mr-1.5" />
              {isSubmitting ? 'Completing Registration...' : 'Confirm Registration & Email Account'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ExcelImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (summaryMsg: string) => Promise<void>;
}) {
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setIsBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/v1/registrar/import/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ fileDataUrl: dataUrl }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setErrorMsg(extractApiError(json, 'Could not parse Excel file'));
        return;
      }
      setPreviewData(json.data);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!previewData?.rows) return;
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const validRows = (previewData.rows as any[]).filter((r) => !r.errors || r.errors.length === 0);
      const res = await fetch('/api/v1/registrar/import/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ rows: validRows }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setErrorMsg(extractApiError(json, 'Excel import commit failed'));
        return;
      }
      const createdCount = json.data?.importedCount ?? json.data?.created?.length ?? validRows.length;
      await onImported(`Excel migration committed: ${createdCount} students registered and emailed.`);
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-[#0B1843]" />
            <h3 className="text-lg font-bold text-slate-900 font-serif">
              Bulk Student &amp; Historical Record Migration (Excel)
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <div>
            <span className="font-bold text-slate-900 block">Step 1: Download Structured Template (.xlsx)</span>
            <span className="text-slate-500">Includes sample columns for Student, Cohort Placement, and Subject Marks.</span>
          </div>
          <a
            href="/api/v1/registrar/import/template"
            download="mafed-students-import-template.xlsx"
            className="px-3.5 py-2 rounded-lg bg-slate-900 text-white font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Download Template
          </a>
        </div>

        <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-white text-xs space-y-2">
          <label className="font-bold text-slate-800 flex items-center gap-1.5">
            <Upload className="w-4 h-4 text-[#0B1843]" />
            Step 2: Upload Filled Workbook (.xlsx) for Validation Preview
          </label>
          <input
            type="file"
            accept=".xlsx"
            disabled={isBusy}
            onChange={handleFileChange}
            className="w-full text-xs p-2 rounded border border-slate-300"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
            {errorMsg}
          </div>
        )}

        {previewData && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-4 font-bold">
              <span className="text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Valid: {previewData.validCount}
              </span>
              <span className="text-amber-700 inline-flex items-center gap-1">
                <AlertTriangle className="w-4 h-4" /> Errors/Duplicates: {previewData.invalidCount}
              </span>
            </div>

            <div className="overflow-x-auto max-h-64 border rounded-xl">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Row</th>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-3">Email</th>
                    <th className="py-2 px-3">Grade / Section</th>
                    <th className="py-2 px-3">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(previewData.rows || []).map((r: any) => (
                    <tr key={r.rowNumber} className={r.errors?.length ? 'bg-rose-50/50' : ''}>
                      <td className="py-2 px-3 font-mono">{r.rowNumber}</td>
                      <td className="py-2 px-3 font-bold">{r.fullName}</td>
                      <td className="py-2 px-3 font-mono">{r.email}</td>
                      <td className="py-2 px-3">{r.gradeLevel} · {r.sectionName || 'Auto'}</td>
                      <td className="py-2 px-3">
                        {r.errors?.length ? (
                          <span className="text-rose-700 font-semibold">{r.errors.join('; ')}</span>
                        ) : (
                          <span className="text-emerald-700 font-bold">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button
                disabled={isBusy || !previewData.validCount}
                onClick={() => void handleCommit()}
                className="bg-[#0B1843] text-white font-bold"
              >
                {isBusy ? 'Importing...' : `Import ${previewData.validCount} Valid Students`}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
