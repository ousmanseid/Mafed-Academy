'use client';

import React from 'react';
import { GraduationCap, BookOpen, ShieldCheck, Building, Info } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { Step1Data } from './step1-personal-info';

export interface MinistrySubjectScore {
  subjectName: string;
  score: number | string;
}

export interface Step3AcademicData {
  previousSchoolName: string;
  previousSchoolCity?: string;
  previousSchoolRegion?: string;
  lastGradeCompleted?: string;
  previousGradeCompleted?: string;
  streamPreference: string;
  previousGradeAverage?: string;
  transferReason?: string;
  targetGrade?: string;
  academicYear?: string;
  ministryMarks?: MinistrySubjectScore[];
}

export interface Step3AcademicInfoProps {
  formData?: Partial<Step1Data> & { pathway?: 'New' | 'Transfer' | string };
  targetGrade?: string;
  initialData?: Partial<Step3AcademicData>;
  onNext: (data: Step3AcademicData) => void;
  onBack: () => void;
}

export const Step3AcademicInfo: React.FC<Step3AcademicInfoProps> = ({
  formData,
  targetGrade: targetGradeProp,
  initialData,
  onNext,
  onBack,
}) => {
  const targetGrade = targetGradeProp || formData?.targetGrade || initialData?.targetGrade || 'GRADE_9';
  const gradeNumMatch = targetGrade.match(/\d+/);
  const gradeNumber = gradeNumMatch ? Number(gradeNumMatch[0]) : 9;
  const isTransfer =
    String(formData?.pathway || '').toUpperCase() === 'TRANSFER' || gradeNumber >= 10;
  const isStreamRequired = gradeNumber >= 11;

  const [state, setState] = React.useState<Step3AcademicData>({
    previousSchoolName: initialData?.previousSchoolName || '',
    previousSchoolCity: initialData?.previousSchoolCity || initialData?.previousSchoolRegion || 'Addis Ababa',
    previousSchoolRegion: initialData?.previousSchoolRegion || initialData?.previousSchoolCity || 'Addis Ababa',
    lastGradeCompleted:
      initialData?.lastGradeCompleted ||
      initialData?.previousGradeCompleted ||
      String(Math.max(7, gradeNumber - 1)),
    previousGradeCompleted:
      initialData?.previousGradeCompleted ||
      initialData?.lastGradeCompleted ||
      `Grade ${Math.max(7, gradeNumber - 1)}`,
    streamPreference: initialData?.streamPreference || 'NATURAL_SCIENCE',
    previousGradeAverage: initialData?.previousGradeAverage || '',
    transferReason: initialData?.transferReason || '',
    ministryMarks: initialData?.ministryMarks || [],
  });

  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const validateAndNext = () => {
    const nextErrors: Record<string, string> = {};
    if (isTransfer && (!state.previousSchoolName || state.previousSchoolName.trim().length < 2)) {
      nextErrors.previousSchoolName =
        'Previous school name is required for transfer applicants (Grade 10+).';
    }
    if (isStreamRequired && !state.streamPreference) {
      nextErrors.streamPreference = 'Please select your academic stream for Grades 11–12.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const lastGrade = state.lastGradeCompleted || String(Math.max(7, gradeNumber - 1));
    onNext({
      ...state,
      previousSchoolName: state.previousSchoolName.trim(),
      previousSchoolCity: state.previousSchoolCity?.trim() || '',
      previousSchoolRegion: state.previousSchoolRegion?.trim() || state.previousSchoolCity?.trim() || 'Addis Ababa',
      lastGradeCompleted: lastGrade,
      previousGradeCompleted: `Grade ${lastGrade}`,
      streamPreference: isStreamRequired ? state.streamPreference : 'GENERAL',
      // Examination marks are strictly verified from uploaded documents — never typed manually by applicants
      ministryMarks: [],
    });
  };

  return (
    <Card className="border-slate-200 shadow-sm overflow-hidden bg-white">
      <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#0C3B2E] text-[#D99B26] flex items-center justify-center shrink-0">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold text-[#0C3B2E]">
                Academic Background &amp; Placement Details
              </CardTitle>
              <CardDescription className="text-xs text-slate-600 mt-0.5">
                Step 3 of 5 · Prior School Information &amp; Stream Eligibility
              </CardDescription>
            </div>
          </div>
          <Badge variant="active" size="sm" dot>
            {isTransfer ? 'Transfer (Grade 10+)' : 'New Student Entry'}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#0C3B2E]/5 border border-[#0C3B2E]/15">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#0C3B2E] text-white flex items-center justify-center font-bold text-sm">
              {targetGrade.replace('GRADE_', 'G-')}
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Requested Admission Placement
              </span>
              <span className="text-sm font-bold text-[#0C3B2E]">
                {targetGrade.replace('GRADE_', 'Grade ')} &bull; {formData?.academicYear || initialData?.academicYear || 'Active Year'}
              </span>
            </div>
          </div>
          <Badge variant="active" size="sm" dot>
            Cohort Capacity Open
          </Badge>
        </div>

        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
          <Info className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <p className="font-bold">Official Examination Document Verification Policy</p>
            <p>
              Applicants do <strong>not</strong> manually type Ministry or school examination marks.
              Upload clear scans or PDFs of your official Ministry Grade 8 certificate or prior school
              transcripts in Step 4 so the Admission Office verifies your grades directly.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Building className="h-3.5 w-3.5 text-[#0C3B2E]" />
              Previous / Current School Name {isTransfer ? <span className="text-rose-600">*</span> : '(Optional)'}
            </label>
            <Input
              value={state.previousSchoolName}
              onChange={(e) => setState((prev) => ({ ...prev, previousSchoolName: e.target.value }))}
              placeholder="e.g., St. Joseph Secondary School"
              className="border-slate-300"
            />
            {errors.previousSchoolName && (
              <p className="text-xs text-rose-600 font-medium">{errors.previousSchoolName}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Last Grade Completed
            </label>
            <Select
              value={state.lastGradeCompleted}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                setState((prev) => ({ ...prev, lastGradeCompleted: e.target.value }))
              }
              options={[
                { value: '7', label: 'Grade 7' },
                { value: '8', label: 'Grade 8 (Ministry Exam Completed)' },
                { value: '9', label: 'Grade 9 Completed' },
                { value: '10', label: 'Grade 10 Completed' },
                { value: '11', label: 'Grade 11 Completed' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Previous School City / Subcity
            </label>
            <Input
              value={state.previousSchoolCity || ''}
              onChange={(e) => setState((prev) => ({ ...prev, previousSchoolCity: e.target.value }))}
              placeholder="e.g., Bole, Addis Ababa"
              className="border-slate-300"
            />
          </div>

          {isStreamRequired ? (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-[#0C3B2E]" />
                Senior Secondary Stream <span className="text-rose-600">*</span>
              </label>
              <Select
                value={state.streamPreference}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setState((prev) => ({ ...prev, streamPreference: e.target.value }))
                }
                options={[
                  { value: 'NATURAL_SCIENCE', label: 'Natural Science (STEM)' },
                  { value: 'SOCIAL_SCIENCE', label: 'Social Science (Humanities)' },
                ]}
              />
              {errors.streamPreference && (
                <p className="text-xs text-rose-600 font-medium">{errors.streamPreference}</p>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5 text-xs text-slate-700">
              <ShieldCheck className="h-4 w-4 text-[#0C3B2E] shrink-0" />
              General Secondary Curriculum (No stream specialization required before Grade 11)
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={onBack}>
            Back to Step 2
          </Button>
          <Button
            type="button"
            onClick={validateAndNext}
            className="bg-[#0C3B2E] hover:bg-[#144D3D] text-white"
          >
            Continue to Step 4: Document Upload
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
