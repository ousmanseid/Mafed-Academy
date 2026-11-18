'use client';

import React, { useState } from 'react';
import { GraduationCap, School, Award, ArrowRight, ArrowLeft, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../ui/card';
import { Input, Select } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';

export interface Step2Data {
  academicYear: string;
  targetGrade: string;
  streamPreference: string;
  previousSchoolName: string;
  previousSchoolRegion: string;
  previousGradeAverage: string;
}

export interface Step2AcademicSelectionProps {
  initialData?: Partial<Step2Data>;
  onNext: (data: Step2Data) => void;
  onBack: () => void;
}

export const Step2AcademicSelection: React.FC<Step2AcademicSelectionProps> = ({
  initialData,
  onNext,
  onBack,
}) => {
  const [formData, setFormData] = useState<Step2Data>({
    academicYear: initialData?.academicYear || '2026/2027',
    targetGrade: initialData?.targetGrade || 'GRADE_9',
    streamPreference: initialData?.streamPreference || 'GENERAL',
    previousSchoolName: initialData?.previousSchoolName || '',
    previousSchoolRegion: initialData?.previousSchoolRegion || 'Addis Ababa',
    previousGradeAverage: initialData?.previousGradeAverage || '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const isStreamRequired = formData.targetGrade === 'GRADE_11' || formData.targetGrade === 'GRADE_12';

  const handleGradeChange = (grade: string) => {
    let nextStream = formData.streamPreference;
    if (grade === 'GRADE_9' || grade === 'GRADE_10') {
      nextStream = 'GENERAL';
    } else if (nextStream === 'GENERAL') {
      nextStream = 'NATURAL_SCIENCE';
    }
    setFormData({ ...formData, targetGrade: grade, streamPreference: nextStream });
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!formData.targetGrade) {
      errs.targetGrade = 'Please select a target grade level.';
    }
    if (isStreamRequired && (!formData.streamPreference || formData.streamPreference === 'GENERAL')) {
      errs.streamPreference = 'Grades 11 and 12 require a specialized Science stream selection.';
    }
    if (!formData.previousSchoolName.trim()) {
      errs.previousSchoolName = 'Previous school name is required.';
    }
    if (!formData.previousGradeAverage.trim()) {
      errs.previousGradeAverage = 'Previous cumulative average percentage is required.';
    } else {
      const avg = parseFloat(formData.previousGradeAverage);
      if (isNaN(avg) || avg < 50 || avg > 100) {
        errs.previousGradeAverage = 'Average must be a valid percentage between 50% and 100%.';
      }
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
    <form onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle>Step 2: Academic Program & Stream Selection</CardTitle>
          <CardDescription>
            Choose target enrollment grade, academic track, and submit previous academic standing (WF-01, ACT-13).
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-8">
          {/* Target Grade and Year */}
          <div className="space-y-4">
            <div className="border-b border-stitch-border pb-2 flex items-center justify-between">
              <h4 className="text-sm font-bold text-stitch-primary uppercase tracking-wider font-heading">
                A. Target Placement & Cohort
              </h4>
              <Badge variant="active" size="sm" dot>
                Cohort Capacity Open
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Academic Year"
                required
                value={formData.academicYear}
                onChange={(e) => setFormData({ ...formData, academicYear: e.target.value })}
                options={[
                  { value: '2026/2027', label: '2026/2027 (2017 E.C.) — Regular Admission' },
                  { value: '2027/2028', label: '2027/2028 (2018 E.C.) — Early Registry' },
                ]}
              />

              <Select
                label="Target Grade Level"
                required
                value={formData.targetGrade}
                onChange={(e) => handleGradeChange(e.target.value)}
                options={[
                  { value: 'GRADE_9', label: 'Grade 9 (Secondary Foundation)' },
                  { value: 'GRADE_10', label: 'Grade 10 (Secondary Foundation)' },
                  { value: 'GRADE_11', label: 'Grade 11 (Preparatory Secondary)' },
                  { value: 'GRADE_12', label: 'Grade 12 (Preparatory Secondary)' },
                ]}
              />
            </div>

            {/* Stream Preference Selection */}
            {isStreamRequired ? (
              <div className="p-4 rounded-xl border border-stitch-gold bg-stitch-gold-50/40 space-y-3">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-stitch-gold-700" />
                  <span className="text-sm font-bold text-stitch-primary font-heading">
                    Preparatory Stream Specialization (Mandatory for Grades 11–12)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-all ${
                      formData.streamPreference === 'NATURAL_SCIENCE'
                        ? 'bg-white border-stitch-primary ring-2 ring-stitch-primary shadow-sm'
                        : 'bg-white/60 border-stitch-border hover:bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="stream"
                      value="NATURAL_SCIENCE"
                      checked={formData.streamPreference === 'NATURAL_SCIENCE'}
                      onChange={() => setFormData({ ...formData, streamPreference: 'NATURAL_SCIENCE' })}
                      className="mt-1 text-stitch-primary focus:ring-stitch-primary"
                    />
                    <div>
                      <span className="block text-sm font-bold text-stitch-primary">Natural Science (STEM)</span>
                      <span className="block text-xs text-stitch-slate-muted mt-0.5">
                        Advanced Physics, Chemistry, Biology, Calculus & IT
                      </span>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-all ${
                      formData.streamPreference === 'SOCIAL_SCIENCE'
                        ? 'bg-white border-stitch-primary ring-2 ring-stitch-primary shadow-sm'
                        : 'bg-white/60 border-stitch-border hover:bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="stream"
                      value="SOCIAL_SCIENCE"
                      checked={formData.streamPreference === 'SOCIAL_SCIENCE'}
                      onChange={() => setFormData({ ...formData, streamPreference: 'SOCIAL_SCIENCE' })}
                      className="mt-1 text-stitch-primary focus:ring-stitch-primary"
                    />
                    <div>
                      <span className="block text-sm font-bold text-stitch-primary">Social Science</span>
                      <span className="block text-xs text-stitch-slate-muted mt-0.5">
                        Economics, History, Geography, Business & Literature
                      </span>
                    </div>
                  </label>
                </div>
                {errors.streamPreference && (
                  <p className="text-xs text-red-600 font-medium flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errors.streamPreference}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3 bg-stitch-surface-muted rounded-lg border border-stitch-border flex items-center gap-2 text-xs text-stitch-slate-muted">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Grades 9 and 10 follow the unified General Foundation curriculum. Stream specialization begins in Grade 11.
                </span>
              </div>
            )}
          </div>

          {/* Section B: Previous School History */}
          <div className="space-y-4">
            <div className="border-b border-stitch-border pb-2">
              <h4 className="text-sm font-bold text-stitch-primary uppercase tracking-wider font-heading">
                B. Previous Academic Background
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <Input
                  label="Previous School Name"
                  placeholder="e.g. Cathedral School, Bole Secondary, etc."
                  required
                  value={formData.previousSchoolName}
                  onChange={(e) => setFormData({ ...formData, previousSchoolName: e.target.value })}
                  errorMessage={errors.previousSchoolName}
                  leftIcon={<School className="w-4 h-4" />}
                />
              </div>

              <Input
                label="Region / Sub-City"
                placeholder="Addis Ababa"
                value={formData.previousSchoolRegion}
                onChange={(e) => setFormData({ ...formData, previousSchoolRegion: e.target.value })}
              />

              <Input
                label="Last Completed Year Average (%)"
                placeholder="87.5"
                type="number"
                step="0.1"
                min="50"
                max="100"
                required
                value={formData.previousGradeAverage}
                onChange={(e) => setFormData({ ...formData, previousGradeAverage: e.target.value })}
                errorMessage={errors.previousGradeAverage}
                leftIcon={<Award className="w-4 h-4" />}
                helperText="Minimum passing average for admission screening is 60.0%."
              />
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            leftIcon={<ArrowLeft className="w-4 h-4 mr-1" />}
          >
            Back to Step 1
          </Button>

          <Button
            type="submit"
            variant="gold"
            size="md"
            rightIcon={<ArrowRight className="w-4 h-4 ml-1" />}
          >
            Continue to Step 3: Document Uploads
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
};
