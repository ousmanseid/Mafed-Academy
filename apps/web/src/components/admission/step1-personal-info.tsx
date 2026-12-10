'use client';

import React, { useState, useEffect } from 'react';
import {
  User,
  Calendar,
  Mail,
  GraduationCap,
  Sparkles,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Input, Select } from '../ui/input';
import { Button } from '../ui/button';
import { PhoneInput } from '../ui/phone-input';
import { cachedJsonFetch } from '@/lib/client-cache';
import {
  ETHIOPIAN_PHONE_FORMAT_MESSAGE,
  isEnrollmentGradeNumber,
  isValidEmailFormat,
  isValidEthiopianPhone,
} from '@mafed/shared';

export interface Step1Data {
  pathway?: 'New' | 'Transfer';
  // Student core identity fields
  studentFullName: string;
  /** Not collected (registration is English only); kept optional so older readers still type-check. */
  studentFullNameAmharic?: string;
  gender: string;
  dateOfBirth: string;
  /** Required; international form +2519XXXXXXXX / +2517XXXXXXXX. */
  studentPhone: string;
  /** Required; the student's own email (the student account is created with it). */
  studentEmail: string;
  targetGrade: string;
  academicYear: string;

  // Preserved for backwards compatibility
  guardianFullName?: string;
  guardianRelationship?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  guardianNationalId?: string;
  birthCertificateNumber?: string;
  residentialAddress?: string;
}

export interface Step1PersonalInfoProps {
  initialData?: Partial<Step1Data>;
  onNext: (data: Step1Data) => void;
}

const DEFAULT_GRADE_OPTIONS = [
  { value: 'GRADE_9', label: 'Grade 9 (Secondary Foundation)' },
  { value: 'GRADE_10', label: 'Grade 10 (Secondary Foundation)' },
  { value: 'GRADE_11', label: 'Grade 11 (Preparatory Secondary)' },
  { value: 'GRADE_12', label: 'Grade 12 (Preparatory Secondary)' },
];

const DEFAULT_YEAR_OPTIONS = [
  { value: '2026/2027', label: '2026/2027 (2019 E.C.) — Regular Admission' },
];

