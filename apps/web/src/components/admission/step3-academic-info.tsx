'use client';

import React, { useState } from 'react';
import {
  School,
  GraduationCap,
  Award,
  MapPin,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Info,
  ShieldCheck,
  Calculator,
  AlertCircle,
  FileText,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Input, Select } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';

export interface MinistrySubjectScore {
  subjectName: string;
  score: number | string;
}

export const DEFAULT_GRADE_8_MINISTRY_SUBJECTS: MinistrySubjectScore[] = [
  { subjectName: 'English Language', score: '' },
  { subjectName: 'Mathematics', score: '' },
  { subjectName: 'General Science', score: '' },
  { subjectName: 'Social Studies', score: '' },
  { subjectName: 'Citizenship Education', score: '' },
  { subjectName: 'Mother Tongue (Amharic / Afaan Oromo)', score: '' },
  { subjectName: 'Career & Technical Education (CTE)', score: '' },
  { subjectName: 'Information Technology (IT)', score: '' },
];

export interface Step3AcademicData {
  previousSchoolName: string;
  previousSchoolRegion: string;
  previousGradeCompleted: string;
  previousGradeAverage: string;
  streamPreference: string;
  transferReason?: string;
  targetGrade?: string;
  academicYear?: string;
  ministryMarks?: MinistrySubjectScore[];
}

export interface Step3AcademicInfoProps {
  initialData?: Partial<Step3AcademicData>;
  targetGrade?: string;
  onNext: (data: Step3AcademicData) => void;
  onBack: () => void;
}

