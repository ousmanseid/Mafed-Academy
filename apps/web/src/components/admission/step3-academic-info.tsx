'use client';

import React from 'react';
import { GraduationCap, BookOpen, ShieldCheck, Building } from 'lucide-react';
import { previousSchoolLevelFor } from '@mafed/shared';
import { PreviousSchoolPicker } from './previous-school-picker';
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
  /** School reference id when picked from the list. */
  previousSchoolReferenceId?: string | null;
  /** True when typed through "My school is not listed" (flagged for Registrar review). */
  previousSchoolUnlisted?: boolean;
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
  /** Receives the current academic details, so going back never loses them. */
  onBack: (data?: Step3AcademicData) => void;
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
  // The grade completed before the requested one: Grade 8 (Ministry examination) for Grade 9, and so on.
  const previousGrade = String(gradeNumber - 1);
  const schoolLevel = previousSchoolLevelFor(gradeNumber);

  const [state, setState] = React.useState<Step3AcademicData>({
    previousSchoolName: initialData?.previousSchoolName || '',
    previousSchoolReferenceId: initialData?.previousSchoolReferenceId ?? null,
    previousSchoolUnlisted: Boolean(initialData?.previousSchoolUnlisted),
    previousSchoolCity: initialData?.previousSchoolCity || initialData?.previousSchoolRegion || 'Addis Ababa',
    previousSchoolRegion: initialData?.previousSchoolRegion || initialData?.previousSchoolCity || 'Addis Ababa',
    lastGradeCompleted: previousGrade,
    previousGradeCompleted: `Grade ${previousGrade}`,
    streamPreference: initialData?.streamPreference || 'NATURAL_SCIENCE',
    previousGradeAverage: initialData?.previousGradeAverage || '',
    transferReason: initialData?.transferReason || '',
    ministryMarks: initialData?.ministryMarks || [],
  });

  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const validateAndNext = () => {
    const nextErrors: Record<string, string> = {};
    if (!state.previousSchoolName || state.previousSchoolName.trim().length < 3) {
      nextErrors.previousSchoolName =
        gradeNumber === 9
          ? 'Choose the primary / junior school where you completed Grade 8, or type it with "My school is not listed".'
          : `Choose the high school where you completed Grade ${previousGrade}, or type it with "My school is not listed".`;
    }
    if (isStreamRequired && !state.streamPreference) {
      nextErrors.streamPreference = 'Please select your academic stream for Grades 11–12.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const lastGrade = previousGrade;
    onNext({
      ...state,
      previousSchoolName: state.previousSchoolName.trim(),
      previousSchoolReferenceId: state.previousSchoolReferenceId || null,
      previousSchoolUnlisted: !state.previousSchoolReferenceId && Boolean(state.previousSchoolUnlisted),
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
            <div className="h-10 w-10 rounded-xl bg-[#0B1843] text-[#DFB478] flex items-center justify-center shrink-0">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold text-[#0B1843]">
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
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#0B1843]/5 border border-[#0B1843]/15">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#0B1843] text-white flex items-center justify-center font-bold text-sm">
              {targetGrade.replace('GRADE_', 'G-')}
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Requested Admission Placement
              </span>
              <span className="text-sm font-bold text-[#0B1843]">
                {targetGrade.replace('GRADE_', 'Grade ')} &bull; {formData?.academicYear || initialData?.academicYear || 'Active Year'}
              </span>
            </div>
          </div>
          <Badge variant="active" size="sm" dot>
            Cohort Capacity Open
          </Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Building className="h-3.5 w-3.5 text-[#0B1843]" />
              {gradeNumber === 9 ? 'Previous Primary / Junior School' : 'Previous High School'}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <PreviousSchoolPicker
              level={schoolLevel}
              required
              value={{
                referenceId: state.previousSchoolReferenceId || null,
                name: state.previousSchoolName,
                unlisted: Boolean(state.previousSchoolUnlisted),
              }}
              onChange={(v) =>
                setState((prev) => ({
                  ...prev,
                  previousSchoolReferenceId: v.referenceId,
                  previousSchoolName: v.name,
                  previousSchoolUnlisted: v.unlisted,
                }))
              }
              errorMessage={errors.previousSchoolName}
            />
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
              disabled
              options={[
                {
                  value: previousGrade,
                  label:
                    previousGrade === '8'
                      ? 'Grade 8 (Ministry Examination Completed)'
                      : `Grade ${previousGrade} Completed`,
                },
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
                <BookOpen className="h-3.5 w-3.5 text-[#0B1843]" />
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
              <ShieldCheck className="h-4 w-4 text-[#0B1843] shrink-0" />
              General Secondary Curriculum (No stream specialization required before Grade 11)
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={() => onBack(state)}>
            Back to Step 2
          </Button>
          <Button
            type="button"
            onClick={validateAndNext}
            className="bg-[#0B1843] hover:bg-[#162A63] text-white"
          >
            Continue to Step 4: Document Upload
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