export const Step1PersonalInfo: React.FC<Step1PersonalInfoProps> = ({
  initialData,
  onNext,
}) => {
  const [formData, setFormData] = useState<Step1Data>({
    pathway:
      initialData?.pathway ||
      (initialData?.targetGrade && /GRADE_1[012]/i.test(initialData.targetGrade)
        ? 'Transfer'
        : 'New'),
    studentFullName: initialData?.studentFullName || '',
    gender: initialData?.gender || 'MALE',
    dateOfBirth: initialData?.dateOfBirth || '',
    studentPhone: initialData?.studentPhone || '',
    studentEmail: initialData?.studentEmail || '',
    targetGrade: initialData?.targetGrade || 'GRADE_9',
    academicYear: initialData?.academicYear || '2026/2027',

    guardianFullName: initialData?.guardianFullName || '',
    guardianRelationship: initialData?.guardianRelationship || 'FATHER',
    guardianPhone: initialData?.guardianPhone || '',
    guardianEmail: initialData?.guardianEmail || '',
    guardianNationalId: initialData?.guardianNationalId || '',
    birthCertificateNumber: initialData?.birthCertificateNumber || '',
    residentialAddress: initialData?.residentialAddress || '',
  });

  const [gradeOptions, setGradeOptions] = useState(DEFAULT_GRADE_OPTIONS);
  const [yearOptions, setYearOptions] = useState(DEFAULT_YEAR_OPTIONS);

  useEffect(() => {
    let active = true;
    Promise.all([
      cachedJsonFetch<any>('/api/v1/academics/grades', { ttlMs: 60_000 })
        .then((r) => (r.ok ? r.data : null))
        .catch(() => null),
      cachedJsonFetch<any>('/api/v1/academics/years', { ttlMs: 60_000 })
        .then((r) => (r.ok ? r.data : null))
        .catch(() => null),
    ]).then(([gradesRes, yearsRes]) => {
      if (!active) return;
      const gList = Array.isArray(gradesRes?.data)
        ? gradesRes.data
        : Array.isArray(gradesRes)
        ? gradesRes
        : [];
      if (gList.length > 0) {
        // High school only: Grades 9–12 are the only admission grades.
        const mappedGrades = gList
          .filter((g: any) => g.isActive !== false && isEnrollmentGradeNumber(Number(g.gradeNumber)))
          .sort((a: any, b: any) => Number(a.gradeNumber) - Number(b.gradeNumber))
          .map((g: any) => ({
            value: `GRADE_${g.gradeNumber}`,
            label: `${g.name || `Grade ${g.gradeNumber}`}${g.level ? ` (${g.level})` : ''}`,
          }));
        if (mappedGrades.length > 0) {
          setGradeOptions(mappedGrades);
        }
      }

      const yList = Array.isArray(yearsRes?.data)
        ? yearsRes.data
        : Array.isArray(yearsRes)
        ? yearsRes
        : [];
      if (yList.length > 0) {
        const mappedYears = yList
          .filter((y: any) => y.status !== 'Closed' && y.status !== 'Archived')
          .map((y: any) => ({
            value: y.name,
            label: y.isCurrent ? `${y.name} — Current Active Year` : y.name,
          }));
        if (mappedYears.length > 0) {
          setYearOptions(mappedYears);
          const currentYear = yList.find((y: any) => y.isCurrent);
          if (currentYear && !initialData?.academicYear) {
            setFormData((prev) => ({ ...prev, academicYear: currentYear.name }));
          }
        }
      }
    });
    return () => {
      active = false;
    };
  }, [initialData?.academicYear]);

  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = (): boolean => {
    const errs: Record<string, string> = {};

    if (!formData.studentFullName.trim()) {
      errs.studentFullName = 'Student full legal name is required (as in official school records).';
    } else if (formData.studentFullName.trim().split(/\s+/).length < 2) {
      errs.studentFullName = 'Please provide both first and father/family name.';
    }

    if (!formData.dateOfBirth) {
      errs.dateOfBirth = 'Date of birth is required.';
    } else {
      const birthDate = new Date(formData.dateOfBirth);
      const today = new Date();
      const age = today.getFullYear() - birthDate.getFullYear();
      if (isNaN(birthDate.getTime()) || age < 12 || age > 25) {
        errs.dateOfBirth = 'Please enter a valid secondary school student birth date (ages 13–22).';
      }
    }

    if (!formData.gender) {
      errs.gender = 'Gender selection is required.';
    }

    if (!formData.targetGrade) {
      errs.targetGrade = 'Please select requested admission grade.';
    }

    if (!formData.academicYear) {
      errs.academicYear = 'Academic year is required.';
    }

    if (!formData.studentEmail.trim()) {
      errs.studentEmail = "The student's email address is required.";
    } else if (!isValidEmailFormat(formData.studentEmail)) {
      errs.studentEmail = 'Enter a valid email address (e.g. name@example.com).';
    }

    if (!formData.studentPhone) {
      errs.studentPhone = "The student's phone number is required.";
    } else if (!isValidEthiopianPhone(formData.studentPhone)) {
      errs.studentPhone = ETHIOPIAN_PHONE_FORMAT_MESSAGE;
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validate()) {
      onNext(formData);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Card className="border border-slate-200/80 shadow-md">
        <CardHeader className="border-b border-slate-100 bg-[#FAF9F6]/60 pb-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B07D4F]">
                Step 1 of 5
              </span>
              <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-[#0B1843] mt-1">
                Student Identification &amp; Enrollment Level
              </CardTitle>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B1843]/5 border border-[#0B1843]/15 text-[#0B1843] text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
              <span>Official Record</span>
            </div>
          </div>
          <CardDescription className="text-slate-500 text-xs sm:text-sm mt-1">
            Provide the candidate student's legal name, birth information, and requested grade level for enrollment.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Candidate Legal Name */}
          <div className="grid grid-cols-1 gap-5">
            <Input
              label="Student Full Legal Name (English)"
              placeholder="e.g. Hermela Dawit Mengistu"
              required
              value={formData.studentFullName}
              onChange={(e) => setFormData({ ...formData, studentFullName: e.target.value })}
              errorMessage={errors.studentFullName}
              leftIcon={<User className="w-4 h-4 text-slate-400" />}
              helperText="Enter as shown on official ministry examination and birth records."
            />

          </div>

          {/* Demographics: Date of Birth & Gender */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Input
              label="Date of Birth"
              type="date"
              required
              value={formData.dateOfBirth}
              onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
              errorMessage={errors.dateOfBirth}
              leftIcon={<Calendar className="w-4 h-4 text-slate-400" />}
              helperText="Candidate must meet Ministry grade age requirements."
            />

            <Select
              label="Gender"
              required
              value={formData.gender}
              onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
              options={[
                { value: 'MALE', label: 'Male' },
                { value: 'FEMALE', label: 'Female' },
              ]}
              helperText="Required for Ministry demographic records."
            />
          </div>

          {/* Application Pathway Selection */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 text-[#0B1843]" />
                Admission Pathway
              </span>
              <span className="text-[11px] text-slate-500">
                Select whether candidate is new to MAFED or transferring in Grade 10+
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  setFormData((prev) => ({
                    ...prev,
                    pathway: 'New',
                    targetGrade:
                      prev.targetGrade === 'GRADE_10' ||
                      prev.targetGrade === 'GRADE_11' ||
                      prev.targetGrade === 'GRADE_12'
                        ? 'GRADE_9'
                        : prev.targetGrade,
                  }))
                }
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  formData.pathway !== 'Transfer'
                    ? 'border-[#0B1843] bg-[#0B1843]/5 ring-1 ring-[#0B1843]'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="text-xs font-bold text-[#0B1843] block">
                  New Student Entrant
                </span>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  Never studied at MAFED Academy (requires Ministry Grade 8 result)
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setFormData((prev) => ({
                    ...prev,
                    pathway: 'Transfer',
                    targetGrade: prev.targetGrade === 'GRADE_9' ? 'GRADE_10' : prev.targetGrade,
                  }))
                }
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  formData.pathway === 'Transfer'
                    ? 'border-[#0B1843] bg-[#0B1843]/5 ring-1 ring-[#0B1843]'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="text-xs font-bold text-[#0B1843] block">
                  Transfer Student (Grade 10 &amp; Above)
                </span>
                <span className="text-[11px] text-slate-500 block mt-0.5">
                  Requires Ministry Grade 8 result, previous school transcripts &amp; clearance
                </span>
              </button>
            </div>
          </div>

          {/* Target Grade and Academic Year */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <Select
              label="Requested Grade Level"
              required
              value={formData.targetGrade}
              onChange={(e) => {
                const gradeVal = e.target.value;
                setFormData({
                  ...formData,
                  targetGrade: gradeVal,
                  pathway: /GRADE_1[012]/i.test(gradeVal) ? formData.pathway || 'Transfer' : formData.pathway,
                });
              }}
              options={gradeOptions}
              helperText="All new Grade 9 entrants must present a Grade 8 Ministry Result."
            />

            <Select
              label="Academic Year"
              required
              value={formData.academicYear}
              onChange={(e) => setFormData({ ...formData, academicYear: e.target.value })}
              options={yearOptions}
              helperText="Current active enrollment cohort."
            />
          </div>

          {/* Student Contact (required) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <Input
              label="Student Email Address"
              type="email"
              required
              placeholder="student@example.com"
              value={formData.studentEmail}
              onChange={(e) => setFormData({ ...formData, studentEmail: e.target.value })}
              errorMessage={errors.studentEmail}
              leftIcon={<Mail className="w-4 h-4 text-slate-400" />}
              helperText="The student's own email (not the parent's): the student portal account is created with it."
            />

            <PhoneInput
              label="Student Phone Number"
              required
              value={formData.studentPhone}
              onChange={(value) => setFormData({ ...formData, studentPhone: value })}
              errorMessage={errors.studentPhone}
              helperText="Ethiopian mobile number (starts with 9 or 7)."
            />
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-end p-6 bg-slate-50/60 border-t border-slate-100">
          <Button
            type="submit"
            variant="primary"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
            className="w-full sm:w-auto px-7 py-3 bg-[#0B1843] hover:bg-[#07102E] text-white shadow-sm font-semibold rounded-xl"
          >
            Continue to Step 2: Parent / Guardian
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