export const Step3AcademicInfo: React.FC<Step3AcademicInfoProps> = ({
  initialData,
  targetGrade = 'GRADE_9',
  onNext,
  onBack,
}) => {
  const isPreparatory = targetGrade === 'GRADE_11' || targetGrade === 'GRADE_12';
  const isGrade9 = targetGrade === 'GRADE_9';

  const [ministryMarks, setMinistryMarks] = useState<MinistrySubjectScore[]>(
    initialData?.ministryMarks && initialData.ministryMarks.length > 0
      ? initialData.ministryMarks
      : DEFAULT_GRADE_8_MINISTRY_SUBJECTS
  );

  const [formData, setFormData] = useState<Step3AcademicData>({
    previousSchoolName: initialData?.previousSchoolName || '',
    previousSchoolRegion: initialData?.previousSchoolRegion || 'Addis Ababa',
    previousGradeCompleted:
      initialData?.previousGradeCompleted ||
      (targetGrade === 'GRADE_9'
        ? 'Grade 8'
        : targetGrade === 'GRADE_10'
        ? 'Grade 9'
        : targetGrade === 'GRADE_11'
        ? 'Grade 10'
        : 'Grade 11'),
    previousGradeAverage: initialData?.previousGradeAverage || '',
    streamPreference:
      initialData?.streamPreference ||
      (isPreparatory ? 'NATURAL_SCIENCE' : 'GENERAL'),
    transferReason: initialData?.transferReason || '',
    targetGrade,
    academicYear: initialData?.academicYear || '2026/2027',
    ministryMarks: initialData?.ministryMarks || DEFAULT_GRADE_8_MINISTRY_SUBJECTS,
  });

  // Calculate live total and average when ministryMarks change
  const handleScoreChange = (index: number, val: string) => {
    const updated = [...ministryMarks];
    updated[index] = { ...updated[index]!, score: val };
    setMinistryMarks(updated);

    const validScores = updated
      .map((s) => parseFloat(String(s.score)))
      .filter((n) => !isNaN(n) && n >= 0 && n <= 100);

    if (validScores.length > 0) {
      const sum = validScores.reduce((acc, curr) => acc + curr, 0);
      const avg = (sum / validScores.length).toFixed(1);
      setFormData((prev) => ({
        ...prev,
        previousGradeAverage: avg,
        ministryMarks: updated,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        ministryMarks: updated,
      }));
    }
  };

  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = (): boolean => {
    const errs: Record<string, string> = {};

    if (!formData.previousSchoolName.trim()) {
      errs.previousSchoolName = 'Previous school name is required.';
    }

    if (!formData.previousSchoolRegion.trim()) {
      errs.previousSchoolRegion = 'Previous school region or city is required.';
    }

    if (!formData.previousGradeCompleted.trim()) {
      errs.previousGradeCompleted = 'Please indicate previous grade completed.';
    }

    if (!formData.previousGradeAverage.trim()) {
      errs.previousGradeAverage = 'Previous academic average score is required.';
    } else {
      const avg = parseFloat(formData.previousGradeAverage);
      if (isNaN(avg) || avg < 50 || avg > 100) {
        errs.previousGradeAverage = 'Must be a valid percentage between 50% and 100%.';
      }
    }

    if (isPreparatory && (!formData.streamPreference || formData.streamPreference === 'GENERAL')) {
      errs.streamPreference = 'Preparatory students (Grades 11–12) must select a stream specialization.';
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
        <CardHeader className="border-b border-slate-100 bg-[#FDFBF7]/60 pb-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#D99B26]">
                Step 3 of 5
              </span>
              <CardTitle className="text-xl sm:text-2xl font-serif font-bold text-[#0C3B2E] mt-1">
                Previous Academic Records &amp; Track Preference
              </CardTitle>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0C3B2E]/5 border border-[#0C3B2E]/15 text-[#0C3B2E] text-xs font-semibold">
              <GraduationCap className="w-4 h-4 text-[#0C3B2E]" />
              <span>Academic Standing</span>
            </div>
          </div>
          <CardDescription className="text-slate-500 text-xs sm:text-sm mt-1">
            Enter prior school information, grade completed, and cumulative scores to determine placement eligibility.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Target Grade Reminder Card */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#0C3B2E] text-white flex items-center justify-center font-bold text-sm">
                {targetGrade.replace('GRADE_', 'G-')}
              </div>
              <div>
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Requested Admission Placement
                </span>
                <span className="text-sm font-bold text-[#0C3B2E]">
                  {targetGrade.replace('GRADE_', 'Grade ')} • {formData.academicYear}
                </span>
              </div>
            </div>
            <Badge variant="active" size="sm" dot>
              Cohort Capacity Open
            </Badge>
          </div>

          {/* Previous School Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Input
              label="Previous School Name"
              placeholder="e.g. St. Joseph School, Bole Primary School"
              required
              value={formData.previousSchoolName}
              onChange={(e) => setFormData({ ...formData, previousSchoolName: e.target.value })}
              errorMessage={errors.previousSchoolName}
              leftIcon={<School className="w-4 h-4 text-slate-400" />}
              helperText="Name of institution where student last studied."
            />

            <Select
              label="Previous School Region / City"
              required
              value={formData.previousSchoolRegion}
              onChange={(e) => setFormData({ ...formData, previousSchoolRegion: e.target.value })}
              options={[
                { value: 'Addis Ababa', label: 'Addis Ababa / አዲስ አበባ' },
                { value: 'Oromia', label: 'Oromia / ኦሮሚያ' },
                { value: 'Amhara', label: 'Amhara / አማራ' },
                { value: 'Sidama', label: 'Sidama / ሲዳማ' },
                { value: 'SNNPR', label: 'South Ethiopia / ደቡብ ኢትዮጵያ' },
                { value: 'Tigray', label: 'Tigray / ትግራይ' },
                { value: 'Dire Dawa', label: 'Dire Dawa / ድሬዳዋ' },
                { value: 'Harari', label: 'Harari / ሐረሪ' },
                { value: 'Afar', label: 'Afar / አፋር' },
                { value: 'Benishangul-Gumuz', label: 'Benishangul-Gumuz / ቤኒሻንጉል ጉሙዝ' },
                { value: 'Somali', label: 'Somali / ሶማሌ' },
                { value: 'Gambella', label: 'Gambella / ጋምቤላ' },
                { value: 'International', label: 'International / Diaspora / Diaspora Transfer' },
              ]}
              helperText="Regional educational bureau jurisdiction."
            />
          </div>

          {/* Previous Grade Completed and Academic Average */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <Select
              label="Last Grade Completed"
              required
              value={formData.previousGradeCompleted}
              onChange={(e) => setFormData({ ...formData, previousGradeCompleted: e.target.value })}
              options={[
                { value: 'Grade 8', label: 'Grade 8 (Primary / Middle School Completion)' },
                { value: 'Grade 9', label: 'Grade 9 (Secondary Foundation)' },
                { value: 'Grade 10', label: 'Grade 10 (Secondary Foundation)' },
                { value: 'Grade 11', label: 'Grade 11 (Preparatory Secondary)' },
              ]}
              helperText="Grade completed immediately prior to this application."
            />

            <Input
              label="Previous Academic Average Score (%)"
              placeholder="e.g. 88.5"
              required
              value={formData.previousGradeAverage}
              onChange={(e) => setFormData({ ...formData, previousGradeAverage: e.target.value })}
              errorMessage={errors.previousGradeAverage}
              leftIcon={<Award className="w-4 h-4 text-slate-400" />}
              helperText="Cumulative average or Ministry mark percentage."
            />
          </div>

          {/* Grade 8 Official Ministry Examination Subject Marks (Manual Entry Required) */}
          <div className="p-5 rounded-2xl border border-slate-200 bg-white shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#0C3B2E]" />
                <div>
                  <h4 className="text-sm font-bold text-[#0C3B2E]">
                    Official Grade 8 Ministry Subject Marks (Manual Entry Required)
                  </h4>
                  <p className="text-xs text-slate-500">
                    Enter the exact score for each subject as printed on your official Ministry Certificate.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className="px-2.5 py-1 rounded-lg bg-[#0C3B2E]/10 text-[#0C3B2E] text-xs font-bold font-mono">
                  Total: {ministryMarks.reduce((acc, curr) => acc + (parseFloat(String(curr.score)) || 0), 0)} / {ministryMarks.length * 100}
                </span>
                {formData.previousGradeAverage && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold font-mono">
                    Avg: {formData.previousGradeAverage}%
                  </span>
                )}
              </div>
            </div>

            {/* Strict Policy Banner */}
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">Strict Manual Entry Policy (No Automated AI/OCR):</strong>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  In compliance with institutional admission standards, candidate marks must be entered manually. Do not rely on automated optical character recognition or AI extraction. Admissions officers will verify each subject score side-by-side with your uploaded certificate in Step 4.
                </p>
              </div>
            </div>

            {/* Subject Marks Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {ministryMarks.map((subj, index) => (
                <div
                  key={subj.subjectName}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition-colors"
                >
                  <label className="text-xs font-semibold text-slate-700 truncate pr-2 max-w-[220px]">
                    {subj.subjectName}
                  </label>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      placeholder="0 - 100"
                      value={subj.score}
                      onChange={(e) => handleScoreChange(index, e.target.value)}
                      className="w-20 px-2.5 py-1.5 text-xs text-center font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0C3B2E]"
                    />
                    <span className="text-[11px] text-slate-400 font-mono">/ 100</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Stream Specialization (Mandatory for Grades 11 & 12) */}
          {isPreparatory ? (
            <div className="p-5 rounded-2xl border border-[#D99B26]/60 bg-[#D99B26]/5 space-y-3 pt-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#D99B26]" />
                <span className="text-sm font-bold text-[#0C3B2E]">
                  Select Preparatory Academic Stream (Mandatory for Grades 11–12)
                </span>
              </div>
              <p className="text-xs text-slate-600">
                Secondary scholars entering Grades 11 and 12 follow national preparatory tracks.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {/* Natural Science */}
                <label
                  className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between ${
                    formData.streamPreference === 'NATURAL_SCIENCE'
                      ? 'bg-white border-[#0C3B2E] ring-2 ring-[#0C3B2E]/25 shadow-xs'
                      : 'bg-white/80 border-slate-200 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-sm font-bold text-[#0C3B2E] block">
                        Natural Science (STEM)
                      </span>
                      <span className="text-xs text-slate-500 mt-1 block">
                        Advanced Physics, Chemistry, Biology, Mathematics &amp; IT.
                      </span>
                    </div>
                    <input
                      type="radio"
                      name="streamPreference"
                      value="NATURAL_SCIENCE"
                      checked={formData.streamPreference === 'NATURAL_SCIENCE'}
                      onChange={() => setFormData({ ...formData, streamPreference: 'NATURAL_SCIENCE' })}
                      className="mt-1 text-[#0C3B2E] focus:ring-[#0C3B2E]"
                    />
                  </div>
                </label>

                {/* Social Science */}
                <label
                  className={`p-4 rounded-xl border cursor-pointer transition-all flex flex-col justify-between ${
                    formData.streamPreference === 'SOCIAL_SCIENCE'
                      ? 'bg-white border-[#0C3B2E] ring-2 ring-[#0C3B2E]/25 shadow-xs'
                      : 'bg-white/80 border-slate-200 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-sm font-bold text-[#0C3B2E] block">
                        Social Science &amp; Humanities
                      </span>
                      <span className="text-xs text-slate-500 mt-1 block">
                        Economics, Geography, History, General Mathematics &amp; Law.
                      </span>
                    </div>
                    <input
                      type="radio"
                      name="streamPreference"
                      value="SOCIAL_SCIENCE"
                      checked={formData.streamPreference === 'SOCIAL_SCIENCE'}
                      onChange={() => setFormData({ ...formData, streamPreference: 'SOCIAL_SCIENCE' })}
                      className="mt-1 text-[#0C3B2E] focus:ring-[#0C3B2E]"
                    />
                  </div>
                </label>
              </div>
              {errors.streamPreference && (
                <p className="text-xs text-red-600 font-semibold">{errors.streamPreference}</p>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5 text-xs text-slate-600">
              <Info className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Grades 9 and 10 follow the unified National Secondary Foundation curriculum covering all core STEM, Languages, and Social Studies subjects.
              </span>
            </div>
          )}

          {/* Optional Transfer Reason */}
          <div className="pt-2 border-t border-slate-100">
            <Input
              label="Reason for School Transfer / Enrollment (Optional)"
              placeholder="e.g. Relocating residence to Bole, seeking specialized academic STEM excellence"
              value={formData.transferReason || ''}
              onChange={(e) => setFormData({ ...formData, transferReason: e.target.value })}
              helperText="Helps our admissions board understand the applicant's background and expectations."
            />
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between p-6 bg-slate-50/60 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onBack}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
            className="px-5 py-2.5 rounded-xl border-slate-300 text-slate-700 hover:bg-white"
          >
            Back to Step 2: Guardian Info
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
            className="px-7 py-3 bg-[#0C3B2E] hover:bg-[#07241C] text-white shadow-sm font-semibold rounded-xl"
          >
            Continue to Step 4: Document Upload
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
